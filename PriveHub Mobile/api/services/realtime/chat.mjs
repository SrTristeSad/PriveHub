import {giftEvents} from './gifts.mjs';
import {catalog,canReact,reactionKind} from './engagement-policy.mjs';
import {randomUUID} from 'node:crypto';
import {json,body,fail,uuid,text} from '../../shared/http.mjs';
import {rows,one,transaction} from '../../shared/db.mjs';
import {adult,admin} from '../../shared/policy.mjs';
import {chatAccess,chatHost,canWrite,chatText,label,messageView,historyCursor} from './chat-policy.mjs';
const fields='*,CAST(seq AS CHAR) AS seq_text';
const missing=()=>fail(404,'not_found','Chat indisponível.');
const categories=['AGE','CONSENT','ABUSE','PRIVACY','SPAM','OTHER'];
async function limit(tx,id,action,max){
 await rows(tx,'INSERT INTO live_chat_limits(account_id,action,window_start,attempts) VALUES (?,?,UTC_TIMESTAMP(),0) ON DUPLICATE KEY UPDATE account_id=account_id',[id,action]);
 const r=await one(tx,'SELECT attempts,TIMESTAMPDIFF(SECOND,window_start,UTC_TIMESTAMP()) AS age FROM live_chat_limits WHERE account_id=? AND action=? FOR UPDATE',[id,action]);
 if(Number(r.age)>=60)await rows(tx,'UPDATE live_chat_limits SET window_start=UTC_TIMESTAMP(),attempts=1 WHERE account_id=? AND action=?',[id,action]);
 else{if(Number(r.attempts)>=max)fail(429,'rate_limited','Aguarde antes de tentar novamente.');await rows(tx,'UPDATE live_chat_limits SET attempts=attempts+1 WHERE account_id=? AND action=?',[id,action]);}
}
const admitted=async(tx,id,a)=>Boolean(await one(tx,'SELECT account_id FROM room_access WHERE room_id=? AND account_id=?',[id,a.id]));
const settings=async(tx,id)=>Number((await one(tx,'SELECT enabled FROM live_chat_settings WHERE room_id=?',[id]))?.enabled??1)===1;
const muted=async(tx,id,a)=>Boolean(await one(tx,'SELECT account_id FROM live_chat_mutes WHERE room_id=? AND account_id=?',[id,a.id]));
async function audit(tx,id,a,action,mid=null){await rows(tx,'INSERT INTO live_chat_audit(room_id,actor_id,action,message_id,created_at) VALUES (?,?,?,?,UTC_TIMESTAMP())',[id,a.id,action,mid]);}
export function chatHandler({db,clock,lockRoom,getChannel,right,changed=()=>{}}){
 return async function handle(req,res,url,a){
  const method=req.method,path=url.pathname;
  if(path==='/v1/realtime/admin/chat-reports'&&method==='GET'){
   if(!admin(a))missing();
   const offset=url.searchParams.get('offset')??'0';if(!/^\d{1,6}$/.test(offset)||Number(offset)>100000)fail(400,'invalid_page','Paginação inválida.');
   const list=await rows(db,"SELECT r.id,r.category,r.detail,r.created_at,r.message_id,m.room_id,m.sender_id,m.body_text,m.removed_at FROM live_chat_reports r JOIN live_chat_messages m ON m.id=r.message_id WHERE r.status='OPEN' ORDER BY CASE WHEN r.category IN ('AGE','CONSENT') THEN 0 ELSE 1 END,r.created_at,r.id LIMIT 31 OFFSET "+Number(offset));
   json(res,200,{items:list.slice(0,30).map(x=>({id:x.id,category:x.category,detail:x.detail,createdAt:x.created_at,messageId:x.message_id,roomId:x.room_id,senderId:x.sender_id,reportedBody:x.body_text,removed:Boolean(x.removed_at)})),nextOffset:list.length>30?Number(offset)+30:null});return true;
  }
  const resolution=/^\/v1\/realtime\/admin\/chat-reports\/([^/]+)\/resolve$/.exec(path);
  if(resolution&&method==='POST'){
   if(!admin(a))missing();const reportId=uuid(resolution[1]),d=await body(req),reason=text(d.reason,120);
   if(typeof d.remove!=='boolean')fail(400,'invalid_decision','Decisão inválida.');
   const prior=await one(db,'SELECT m.room_id FROM live_chat_reports r JOIN live_chat_messages m ON m.id=r.message_id WHERE r.id=?',[reportId]);if(!prior)missing();
   await transaction(db,async tx=>{
    await lockRoom(tx,prior.room_id);
    const r=await one(tx,'SELECT r.*,m.sender_id FROM live_chat_reports r JOIN live_chat_messages m ON m.id=r.message_id WHERE r.id=? FOR UPDATE',[reportId]);if(!r||[r.reporter_id,r.sender_id].includes(a.id))missing();
    if(r.status!=='OPEN')return;
    if(d.remove){await rows(tx,'UPDATE live_chat_messages SET removed_at=COALESCE(removed_at,UTC_TIMESTAMP()) WHERE id=?',[r.message_id]);await audit(tx,prior.room_id,a,'ADMIN_REMOVE',r.message_id);}
    await rows(tx,"UPDATE live_chat_reports SET status='RESOLVED',resolution=?,resolved_by=?,resolved_at=UTC_TIMESTAMP() WHERE id=?",[reason,a.id,reportId]);
    await audit(tx,prior.room_id,a,'REPORT_RESOLVE',r.message_id);
   });if(d.remove)changed(prior.room_id);json(res,200,{resolved:true});return true;
  }
  const route=/^\/v1\/realtime\/rooms\/([^/]+)\/chat(?:\/(settings|moderation|report|reaction|gifts))?$/.exec(path);
  if(!route)return false;
  if(!adult(a))missing();const id=uuid(route[1]),action=route[2];
  const initial=await one(db,'SELECT * FROM rooms WHERE id=?',[id]);if(initial?.kind!=='LIVE')missing();
  if(method==='POST'&&action==='report'){
   if(!await admitted(db,id,a))missing();
   const d=await body(req),mid=uuid(d.messageId),detail=chatText(d.detail??'',1000,false);if(!categories.includes(d.category))fail(400,'invalid_category','Categoria inválida.');
   await transaction(db,async tx=>{
    await lockRoom(tx,id);
    const msg=await one(tx,'SELECT sender_id FROM live_chat_messages WHERE id=? AND room_id=?',[mid,id]);if(!msg||msg.sender_id===a.id)missing();
    const old=await one(tx,'SELECT id FROM live_chat_reports WHERE message_id=? AND reporter_id=? AND category=?',[mid,a.id,d.category]);if(old)return;
    await limit(tx,a.id,'REPORT',5);
    await rows(tx,'INSERT IGNORE INTO live_chat_reports(id,message_id,reporter_id,category,detail,created_at) VALUES (?,?,?,?,?,UTC_TIMESTAMP())',[randomUUID(),mid,a.id,d.category,detail]);
   });json(res,202,{accepted:true});return true;
  }
  const d=['POST','PATCH'].includes(method)?await body(req):null;
  const before=method==='GET'&&!action&&url.searchParams.has('before')?historyCursor(url.searchParams.get('before')):null;
  const c=await getChannel(initial.channel_id),access=a.id===initial.host_id?null:await right(a,c,Number(initial.minimum_level));
  const result=await transaction(db,async tx=>{
   const r=await lockRoom(tx,id);
   const now=await clock(tx);
   if(!chatAccess(a,c,r,now,access,await admitted(tx,id,a)))missing();
   const host=chatHost(a,c,r),enabled=await settings(tx,id),silenced=await muted(tx,id,a);
   const reactionAllowed=canReact(true,host,enabled,silenced);
   if(method==='GET'&&action==='gifts')return catalog();
   if(method==='POST'&&action==='reaction'){
    reactionKind(d.kind);const requestId=uuid(d.requestId);
    const previous=await one(tx,'SELECT request_id FROM live_reaction_requests WHERE room_id=? AND account_id=? AND request_id=?',[id,a.id,requestId]);
    if(previous)return {accepted:true};
    if(!reactionAllowed)fail(403,'reaction_disabled','Reações indisponíveis.');
    await limit(tx,a.id,'REACTION',20);
    const total=await one(tx,'SELECT hearts FROM live_reaction_totals WHERE room_id=?',[id]);
    if(Number(total?.hearts??0)>=1000000000)fail(409,'reaction_limit','Limite de reações da live atingido.');
    await rows(tx,'INSERT INTO live_reaction_requests(room_id,account_id,request_id) VALUES (?,?,?)',[id,a.id,requestId]);
    await rows(tx,'INSERT INTO live_reaction_totals(room_id,hearts) VALUES (?,1) ON DUPLICATE KEY UPDATE hearts=hearts+1',[id]);
    return {accepted:true};
   }
   if(method==='GET'&&!action){
    const list=await rows(tx,'SELECT '+fields+' FROM live_chat_messages WHERE room_id=? AND removed_at IS NULL'+(before?' AND seq<CAST(? AS UNSIGNED)':'')+' ORDER BY seq DESC LIMIT 51',before?[id,before]:[id]);
    const mutes=host?await rows(tx,'SELECT account_id,message_id FROM live_chat_mutes WHERE room_id=? ORDER BY account_id LIMIT 100',[id]):[];
    const total=await one(tx,'SELECT hearts FROM live_reaction_totals WHERE room_id=?',[id]);
    const gifts=before?[]:await giftEvents(tx,r);
    return {gifts,hearts:Number(total?.hearts??0),canReact:reactionAllowed,enabled,muted:silenced,canSend:canWrite(true,host,enabled,silenced),host,serverTime:now,hasMore:list.length>50,items:list.slice(0,50).reverse().map(m=>messageView(m,r,a)),mutes:mutes.map(m=>({messageId:m.message_id,sender:label(r,m.account_id)}))};
   }
   if(method==='POST'&&!action){
    const rid=uuid(d.requestId),value=chatText(d.body);
    const old=await one(tx,'SELECT '+fields+' FROM live_chat_messages WHERE room_id=? AND sender_id=? AND request_id=?',[id,a.id,rid]);
    if(old){if(old.body_text!==value)fail(409,'request_reused','Identificador reutilizado.');return {message:messageView(old,r,a)};}
    if(!canWrite(true,host,enabled,silenced))fail(403,'chat_disabled','Envio de comentários indisponível.');
    await limit(tx,a.id,'SEND',15);
    const mid=randomUUID();await rows(tx,'INSERT INTO live_chat_messages(id,room_id,sender_id,request_id,body_text,created_at) VALUES (?,?,?,?,?,UTC_TIMESTAMP())',[mid,id,a.id,rid,value]);
    return {message:messageView(await one(tx,'SELECT '+fields+' FROM live_chat_messages WHERE id=?',[mid]),r,a)};
   }
   if(!host)missing();
   if(method==='PATCH'&&action==='settings'){
    if(typeof d.enabled!=='boolean')fail(400,'invalid_settings','Preferência inválida.');
    await rows(tx,'INSERT INTO live_chat_settings(room_id,enabled) VALUES (?,?) ON DUPLICATE KEY UPDATE enabled=VALUES(enabled)',[id,Number(d.enabled)]);
    await audit(tx,id,a,d.enabled?'ENABLE':'DISABLE');return {enabled:d.enabled};
   }
   if(method==='POST'&&action==='moderation'){
    const mid=uuid(d.messageId);if(!['REMOVE','MUTE','UNMUTE'].includes(d.action))fail(400,'invalid_action','Ação inválida.');
    const m=await one(tx,'SELECT sender_id FROM live_chat_messages WHERE room_id=? AND id=?',[id,mid]);if(!m||d.action!=='REMOVE'&&m.sender_id===r.host_id)missing();
    if(d.action==='REMOVE')await rows(tx,'UPDATE live_chat_messages SET removed_at=COALESCE(removed_at,UTC_TIMESTAMP()) WHERE id=?',[mid]);
    else if(d.action==='MUTE'){
     const count=await one(tx,'SELECT COUNT(*) AS total FROM live_chat_mutes WHERE room_id=?',[id]);
     if(Number(count.total)>=100&&!await one(tx,'SELECT account_id FROM live_chat_mutes WHERE room_id=? AND account_id=?',[id,m.sender_id]))fail(409,'mute_limit','Limite de silenciamentos desta sala.');
     await rows(tx,'INSERT IGNORE INTO live_chat_mutes(room_id,account_id,message_id) VALUES (?,?,?)',[id,m.sender_id,mid]);
    }else await rows(tx,'DELETE FROM live_chat_mutes WHERE room_id=? AND account_id=?',[id,m.sender_id]);
    await audit(tx,id,a,d.action,mid);return {applied:true};
   }
   missing();
  });
  if(method==='POST'||method==='PATCH')changed(id);
  json(res,200,result);return true;
 };
}
