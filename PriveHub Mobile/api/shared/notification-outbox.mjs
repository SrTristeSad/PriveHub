import {randomUUID} from 'node:crypto';
import {rows} from './db.mjs';
import {secretEnv} from './http.mjs';
// Called inside the producer's own transaction. No network call while committing the event.
export async function enqueueNotice(tx,{key,type,channelId,resourceId,recipientId=null,ttl=86400}){
 if(!Number.isInteger(ttl)||ttl<1||ttl>2592000)throw Error('Invalid notification TTL.');
 await rows(tx,'INSERT INTO notification_outbox(id,event_key,event_type,channel_id,resource_id,recipient_id,created_at,expires_at,next_attempt_at) VALUES (?,?,?,?,?,?,UTC_TIMESTAMP(),UTC_TIMESTAMP()+INTERVAL ? SECOND,UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE id=id',[randomUUID(),key,type,channelId,resourceId,recipientId,ttl]);
}
export function startNoticeWorker(db,source){
 const key=secretEnv('NOTIFICATION_KEY'),base=new URL(process.env.NOTIFICATIONS_URL??'http://127.0.0.1:8108');
 if(base.username||base.password||base.pathname!=='/'||base.search||base.hash||!['http:','https:'].includes(base.protocol)||(base.protocol==='http:'&&!['127.0.0.1','localhost','[::1]'].includes(base.hostname)))throw Error('NOTIFICATIONS_URL inválida.');
 let running=false;
 async function run(){
  if(running)return;running=true;
  try{
   const events=await rows(db,'SELECT * FROM notification_outbox WHERE delivered_at IS NULL AND next_attempt_at<=UTC_TIMESTAMP() AND expires_at>UTC_TIMESTAMP() ORDER BY next_attempt_at,id LIMIT 20');
   for(const e of events){
    try{
     const response=await fetch(new URL('/internal/notifications/events',base),{method:'POST',redirect:'error',signal:AbortSignal.timeout(4000),headers:{'Content-Type':'application/json','X-PriveHub-Notification-Source':source,'X-PriveHub-Notification-Key':key},body:JSON.stringify({id:e.id,type:e.event_type,channelId:e.channel_id,resourceId:e.resource_id,recipientId:e.recipient_id,createdAt:e.created_at,expiresAt:e.expires_at})});
     if(!response.ok)throw Error('Delivery rejected.');
     const result=await response.json();if(result.accepted!==true)throw Error('Invalid acknowledgement.');
     await rows(db,'UPDATE notification_outbox SET delivered_at=UTC_TIMESTAMP() WHERE id=? AND delivered_at IS NULL',[e.id]);
    }catch{
     const delay=Math.min(300,5*2**Math.min(Number(e.attempts),6));
     await rows(db,'UPDATE notification_outbox SET attempts=LEAST(attempts+1,1000000),next_attempt_at=UTC_TIMESTAMP()+INTERVAL ? SECOND WHERE id=? AND delivered_at IS NULL',[delay,e.id]);
    }
   }
  }catch(e){console.error('notice_outbox_failed',source,e.code??e.name);}
  finally{running=false;}
 }
 const timer=setInterval(run,2000);timer.unref();void run();
}
