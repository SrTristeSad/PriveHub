import {randomUUID} from 'node:crypto';
import {server,json,body,fail,uuid,portEnv,text} from '../../shared/http.mjs';
import {poolFromEnv,rows,one,transaction} from '../../shared/db.mjs';
import {adult,admin} from '../../shared/policy.mjs';
import {enqueueNotice,startNoticeWorker} from '../../shared/notification-outbox.mjs';
import {identify,accounts} from './identity.mjs';
import {channel,channels} from './channels.mjs';
import {activeChannel,owns,participant,accessible,canCreate,canSend,canReport,other,messageText,cursor,pair,messageView,conversationView} from './policy.mjs';
const db=poolFromEnv(),port=portEnv('PORT',8109);
const fields='*,CAST(last_seq AS CHAR) AS last_seq_text,CAST(owner_read AS CHAR) AS owner_read_text,CAST(member_read AS CHAR) AS member_read_text';
const messageFields='*,CAST(seq AS CHAR) AS seq_text';
function missing(){fail(404,'not_found','Conversa indisponível.');}
function adminOnly(a){if(!admin(a))fail(403,'forbidden','Acesso administrativo necessário.');}
function adultOnly(a){if(!adult(a))fail(403,'age_required','Maioridade verificada necessária.');}
function page(url){const v=url.searchParams.get('offset')??'0';if(!/^\d{1,6}$/.test(v)||Number(v)>100000)fail(400,'invalid_page','Paginação inválida.');return Number(v);}
async function limit(tx,id,action,max,seconds){
 await rows(tx,'INSERT INTO messaging_limits(account_id,action,window_start,attempts) VALUES (?,?,UTC_TIMESTAMP(),0) ON DUPLICATE KEY UPDATE account_id=account_id',[id,action]);
 const row=await one(tx,'SELECT attempts,TIMESTAMPDIFF(SECOND,window_start,UTC_TIMESTAMP()) AS age FROM messaging_limits WHERE account_id=? AND action=? FOR UPDATE',[id,action]);
 if(Number(row.age)>=seconds)await rows(tx,'UPDATE messaging_limits SET window_start=UTC_TIMESTAMP(),attempts=1 WHERE account_id=? AND action=?',[id,action]);
 else{if(Number(row.attempts)>=max)fail(429,'rate_limited','Limite temporário de mensagens atingido.');await rows(tx,'UPDATE messaging_limits SET attempts=attempts+1 WHERE account_id=? AND action=?',[id,action]);}
}
async function lockPair(tx,a,b){
 const ids=pair(a,b);
 await rows(tx,'INSERT INTO message_pairs(low_id,high_id) VALUES (?,?) ON DUPLICATE KEY UPDATE low_id=low_id',ids);
 await one(tx,'SELECT low_id FROM message_pairs WHERE low_id=? AND high_id=? FOR UPDATE',ids);
}
async function blocked(tx,a,b){return Boolean(await one(tx,'SELECT owner_id FROM message_blocks WHERE (owner_id=? AND blocked_id=?) OR (owner_id=? AND blocked_id=?) LIMIT 1',[a,b,b,a]));}
async function get(tx,id,lock=false){return one(tx,'SELECT '+fields+' FROM conversations WHERE id=?'+(lock?' FOR UPDATE':''),[id]);}
async function context(a,id){const c=await get(db,id);if(!participant(a,c))missing();const ch=await channel(c.channel_id);if(!accessible(a,c,ch))missing();return {c,ch};}
async function create(a,cid,ch){if(!activeChannel(ch)||a.id===ch.ownerId)missing();
 return transaction(db,async tx=>{
  await lockPair(tx,a.id,ch.ownerId);
  const existing=await one(tx,'SELECT '+fields+' FROM conversations WHERE channel_id=? AND member_id=? FOR UPDATE',[cid,a.id]);
  const deny=await blocked(tx,a.id,ch.ownerId);
  if(existing){if(!accessible(a,existing,ch))missing();return conversationView(existing,a,deny);}
  const pref=await one(tx,'SELECT enabled FROM message_preferences WHERE channel_id=? FOR UPDATE',[cid]);
  if(!canCreate(a,ch,Number(pref?.enabled)===1,deny))missing();
  await limit(tx,a.id,'CREATE',10,3600);
  const id=randomUUID();
  await rows(tx,'INSERT INTO conversations(id,channel_id,owner_id,member_id,created_at,updated_at) VALUES (?,?,?,?,UTC_TIMESTAMP(),UTC_TIMESTAMP())',[id,cid,ch.ownerId,a.id]);
  return conversationView(await get(tx,id),a,false);
 });
}
async function send(a,id,d){
 const {c,ch}=await context(a,id),peerId=other(a,c),peer=(await accounts([peerId])).find(x=>x.id===peerId);
 const rid=uuid(d.requestId),value=messageText(d.body);
 return transaction(db,async tx=>{
  await lockPair(tx,a.id,peerId);
  const fresh=await get(tx,id,true);if(!accessible(a,fresh,ch))missing();
  const previous=await one(tx,'SELECT '+messageFields+' FROM messages WHERE conversation_id=? AND sender_id=? AND request_id=?',[id,a.id,rid]);
  if(previous){if(previous.body_text!==value)fail(409,'request_reused','Identificador já utilizado.');return messageView(previous);}
  if(!canSend(a,fresh,ch,peer,await blocked(tx,a.id,peerId)))missing();
  await limit(tx,a.id,'SEND',40,60);
  const mid=randomUUID();
  await rows(tx,'INSERT INTO messages(id,conversation_id,sender_id,request_id,body_text,created_at) VALUES (?,?,?,?,?,UTC_TIMESTAMP())',[mid,id,a.id,rid,value]);
  const m=await one(tx,'SELECT '+messageFields+' FROM messages WHERE id=?',[mid]);
  await rows(tx,'UPDATE conversations SET last_seq=CAST(? AS UNSIGNED),updated_at=UTC_TIMESTAMP() WHERE id=?',[m.seq_text,id]);
  await enqueueNotice(tx,{key:'message:'+mid,type:'MESSAGE_RECEIVED',channelId:fresh.channel_id,resourceId:id,recipientId:peerId,ttl:86400});
  return messageView(m);
 });
}
server(async(req,res,url)=>{
 const method=req.method,path=url.pathname;
 if(method==='GET'&&path==='/health'){await one(db,'SELECT 1 AS ok');return json(res,200,{service:'messaging',status:'ok'});}
 if(!path.startsWith('/v1/messaging/'))missing();
 const a=await identify(req);
 if(method==='GET'&&path==='/v1/messaging/admin/reports'){
  adminOnly(a);const offset=page(url);
  const r=await rows(db,"SELECT r.id,r.message_id,r.reporter_id,r.category,r.detail,r.created_at,m.sender_id,m.conversation_id,m.body_text FROM message_reports r JOIN messages m ON m.id=r.message_id WHERE r.status='OPEN' ORDER BY CASE WHEN r.category IN ('AGE','CONSENT') THEN 0 ELSE 1 END,r.created_at,r.id LIMIT 31 OFFSET "+offset);
  return json(res,200,{items:r.slice(0,30).map(x=>({id:x.id,messageId:x.message_id,reporterId:x.reporter_id,category:x.category,detail:x.detail,createdAt:x.created_at,senderId:x.sender_id,conversationId:x.conversation_id,reportedBody:x.body_text})),nextOffset:r.length>30?offset+30:null});
 }
 const resolve=/^\/v1\/messaging\/admin\/reports\/([^/]+)\/resolve$/.exec(path);
 if(method==='POST'&&resolve){
  adminOnly(a);const id=uuid(resolve[1]),d=await body(req),reason=text(d.reason,120);
  await transaction(db,async tx=>{
   const r=await one(tx,'SELECT r.*,m.sender_id FROM message_reports r JOIN messages m ON m.id=r.message_id WHERE r.id=? FOR UPDATE',[id]);
   if(!r||[r.reporter_id,r.sender_id].includes(a.id))missing();
   if(r.status==='OPEN')await rows(tx,"UPDATE message_reports SET status='RESOLVED',resolution=?,resolved_by=?,resolved_at=UTC_TIMESTAMP() WHERE id=?",[reason,a.id,id]);
  });return json(res,200,{resolved:true});
 }
 adultOnly(a);
 const pref=/^\/v1\/messaging\/channels\/([^/]+)\/(preferences|conversation)$/.exec(path);
 if(pref){
  const cid=uuid(pref[1]),action=pref[2],ch=await channel(cid);if(!activeChannel(ch))missing();
  if(action==='conversation'&&method==='POST')return json(res,200,{conversation:await create(a,cid,ch)});
  if(action==='preferences'&&method==='GET'){
   const p=await one(db,'SELECT enabled FROM message_preferences WHERE channel_id=?',[cid]);
   return json(res,200,{enabled:Number(p?.enabled)===1&&!await blockedForChannel(a,ch)});
  }
  if(action==='preferences'&&method==='PATCH'){
   if(!owns(a,ch))missing();const d=await body(req);if(typeof d.enabled!=='boolean')fail(400,'invalid_preferences','Preferência inválida.');
   await rows(db,'INSERT INTO message_preferences(channel_id,enabled,updated_at) VALUES (?,?,UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE enabled=VALUES(enabled),updated_at=UTC_TIMESTAMP()',[cid,Number(d.enabled)]);
   return json(res,200,{enabled:d.enabled});
  }
  missing();
 }
 const block=/^\/v1\/messaging\/blocks\/([^/]+)$/.exec(path);
 if(block&&['POST','DELETE'].includes(method)){
  const peer=uuid(block[1]);if(peer===a.id)missing();
  // Only permit blocking a known conversation peer (including suspended accounts).
  if(!await one(db,'SELECT id FROM conversations WHERE (owner_id=? AND member_id=?) OR (owner_id=? AND member_id=?) LIMIT 1',[a.id,peer,peer,a.id]))missing();
  await transaction(db,async tx=>{await lockPair(tx,a.id,peer);if(method==='POST')await rows(tx,'INSERT IGNORE INTO message_blocks(owner_id,blocked_id,created_at) VALUES (?,?,UTC_TIMESTAMP())',[a.id,peer]);else await rows(tx,'DELETE FROM message_blocks WHERE owner_id=? AND blocked_id=?',[a.id,peer]);});
  return json(res,200,{blocked:method==='POST'});
 }
 if(method==='GET'&&path==='/v1/messaging/conversations'){
  const offset=page(url),cid=url.searchParams.has('channelId')?uuid(url.searchParams.get('channelId')):null;
  const role=url.searchParams.get('role');if(role!==null&&!['owner','member'].includes(role))fail(400,'invalid_role','Filtro inválido.');
  const where=role==='owner'?'owner_id=?':role==='member'?'member_id=?':'(owner_id=? OR member_id=?)';
  const args=role?[a.id]:[a.id,a.id];if(cid)args.push(cid);
  const r=await rows(db,'SELECT '+fields+' FROM conversations WHERE '+where+(cid?' AND channel_id=?':'')+' ORDER BY updated_at DESC,id DESC LIMIT 31 OFFSET '+offset,args);
  const batch=r.slice(0,30),map=await channels(batch.map(c=>c.channel_id));
  const items=await Promise.all(batch.filter(c=>accessible(a,c,map.get(c.channel_id))).map(async c=>({...conversationView(c,a,await blocked(db,a.id,other(a,c))),channelName:map.get(c.channel_id)?.name??null})));
  return json(res,200,{items,nextOffset:r.length>30?offset+30:null});
 }
 const m=/^\/v1\/messaging\/conversations\/([^/]+)(?:\/(messages|read|report))?$/.exec(path);
 if(!m)missing();
 const id=uuid(m[1]),action=m[2];
 if(method==='POST'&&action==='messages')return json(res,200,{message:await send(a,id,await body(req))});
 if(method==='POST'&&action==='report'){
  // Preserve ability to report abuse after a channel suspension or block.
  const c=await get(db,id);if(!participant(a,c))missing();
  const d=await body(req),mid=uuid(d.messageId),detail=messageText(d.detail??'',1000,false);
  if(!['AGE','CONSENT','ABUSE','PRIVACY','SPAM','OTHER'].includes(d.category))fail(400,'invalid_category','Categoria inválida.');
  await transaction(db,async tx=>{
   const msg=await one(tx,'SELECT * FROM messages WHERE id=? AND conversation_id=?',[mid,id]);if(!canReport(a,c,msg))missing();
   const old=await one(tx,'SELECT id FROM message_reports WHERE message_id=? AND reporter_id=? AND category=?',[mid,a.id,d.category]);if(old)return;
   await limit(tx,a.id,'REPORT',30,3600);
   await rows(tx,'INSERT IGNORE INTO message_reports(id,message_id,reporter_id,category,detail,created_at) VALUES (?,?,?,?,?,UTC_TIMESTAMP())',[randomUUID(),mid,a.id,d.category,detail]);
  });return json(res,202,{accepted:true});
 }
 const {c,ch}=await context(a,id);
 if(method==='GET'&&!action)return json(res,200,{conversation:{...conversationView(c,a,await blocked(db,a.id,other(a,c))),channelName:ch.name??null}});
 if(method==='GET'&&action==='messages'){
  const before=url.searchParams.get('before'),after=url.searchParams.get('after');if(before!==null&&after!==null)fail(400,'invalid_cursor','Use apenas um cursor.');
  const args=[id];let filter='';
  if(before!==null){filter=' AND seq<CAST(? AS UNSIGNED)';args.push(cursor(before));}else if(after!==null){filter=' AND seq>CAST(? AS UNSIGNED)';args.push(cursor(after));}
  const r=await rows(db,'SELECT '+messageFields+' FROM messages WHERE conversation_id=?'+filter+' ORDER BY seq '+(after!==null?'ASC':'DESC')+' LIMIT 51',args);
  const items=r.slice(0,50).map(messageView);return json(res,200,{items:after!==null?items:items.reverse(),hasMore:r.length>50});
 }
 if(method==='POST'&&action==='read'){
  const d=await body(req),seq=cursor(d.seq),col=a.id===c.owner_id?'owner_read':'member_read';
  await transaction(db,async tx=>{
   const fresh=await get(tx,id,true);if(!participant(a,fresh))missing();
   if(seq!=='0'&&!await one(tx,'SELECT id FROM messages WHERE conversation_id=? AND seq=CAST(? AS UNSIGNED)',[id,seq]))fail(400,'invalid_cursor','Mensagem fora da conversa.');
   await rows(tx,'UPDATE conversations SET '+col+'=GREATEST('+col+',CAST(? AS UNSIGNED)) WHERE id=?',[seq,id]);
  });return json(res,200,{read:true});
 }
 missing();
},port);
async function blockedForChannel(a,ch){return a.id!==ch.ownerId&&await blocked(db,a.id,ch.ownerId);}
startNoticeWorker(db,'MESSAGING');
