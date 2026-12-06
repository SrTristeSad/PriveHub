import {randomUUID} from 'node:crypto';
import {bearer,body,json,uuid,fail} from '../../shared/http.mjs';
import {one,rows,transaction} from '../../shared/db.mjs';
import {adult} from '../../shared/policy.mjs';
import {chatAccess,label} from './chat-policy.mjs';
import {giftItem,canReact} from './engagement-policy.mjs';
import {walletGift} from './gift-wallet.mjs';
const missing=()=>fail(404,'not_found','Presente indisponível.');
const intent=r=>({referenceId:r.id,payerId:r.payer_id,creatorId:r.creator_id,amount:Number(r.credits),expiresAt:r.expires_at});
const view=r=>({id:r.id,requestId:r.request_id,roomId:r.room_id,giftId:r.gift_id,name:r.gift_name,symbol:r.symbol,credits:Number(r.credits),status:r.status,fee:r.fee===null?null:Number(r.fee),creatorNet:r.creator_net===null?null:Number(r.creator_net),reason:r.reason,createdAt:r.created_at,expiresAt:r.expires_at,closedAt:r.closed_at,mode:'TEST'});
export async function giftEvents(tx,room){
 const list=await rows(tx,"SELECT id,payer_id,gift_name,symbol,credits,closed_at FROM live_gifts WHERE room_id=? AND status='SETTLED' ORDER BY closed_at DESC,id DESC LIMIT 5",[room.id]);
 return list.reverse().map(r=>({id:r.id,sender:label(room,r.payer_id),name:r.gift_name,symbol:r.symbol,credits:Number(r.credits),createdAt:r.closed_at}));
}
export function giftsService({db,clock,lockRoom,getChannel,right,changed}){
 async function sync(r,token=null){
  if(r.status!=='PENDING')return r;
  const result=await walletGift(intent(r),token);
  if(result.status==='PENDING')return r;
  const updated=await rows(db,"UPDATE live_gifts SET status=?,fee=?,creator_net=?,reason=?,pending_payer=NULL,closed_at=UTC_TIMESTAMP() WHERE id=? AND status='PENDING'",[result.status,result.fee,result.creatorNet,result.reason??null,r.id]);
  if(updated.affectedRows&&result.status==='SETTLED')changed(r.room_id);
  return one(db,'SELECT * FROM live_gifts WHERE id=?',[r.id]);
 }
 async function submit(req,a,roomId){
  const d=await body(req),requestId=uuid(d.requestId),token=bearer(req);
  if(typeof d.giftId!=='string'||!Number.isInteger(d.expectedCredits)||d.expectedCredits<1||d.expectedCredits>1000000)fail(400,'invalid_gift','Presente inválido.');
  const old=()=>one(db,'SELECT * FROM live_gifts WHERE payer_id=? AND request_id=?',[a.id,requestId]);
  function replay(r){if(r.room_id!==roomId||r.gift_id!==d.giftId||Number(r.credits)!==d.expectedCredits)fail(409,'request_reused','Identificador reutilizado.');return r;}
  let order=await old();
  if(order){
   order=replay(order);
   if(order.status!=='PENDING')return view(order);
   // Retry of an existing order only consults Wallet. Never starts a new debit.
   try{return view(await sync(order));}catch{return view(order);}
  }
  const item=giftItem(d.giftId);
  if(d.expectedCredits!==item.credits)fail(409,'price_changed','Confira o preço atual do presente.');
  const initial=await one(db,'SELECT * FROM rooms WHERE id=?',[roomId]);if(initial?.kind!=='LIVE'||initial.host_id===a.id)missing();
  const c=await getChannel(initial.channel_id),access=await right(a,c,Number(initial.minimum_level));
  try{
   order=await transaction(db,async tx=>{
    const room=await lockRoom(tx,roomId),now=await clock(tx);
    const admitted=Boolean(await one(tx,'SELECT account_id FROM room_access WHERE room_id=? AND account_id=?',[roomId,a.id]));
    const enabled=Number((await one(tx,'SELECT enabled FROM live_chat_settings WHERE room_id=?',[roomId]))?.enabled??1)===1;
    const muted=Boolean(await one(tx,'SELECT account_id FROM live_chat_mutes WHERE room_id=? AND account_id=?',[roomId,a.id]));
    if(!canReact(chatAccess(a,c,room,now,access,admitted),a.id===room.host_id,enabled,muted))missing();
    const prior=await one(tx,'SELECT * FROM live_gifts WHERE payer_id=? AND request_id=?',[a.id,requestId]);if(prior)return {row:replay(prior),created:false};
    if(await one(tx,'SELECT id FROM live_gifts WHERE pending_payer=?',[a.id]))fail(409,'gift_pending','Existe um presente pendente. Consulte seu histórico antes de enviar outro.');
    const recent=await one(tx,"SELECT COUNT(*) AS total FROM live_gifts WHERE payer_id=? AND created_at>UTC_TIMESTAMP()-INTERVAL 1 MINUTE",[a.id]);
    if(Number(recent.total)>=5)fail(429,'gift_limit','Aguarde antes de enviar outro presente.');
    const id=randomUUID();
    await rows(tx,"INSERT INTO live_gifts(id,room_id,payer_id,creator_id,request_id,pending_payer,gift_id,gift_name,symbol,credits,status,created_at,expires_at) VALUES (?,?,?,?,?,?,?,?,?,?,'PENDING',UTC_TIMESTAMP(),LEAST(UTC_TIMESTAMP()+INTERVAL 45 SECOND,?))",[id,roomId,a.id,room.host_id,requestId,a.id,item.id,item.name,item.symbol,item.credits,room.expires_at]);
    return {row:await one(tx,'SELECT * FROM live_gifts WHERE id=?',[id]),created:true};
   });
  }catch(e){
   if(e.code!=='ER_DUP_ENTRY')throw e;
   const prior=await old();if(prior)return view(replay(prior));
   fail(409,'gift_pending','Existe um presente pendente. Consulte seu histórico.');
  }
  const row=order.row;
  // A single immediate attempt; worker and client replay ONLY reconcile, never re-charge.
  try{return view(await sync(row,order.created?token:null));}catch{return view(row);}
 }
 async function handle(req,res,url,a){
  if(req.method==='GET'&&url.pathname==='/v1/realtime/gifts/mine'){
   if(!adult(a))missing();const off=url.searchParams.get('offset')??'0',rid=url.searchParams.has('roomId')?uuid(url.searchParams.get('roomId')):null;
   if(!/^\d{1,6}$/.test(off)||Number(off)>100000)fail(400,'invalid_page','Paginação inválida.');
   const list=await rows(db,'SELECT * FROM live_gifts WHERE payer_id=?'+(rid?' AND room_id=?':'')+' ORDER BY created_at DESC,id DESC LIMIT 31 OFFSET '+Number(off),rid?[a.id,rid]:[a.id]);
   const pending=await one(db,'SELECT * FROM live_gifts WHERE pending_payer=?',[a.id]);
   json(res,200,{mode:'TEST',pending:pending?view(pending):null,items:list.slice(0,30).map(view),nextOffset:list.length>30?Number(off)+30:null});return true;
  }
  const m=/^\/v1\/realtime\/rooms\/([^/]+)\/chat\/gifts\/send$/.exec(url.pathname);
  if(!m)return false;
  if(req.method!=='POST'||!adult(a))missing();
  const result=await submit(req,a,uuid(m[1]));json(res,result.status==='PENDING'?202:200,{gift:result});return true;
 }
 let working=false;
 async function reconcile(){
  if(working)return;working=true;
  try{
   const batch=await rows(db,"SELECT * FROM live_gifts WHERE status='PENDING' ORDER BY checked_at IS NOT NULL,checked_at,id LIMIT 8");
   for(let i=0;i<batch.length;i+=2)await Promise.allSettled(batch.slice(i,i+2).map(async r=>{
    try{await sync(r);}catch{/* unknown is not a decline */}
    finally{await rows(db,'UPDATE live_gifts SET checked_at=UTC_TIMESTAMP() WHERE id=?',[r.id]).catch(()=>{});}
   }));
  }catch(e){console.error('gift_reconcile_failed',e.code??e.name);}finally{working=false;}
 }
 function start(){const timer=setInterval(reconcile,5000);timer.unref();void reconcile();}
 return {handle,start};
}
