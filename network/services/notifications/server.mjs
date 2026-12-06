import {randomUUID,createHash} from 'node:crypto';
import {server,json,body,fail,uuid,portEnv,secretEnv,equalSecret} from '../../shared/http.mjs';
import {poolFromEnv,rows,one,transaction} from '../../shared/db.mjs';
import {adult,admin} from '../../shared/policy.mjs';
import {identify,accounts} from './identity.mjs';
import {followerPage} from './channels.mjs';
import {definition,validAudience,preferences,allowed,noticeView} from './policy.mjs';
const db=poolFromEnv(),port=portEnv('PORT',8108);
const keys={CONTENT:secretEnv('NOTIFICATION_CONTENT_KEY'),REALTIME:secretEnv('NOTIFICATION_REALTIME_KEY'),SUBSCRIPTION:secretEnv('NOTIFICATION_SUBSCRIPTION_KEY'),MESSAGING:secretEnv('NOTIFICATION_MESSAGING_KEY')};
if(new Set([...Object.values(keys),secretEnv('NOTIFICATION_CHANNEL_KEY'),secretEnv('INTERNAL_KEY')]).size!==6)throw Error('Use segredos distintos.');
function internal(req){
 const source=req.headers['x-privehub-notification-source'];
 if(typeof source!=='string'||!Object.hasOwn(keys,source)||!equalSecret(req.headers['x-privehub-notification-key'],keys[source]))fail(403,'forbidden','Acesso interno necessário.');
 return source;
}
function timestamp(v){
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(v))fail(400,'invalid_date','Data inválida.');
 const t=Date.parse(v.replace(' ','T')+'Z');
 if(!Number.isFinite(t)||new Date(t).toISOString().slice(0,19).replace('T',' ')!==v)fail(400,'invalid_date','Data inválida.');
 return t;
}
function page(url){const raw=url.searchParams.get('offset')??'0';if(!/^\d{1,6}$/.test(raw)||Number(raw)>100000)fail(400,'invalid_page','Paginação inválida.');return Number(raw);}
function missing(){fail(404,'not_found','Notificação indisponível.');}
async function ingest(source,d){
 const id=uuid(d.id),channelId=uuid(d.channelId),resourceId=uuid(d.resourceId),recipientId=d.recipientId===null?null:uuid(d.recipientId),type=d.type;
 if(!validAudience(source,type,recipientId))fail(400,'invalid_event','Evento inválido para o serviço.');
 const created=timestamp(d.createdAt),expires=timestamp(d.expiresAt);
 if(expires<=created||expires-created>2592000000||created>Date.now()+300000)fail(400,'invalid_expiration','Validade inválida.');
 const hash=createHash('sha256').update(JSON.stringify([type,channelId,resourceId,recipientId,d.createdAt,d.expiresAt])).digest('hex');
 await transaction(db,async tx=>{
  await rows(tx,'INSERT INTO notification_events(source,id,event_type,channel_id,resource_id,recipient_id,payload_hash,created_at,expires_at,next_attempt_at) VALUES (?,?,?,?,?,?,?,?,?,UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE id=id',[source,id,type,channelId,resourceId,recipientId,hash,d.createdAt,d.expiresAt]);
  const e=await one(tx,'SELECT payload_hash FROM notification_events WHERE source=? AND id=? FOR UPDATE',[source,id]);
  if(e.payload_hash!==hash)fail(409,'event_reused','Identificador de evento reutilizado.');
 });
}
async function deliver(e){
 const type=definition(e.event_type);
 if(!type)throw Error('Invalid event.');
 let ids=[],done=true,cursor=e.cursor_id;
 if(type.audience==='DIRECT'){
  const a=(await accounts([e.recipient_id])).find(a=>a.id===e.recipient_id);
  if(adult(a))ids=[a.id];
 }else{
  const result=await followerPage(e.channel_id,e.cursor_id);
  ids=[...new Set(result.ids.map(uuid))];done=result.done;cursor=result.cursor;
 }
 await transaction(db,async tx=>{
  const fresh=await one(tx,'SELECT *,expires_at>UTC_TIMESTAMP() AS valid FROM notification_events WHERE source=? AND id=? FOR UPDATE',[e.source,e.id]);
  if(!fresh||fresh.completed||fresh.cursor_id!==e.cursor_id)return;
  if(!Number(fresh.valid)){await rows(tx,'UPDATE notification_events SET completed=1 WHERE source=? AND id=?',[e.source,e.id]);return;}
  for(const id of ids){
   const p=await one(tx,'SELECT * FROM notification_preferences WHERE account_id=?',[id]);
   // The audience has already been verified by Identity or Channels. Preferences are also applied at read time.
   if(type.preference&&!preferences(p)[type.preference])continue;
   await rows(tx,'INSERT INTO notifications(id,account_id,source,event_id,created_at) VALUES (?,?,?,?,UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE id=id',[randomUUID(),id,e.source,e.id]);
  }
  await rows(tx,'UPDATE notification_events SET cursor_id=?,completed=?,next_attempt_at=UTC_TIMESTAMP() WHERE source=? AND id=?',[cursor,Number(done),e.source,e.id]);
 });
}
let running=false;
async function sweep(){
 if(running)return;running=true;
 try{
  await rows(db,'UPDATE notification_events SET completed=1 WHERE completed=0 AND expires_at<=UTC_TIMESTAMP() LIMIT 100');
  const jobs=await rows(db,'SELECT * FROM notification_events WHERE completed=0 AND expires_at>UTC_TIMESTAMP() AND next_attempt_at<=UTC_TIMESTAMP() ORDER BY next_attempt_at,source,id LIMIT 10');
  for(const job of jobs){
   try{await deliver(job);}
   catch(e){console.error('notification_delivery_failed',job.source,e.code??e.name);await rows(db,'UPDATE notification_events SET next_attempt_at=UTC_TIMESTAMP()+INTERVAL 15 SECOND WHERE source=? AND id=? AND completed=0',[job.source,job.id]);}
  }
 }catch(e){console.error('notification_worker_failed',e.code??e.name);}
 finally{running=false;}
}
const from=" FROM notifications n JOIN notification_events e ON e.source=n.source AND e.id=n.event_id LEFT JOIN notification_preferences p ON p.account_id=n.account_id ";
const visible="n.account_id=? AND e.expires_at>UTC_TIMESTAMP() AND (e.event_type<>'POST_PUBLISHED' OR COALESCE(p.posts,1)=1) AND (e.event_type<>'LIVE_STARTED' OR COALESCE(p.lives,1)=1) AND (e.event_type NOT IN ('CALL_INVITED','CALL_ACCEPTED','CALL_DECLINED','CALL_ENDED') OR COALESCE(p.calls,1)=1)";
server(async(req,res,url)=>{
 const method=req.method,path=url.pathname;
 if(method==='GET'&&path==='/health'){await one(db,'SELECT 1 AS ok');return json(res,200,{service:'notifications',status:'ok'});}
 if(method==='POST'&&path==='/internal/notifications/events'){await ingest(internal(req),await body(req));return json(res,202,{accepted:true});}
 if(!path.startsWith('/v1/notifications'))missing();
 const a=await identify(req);
 if(method==='GET'&&path==='/v1/notifications/admin/queue'){
  if(!admin(a))fail(403,'forbidden','Acesso administrativo necessário.');
  const r=await one(db,'SELECT COUNT(*) AS total FROM notification_events WHERE completed=0 AND expires_at>UTC_TIMESTAMP()');
  return json(res,200,{pendingEvents:Number(r.total)});
 }
 if(!adult(a))fail(403,'age_required','Maioridade verificada necessária.');
 if(method==='GET'&&path==='/v1/notifications'){
  const offset=page(url),unread=url.searchParams.get('unread')==='true'?' AND n.read_at IS NULL':'';
  const r=await rows(db,'SELECT n.id,n.account_id,n.created_at,n.read_at,e.event_type,e.channel_id,e.resource_id,e.expires_at'+from+'WHERE '+visible+unread+' ORDER BY n.created_at DESC,n.id DESC LIMIT 31 OFFSET '+offset,[a.id]);
  return json(res,200,{items:r.slice(0,30).map(noticeView),nextOffset:r.length>30?offset+30:null});
 }
 if(method==='GET'&&path==='/v1/notifications/unread-count'){
  const r=await one(db,'SELECT COUNT(*) AS total'+from+'WHERE '+visible+' AND n.read_at IS NULL',[a.id]);
  return json(res,200,{count:Number(r.total)});
 }
 if(method==='GET'&&path==='/v1/notifications/preferences')return json(res,200,{preferences:preferences(await one(db,'SELECT * FROM notification_preferences WHERE account_id=?',[a.id]))});
 if(method==='PATCH'&&path==='/v1/notifications/preferences'){
  const d=await body(req);if([d.posts,d.lives,d.calls].some(x=>typeof x!=='boolean'))fail(400,'invalid_preferences','Preferências inválidas.');
  await rows(db,'INSERT INTO notification_preferences(account_id,posts,lives,calls) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE posts=VALUES(posts),lives=VALUES(lives),calls=VALUES(calls),updated_at=UTC_TIMESTAMP()',[a.id,Number(d.posts),Number(d.lives),Number(d.calls)]);
  return json(res,200,{preferences:{posts:d.posts,lives:d.lives,calls:d.calls}});
 }
 if(method==='POST'&&path==='/v1/notifications/read-all'){
  const r=await rows(db,'UPDATE notifications n JOIN notification_events e ON e.source=n.source AND e.id=n.event_id LEFT JOIN notification_preferences p ON p.account_id=n.account_id SET n.read_at=UTC_TIMESTAMP() WHERE '+visible+' AND n.read_at IS NULL',[a.id]);
  return json(res,200,{updated:r.affectedRows});
 }
 const mark=/^\/v1\/notifications\/([^/]+)\/read$/.exec(path);
 if(method==='POST'&&mark){
  const id=uuid(mark[1]);
  const r=await one(db,'SELECT n.id'+from+'WHERE '+visible+' AND n.id=?',[a.id,id]);if(!r)missing();
  await rows(db,'UPDATE notifications SET read_at=COALESCE(read_at,UTC_TIMESTAMP()) WHERE account_id=? AND id=?',[a.id,id]);
  return json(res,200,{read:true});
 }
 missing();
},port);
const timer=setInterval(sweep,2000);timer.unref();void sweep();
