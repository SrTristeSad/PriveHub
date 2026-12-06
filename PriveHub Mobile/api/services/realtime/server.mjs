import {giftsService} from './gifts.mjs';
import {attachChatSocket} from './chat-socket.mjs';
import {chatAccess} from './chat-policy.mjs';
import {chatHandler} from './chat.mjs';
import {enqueueNotice,startNoticeWorker} from '../../shared/notification-outbox.mjs';
import {randomUUID} from 'node:crypto';
import {server,json,body,fail,text,uuid,portEnv} from '../../shared/http.mjs';
import {poolFromEnv,rows,one,transaction} from '../../shared/db.mjs';
import {adult,admin,creator} from '../../shared/policy.mjs';
import {identify,accounts} from './identity.mjs';
import {channel,channels,rights} from './dependencies.mjs';
import {activeChannel,owner,levelAllowed,canInvite,current,invited,canJoin,canEnd} from './policy.mjs';
import * as lk from './livekit.mjs';
if(process.env.REALTIME_MODE!=='TEST')throw Error('Esta versão de Realtime exige ambiente TEST.');
const db=poolFromEnv(),port=portEnv('PORT',8107);
startNoticeWorker(db,'REALTIME');
const clock=async tx=>(await one(tx,"SELECT DATE_FORMAT(UTC_TIMESTAMP(),'%Y-%m-%d %H:%i:%s') AS now")).now;
function missing(){fail(404,'not_found','Sala indisponível.');}
function adultOnly(a){if(!adult(a))fail(403,'age_required','Maioridade verificada necessária.');}
function adminOnly(a){if(!admin(a))fail(403,'forbidden','Acesso administrativo necessário.');}
const view=r=>({id:r.id,channelId:r.channel_id,kind:r.kind,title:r.title,minimumLevel:Number(r.minimum_level),status:r.status,createdAt:r.created_at,expiresAt:r.expires_at,endedAt:r.ended_at,priceCredits:0});
const privateView=r=>({...view(r),hostId:r.host_id,guestId:r.guest_id,cleanupPending:Boolean(r.cleanup_pending),endReason:r.end_reason});
const prefView=p=>({available:Boolean(p?.available),allowAudio:Boolean(p?.allow_audio),allowVideo:Boolean(p?.allow_video),minimumLevel:Number(p?.minimum_level??0),priceCredits:0});
function level(v,c){if(!Number.isInteger(v)||v<0||v>10||v>0&&!c.activeLevels.includes(v))fail(400,'invalid_level','Escolha acesso gratuito ou um nível ativo.');return v;}
function page(url){const raw=url.searchParams.get('offset')??'0';if(!/^\d{1,6}$/.test(raw)||Number(raw)>100000)fail(400,'invalid_page','Paginação inválida.');return Number(raw);}
async function list(res,url,where,args,mapper=privateView){
 const offset=page(url),r=await rows(db,'SELECT * FROM rooms WHERE '+where+' ORDER BY created_at DESC,id DESC LIMIT 31 OFFSET '+offset,args);
 return json(res,200,{items:r.slice(0,30).map(mapper),nextOffset:r.length>30?offset+30:null});
}
async function blocked(tx,a,b){return Boolean(await one(tx,'SELECT owner_id FROM call_blocks WHERE (owner_id=? AND blocked_id=?) OR (owner_id=? AND blocked_id=?) LIMIT 1',[a,b,b,a]));}
async function audit(tx,r,actor,action,reason){await rows(tx,'INSERT INTO room_audit(room_id,actor_id,action,reason) VALUES (?,?,?,?)',[r.id,actor,action,reason]);}
async function lockRoom(tx,id){const r=await one(tx,'SELECT * FROM rooms WHERE id=? FOR UPDATE',[id]);if(!r)missing();return r;}
async function endTx(tx,r,actor,reason,status='ENDED'){
 if(!['ACTIVE','INVITED'].includes(r.status))return r;
 await rows(tx,'UPDATE rooms SET status=?,ended_at=UTC_TIMESTAMP(),end_reason=?,cleanup_pending=? WHERE id=?',[status,reason,r.status==='ACTIVE'?1:0,r.id]);
 await rows(tx,'DELETE FROM participant_slots WHERE room_id=?',[r.id]);
 await audit(tx,r,actor,status,reason);
 if(r.kind!=='LIVE'){
  const recipients=status==='DECLINED'?[r.guest_id]:[r.host_id,r.guest_id].filter(id=>id!==actor);
  for(const recipientId of recipients)await enqueueNotice(tx,{key:'call:'+r.id+':'+status+':'+recipientId,type:status==='DECLINED'?'CALL_DECLINED':'CALL_ENDED',channelId:r.channel_id,resourceId:r.id,recipientId,ttl:86400});
 }
 return one(tx,'SELECT * FROM rooms WHERE id=?',[r.id]);
}
async function cleanup(r){
 if(!r.cleanup_pending)return;
 try{await lk.destroy(r.livekit_name);await rows(db,"UPDATE rooms SET cleanup_pending=0 WHERE id=? AND status IN ('ENDED','DECLINED')",[r.id]);}
 catch(e){console.error('room_cleanup_pending',r.id,e.code??e.name);}
}
async function end(id,actor,reason,status='ENDED'){
 const r=await transaction(db,async tx=>{
  const fresh=await lockRoom(tx,id);
  if(actor&&!canEnd(actor,fresh))missing();
  if(!actor&&reason==='expired'&&fresh.expires_at>await clock(tx))return fresh;
  return endTx(tx,fresh,actor?.id??null,reason,status);
 });
 if(r.kind==='LIVE'&&r.status!=='ACTIVE')chatSocket?.end(r.id);
 await cleanup(r);
 return one(db,'SELECT * FROM rooms WHERE id=?',[id]);
}
async function right(a,c,n){return n>0?(await rights(c.id,[a.id])).get(a.id):null;}
async function getChannel(cid){const c=await channel(cid);if(!activeChannel(c))missing();return c;}
async function owned(a,cid){const c=await getChannel(cid);if(!owner(a,c))missing();return c;}
async function addSlots(tx,r,ids){
 for(const id of [...new Set(ids)].sort())await rows(tx,'INSERT INTO participant_slots(account_id,room_id) VALUES (?,?)',[id,r.id]);
}
async function make(a,c,kind,data,guest=null){
 const rid=uuid(data.requestId),title=kind==='LIVE'?text(data.title,120):'Chamada privada';
 const minimum=kind==='LIVE'?level(data.minimumLevel??0,c):Number(guest.pref.minimum_level);
 const prior=await one(db,'SELECT * FROM rooms WHERE requested_by=? AND request_id=?',[a.id,rid]);
 function replay(r){if(r.channel_id!==c.id||r.kind!==kind||r.title!==title||Number(r.minimum_level)!==minimum)fail(409,'request_reused','Identificador já usado.');return r;}
 if(prior)return replay(prior);
 const id=randomUUID(),r={id,livekit_name:'ph-'+id,kind};
 try{return await transaction(db,async tx=>{
  const existing=await one(tx,'SELECT * FROM rooms WHERE requested_by=? AND request_id=?',[a.id,rid]);if(existing)return replay(existing);
  if(kind!=='LIVE'){
   const pref=await one(tx,'SELECT * FROM call_preferences WHERE channel_id=? FOR UPDATE',[c.id]);
   if(!canInvite(a,c,pref,kind,guest.right,await blocked(tx,a.id,c.ownerId))||Number(pref.minimum_level)!==minimum)missing();
   const recent=await one(tx,"SELECT id FROM rooms WHERE guest_id=? AND channel_id=? AND kind<>'LIVE' AND created_at>UTC_TIMESTAMP()-INTERVAL 2 MINUTE LIMIT 1",[a.id,c.id]);
   if(recent)fail(429,'call_cooldown','Aguarde antes de convidar novamente.');
  }
  await rows(tx,'INSERT INTO rooms(id,channel_id,host_id,guest_id,kind,title,minimum_level,status,livekit_name,request_id,requested_by,created_at,expires_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,UTC_TIMESTAMP(),UTC_TIMESTAMP()+INTERVAL ? SECOND)',[id,c.id,c.ownerId,kind==='LIVE'?null:a.id,kind,title,minimum,kind==='LIVE'?'ACTIVE':'INVITED',r.livekit_name,rid,a.id,kind==='LIVE'?7200:60]);
  await addSlots(tx,r,kind==='LIVE'?[c.ownerId]:[c.ownerId,a.id]);
  if(kind==='LIVE')await lk.create(r);
  const fresh=await one(tx,'SELECT * FROM rooms WHERE id=?',[id]);
  await audit(tx,fresh,a.id,kind==='LIVE'?'START':'INVITE','created');
  if(kind!=='LIVE')await enqueueNotice(tx,{key:'invite:'+id,type:'CALL_INVITED',channelId:c.id,resourceId:id,recipientId:c.ownerId,ttl:60});
  return fresh;
 });}catch(e){
  // Ambiguous commits can leave a provider room. The orphan sweep checks SQL before deletion.
  if(e.code==='ER_DUP_ENTRY'||e.code==='ER_LOCK_DEADLOCK'){const existing=await one(db,'SELECT * FROM rooms WHERE requested_by=? AND request_id=?',[a.id,rid]);if(existing)return replay(existing);fail(409,'busy','Participante ocupado ou operação concorrente.');}
  throw e;
 }
}
async function accept(a,id){
 const initial=await one(db,'SELECT * FROM rooms WHERE id=?',[id]);if(!initial||initial.host_id!==a.id||initial.kind==='LIVE')missing();
 const c=await owned(a,initial.channel_id);
 const guest=(await accounts([initial.guest_id]))[0];
 const access=guest?await right(guest,c,Number(initial.minimum_level)):null;
 return transaction(db,async tx=>{
  const r=await lockRoom(tx,id),now=await clock(tx);
  if(r.host_id!==a.id)missing();
  if(current(r,now))return r;
  const pref=await one(tx,'SELECT * FROM call_preferences WHERE channel_id=?',[r.channel_id]);
  if(!invited(r,now)||!canInvite(guest,c,pref,r.kind,access,await blocked(tx,a.id,r.guest_id))||Number(pref.minimum_level)!==Number(r.minimum_level))missing();
  await lk.create(r);
  await rows(tx,"UPDATE rooms SET status='ACTIVE',expires_at=UTC_TIMESTAMP()+INTERVAL 30 MINUTE WHERE id=?",[id]);
  await audit(tx,r,a.id,'ACCEPT','host_accepted');
  await enqueueNotice(tx,{key:'accepted:'+id,type:'CALL_ACCEPTED',channelId:r.channel_id,resourceId:id,recipientId:r.guest_id,ttl:1800});
  return one(tx,'SELECT * FROM rooms WHERE id=?',[id]);
 });
}
async function tokenFor(a,id){
 const initial=await one(db,'SELECT * FROM rooms WHERE id=?',[id]);if(!initial)missing();
 const c=await getChannel(initial.channel_id),access=a.id===initial.host_id?null:await right(a,c,Number(initial.minimum_level));
 return transaction(db,async tx=>{
  const r=await lockRoom(tx,id),now=await clock(tx);
  const deny=r.kind!=='LIVE'&&await blocked(tx,r.host_id,r.guest_id);
  if(!canJoin(a,c,r,now,access,deny))missing();
  // Never recreate a provider room when issuing a token.
  if(!await lk.exists(r.livekit_name))fail(409,'room_closed','Sala encerrada no servidor de mídia.');
  const token=await lk.token(r,a);
  await rows(tx,'INSERT IGNORE INTO room_access(room_id,account_id) VALUES (?,?)',[id,a.id]);
  return token;
 });
}
async function liveFeed(a,url,res){
 adultOnly(a);const offset=page(url);
 const r=await rows(db,"SELECT * FROM rooms WHERE kind='LIVE' AND status='ACTIVE' AND expires_at>UTC_TIMESTAMP() ORDER BY created_at DESC,id DESC LIMIT 11 OFFSET "+offset);
 const batch=r.slice(0,10),map=await channels(batch.map(x=>x.channel_id));
 const visible=await Promise.all(batch.map(async room=>{
  const c=map.get(room.channel_id);if(!activeChannel(c))return null;
  const access=await right(a,c,Number(room.minimum_level));
  if(!canJoin(a,c,room,await clock(db),access))return null;
  const people=await lk.participants(room.livekit_name);
  // A scheduled/empty room is not shown. Host must have an unmuted audio/video track.
  const host=people?.find(p=>p.identity===room.host_id);
  if(host?.state!==2||!host.tracks?.some(t=>!t.muted&&(t.type===0||t.type===1)))return null;
  return view(room);
 }));
 return json(res,200,{items:visible.filter(Boolean),nextOffset:r.length>10?offset+10:null});
}
let chatSocket;
const liveGifts=giftsService({db,clock,lockRoom,getChannel,right,changed:id=>chatSocket?.changed(id)});
const handleChat=chatHandler({db,clock,lockRoom,getChannel,right,changed:id=>chatSocket?.changed(id)});
const listener=server(async(req,res,url)=>{
 const method=req.method,path=url.pathname;
 if(method==='GET'&&path==='/health'){await one(db,'SELECT 1 AS ok');return json(res,200,{service:'realtime',status:'ok'});}
 if(!path.startsWith('/v1/realtime/'))missing();
 const a=await identify(req);
 if(await liveGifts.handle(req,res,url,a))return;
 if(await handleChat(req,res,url,a))return;
 if(method==='GET'&&path==='/v1/realtime/lives')return liveFeed(a,url,res);
 if(method==='GET'&&path==='/v1/realtime/rooms/mine'){adultOnly(a);return list(res,url,'(host_id=? OR guest_id=?)',[a.id,a.id]);}
 if(method==='GET'&&path==='/v1/realtime/calls/incoming'){adultOnly(a);return list(res,url,"host_id=? AND status='INVITED' AND expires_at>UTC_TIMESTAMP()",[a.id]);}
 if(method==='GET'&&path==='/v1/realtime/admin/rooms'){adminOnly(a);return list(res,url,'1=1',[]);}
 if(method==='GET'&&path==='/v1/realtime/admin/reports'){
  adminOnly(a);const offset=page(url),r=await rows(db,"SELECT id,room_id,reporter_id,category,detail,created_at FROM room_reports ORDER BY CASE WHEN category IN ('AGE','CONSENT') THEN 0 ELSE 1 END,created_at DESC,id LIMIT 31 OFFSET "+offset);
  return json(res,200,{items:r.slice(0,30),nextOffset:r.length>30?offset+30:null});
 }
 const prefs=/^\/v1\/realtime\/channels\/([^/]+)\/(availability|live|call)$/.exec(path);
 if(prefs){
  adultOnly(a);const cid=uuid(prefs[1]),action=prefs[2];
  if(action==='availability'&&method==='GET'){
   const c=await getChannel(cid),p=await one(db,'SELECT * FROM call_preferences WHERE channel_id=?',[cid]);
   if(!owner(a,c)&&await blocked(db,a.id,c.ownerId))missing();
   const busy=Boolean(await one(db,'SELECT account_id FROM participant_slots WHERE account_id=?',[c.ownerId]));
   return json(res,200,{availability:{...prefView(p),busy}});
  }
  if(action==='availability'&&method==='PATCH'){
   const c=await owned(a,cid),d=await body(req),n=level(d.minimumLevel??0,c);
   if([d.available,d.allowAudio,d.allowVideo].some(v=>typeof v!=='boolean')||d.available&&!d.allowAudio&&!d.allowVideo)fail(400,'invalid_preferences','Preferências inválidas.');
   await rows(db,'INSERT INTO call_preferences(channel_id,available,allow_audio,allow_video,minimum_level) VALUES (?,?,?,?,?) ON DUPLICATE KEY UPDATE available=VALUES(available),allow_audio=VALUES(allow_audio),allow_video=VALUES(allow_video),minimum_level=VALUES(minimum_level),updated_at=UTC_TIMESTAMP()',[cid,Number(d.available),Number(d.allowAudio),Number(d.allowVideo),n]);
   return json(res,200,{availability:prefView(await one(db,'SELECT * FROM call_preferences WHERE channel_id=?',[cid]))});
  }
  if(action==='live'&&method==='POST'){
   const c=await owned(a,cid),d=await body(req);
   if(d.rightsConfirmed!==true)fail(400,'consent_required','Confirme consentimento e direitos de todos os participantes.');
   return json(res,201,{room:privateView(await make(a,c,'LIVE',d))});
  }
  if(action==='call'&&method==='POST'){
   const c=await getChannel(cid),d=await body(req);
   if(d.consentConfirmed!==true)fail(400,'consent_required','Confirme a participação voluntária na chamada.');
   if(!['AUDIO','VIDEO'].includes(d.kind))fail(400,'invalid_kind','Escolha AUDIO ou VIDEO.');
   const p=await one(db,'SELECT * FROM call_preferences WHERE channel_id=?',[cid]),access=await right(a,c,Number(p?.minimum_level??0));
   if(!canInvite(a,c,p,d.kind,access,await blocked(db,a.id,c.ownerId)))missing();
   return json(res,201,{room:privateView(await make(a,c,d.kind,d,{pref:p,right:access}))});
  }
  missing();
 }
 const block=/^\/v1\/realtime\/blocks\/([^/]+)$/.exec(path);
 if(block&&['POST','DELETE'].includes(method)){
  adultOnly(a);const id=uuid(block[1]);if(id===a.id)fail(400,'invalid_id','Conta inválida.');
  if(method==='DELETE')await rows(db,'DELETE FROM call_blocks WHERE owner_id=? AND blocked_id=?',[a.id,id]);
  else{
   await rows(db,'INSERT IGNORE INTO call_blocks(owner_id,blocked_id) VALUES (?,?)',[a.id,id]);
   const rooms=await rows(db,"SELECT id FROM rooms WHERE kind<>'LIVE' AND status IN ('INVITED','ACTIVE') AND ((host_id=? AND guest_id=?) OR (host_id=? AND guest_id=?))",[a.id,id,id,a.id]);
   for(const r of rooms)await end(r.id,a,'participant_blocked');
  }
  return json(res,200,{blocked:method==='POST'});
 }
 const m=/^\/v1\/realtime\/rooms\/([^/]+)(?:\/(accept|decline|end|token|report))?$/.exec(path);
 if(!m)missing();
 const id=uuid(m[1]),action=m[2];
 const r=await one(db,'SELECT * FROM rooms WHERE id=?',[id]);if(!r)missing();
 if(method==='POST'&&action==='token'){adultOnly(a);return json(res,200,await tokenFor(a,id));}
 if(method==='GET'&&!action){
  if(admin(a)||adult(a)&&[r.host_id,r.guest_id].includes(a.id))return json(res,200,{room:privateView(r)});
  adultOnly(a);const c=await getChannel(r.channel_id);
  if(r.kind!=='LIVE'||!canJoin(a,c,r,await clock(db),await right(a,c,Number(r.minimum_level))))missing();
  return json(res,200,{room:view(r)});
 }
 if(method==='POST'&&action==='accept'){adultOnly(a);const d=await body(req);if(d.consentConfirmed!==true)fail(400,'consent_required','Aceitação explícita necessária.');return json(res,200,{room:privateView(await accept(a,id))});}
 if(method==='POST'&&action==='decline'){
  if(!adult(a)||a.id!==r.host_id||r.kind==='LIVE')missing();
  const result=await transaction(db,async tx=>{const fresh=await lockRoom(tx,id);if(fresh.status!=='INVITED')fail(409,'invalid_state','Convite não está pendente.');return endTx(tx,fresh,a.id,'declined','DECLINED');});
  return json(res,200,{room:privateView(result)});
 }
 if(method==='POST'&&action==='end'){
  const d=await body(req),reason=text(d.reason??'ended',120);return json(res,200,{room:privateView(await end(id,a,reason))});
 }
 if(method==='POST'&&action==='report'){
  adultOnly(a);
  if(![r.host_id,r.guest_id].includes(a.id)&&!await one(db,'SELECT account_id FROM room_access WHERE room_id=? AND account_id=?',[id,a.id]))missing();
  const d=await body(req);if(!['AGE','CONSENT','ABUSE','PRIVACY','OTHER'].includes(d.category))fail(400,'invalid_category','Categoria inválida.');
  await rows(db,'INSERT INTO room_reports(id,room_id,reporter_id,category,detail) VALUES (?,?,?,?,?) ON DUPLICATE KEY UPDATE id=id',[randomUUID(),id,a.id,d.category,text(d.detail??'',1000,false)]);
  return json(res,202,{accepted:true});
 }
 missing();
},port);
chatSocket=attachChatSocket(listener,{authorize:async(id,token)=>{
 const a=await identify({headers:{authorization:'Bearer '+token}});
 const r=await one(db,'SELECT * FROM rooms WHERE id=?',[id]);if(r?.kind!=='LIVE')return null;
 const c=await getChannel(r.channel_id),access=a.id===r.host_id?null:await right(a,c,Number(r.minimum_level));
 const admitted=Boolean(await one(db,'SELECT account_id FROM room_access WHERE room_id=? AND account_id=?',[id,a.id]));
 return chatAccess(a,c,r,await clock(db),access,admitted)?a.id:null;
}});
liveGifts.start();
let running=false;
async function checkRoom(r){
 try{
  const now=await clock(db);
  if(r.expires_at<=now){await end(r.id,null,'expired');return;}
  if(r.status==='INVITED')return;
  const c=await channel(r.channel_id);
  if(!activeChannel(c)||c.ownerId!==r.host_id){await end(r.id,null,'channel_unavailable');return;}
  const people=await lk.participants(r.livekit_name);
  if(people===null){await end(r.id,null,'provider_closed');return;}
  const ids=[...new Set([r.host_id,...(r.guest_id?[r.guest_id]:[]),...people.map(p=>p.identity).filter(id=>/^[a-f0-9-]{36}$/.test(id))])];
  const map=new Map((await accounts(ids.slice(0,100))).map(a=>[a.id,a]));
  const host=map.get(r.host_id);
  if(!owner(host,c)){await end(r.id,null,'host_unavailable');return;}
  const others=ids.filter(id=>id!==r.host_id);
  const access=Number(r.minimum_level)>0?await rights(c.id,others.slice(0,100)):new Map();
  const deny=r.kind!=='LIVE'&&await blocked(db,r.host_id,r.guest_id);
  if(r.kind!=='LIVE'&&!canJoin(map.get(r.guest_id),c,r,now,access.get(r.guest_id),deny)){await end(r.id,null,'guest_unavailable');return;}
  for(const p of people)if(!canJoin(map.get(p.identity),c,r,now,access.get(p.identity),deny))await lk.remove(r.livekit_name,p.identity);
  const publisher=people.find(p=>p.identity===r.host_id);
  if(r.kind==='LIVE'&&Number(r.minimum_level)===0&&publisher?.state===2&&publisher.tracks?.some(t=>!t.muted&&(t.type===0||t.type===1))){
   await transaction(db,async tx=>{
    const fresh=await lockRoom(tx,r.id);
    const dbNow=await clock(tx);
    if(current(fresh,dbNow))await enqueueNotice(tx,{key:'live:'+r.id,type:'LIVE_STARTED',channelId:r.channel_id,resourceId:r.id,ttl:Math.max(1,Math.min(7200,Math.floor((Date.parse(fresh.expires_at.replace(' ','T')+'Z')-Date.parse(dbNow.replace(' ','T')+'Z'))/1000)))});
   });
  }
 }catch(e){console.error('room_check_failed',r.id,e.code??e.name);try{await end(r.id,null,'authorization_unavailable');}catch{}}
 finally{await rows(db,'UPDATE rooms SET checked_at=UTC_TIMESTAMP() WHERE id=?',[r.id]).catch(()=>{});}
}
async function sweep(){
 if(running)return;running=true;
 try{
  const expired=await rows(db,"SELECT id FROM rooms WHERE status IN ('ACTIVE','INVITED') AND expires_at<=UTC_TIMESTAMP() LIMIT 30");
  for(const r of expired)await end(r.id,null,'expired').catch(()=>{});
  const active=await rows(db,"SELECT * FROM rooms WHERE status='ACTIVE' ORDER BY checked_at IS NOT NULL,checked_at,id LIMIT 20");
  for(let i=0;i<active.length;i+=4)await Promise.allSettled(active.slice(i,i+4).map(checkRoom));
  const pending=await rows(db,"SELECT * FROM rooms WHERE cleanup_pending=1 ORDER BY ended_at LIMIT 20");
  for(const r of pending)await cleanup(r);
  // Isolated LiveKit instance only. Ignore young provider rooms to avoid deleting an in-flight SQL transaction.
  const rooms=await lk.allRooms();
  for(const live of rooms){
   if(!/^ph-[a-f0-9-]{36}$/.test(live.name))continue;
   const r=await one(db,'SELECT * FROM rooms WHERE livekit_name=?',[live.name]);
   if(r&&['ENDED','DECLINED'].includes(r.status)){await lk.destroy(live.name).catch(()=>{});continue;}
   const created=Number(live.creationTime);
   if(!r&&Number.isFinite(created)&&created>0&&Date.now()/1000-created>120)await lk.destroy(live.name).catch(()=>{});
  }
 }catch(e){console.error('realtime_sweep_failed',e.code??e.name);}finally{running=false;}
}
const timer=setInterval(sweep,10000);timer.unref();
