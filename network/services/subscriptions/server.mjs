import {enqueueNotice,startNoticeWorker} from '../../shared/notification-outbox.mjs';
import {randomUUID} from 'node:crypto';
import {server,json,body,fail,text,uuid,portEnv,secretEnv,equalSecret} from '../../shared/http.mjs';
import {poolFromEnv,rows,one,transaction} from '../../shared/db.mjs';
import {adult,admin} from '../../shared/policy.mjs';
import {identify,accounts} from './identity.mjs';
import {channelInfo} from './channels.mjs';
import {eligiblePlan,freeEligible,grantEligible,canListChannel,effective,entitlement,effectiveStatus} from './policy.mjs';

const db=poolFromEnv(),port=portEnv('PORT',8105),contentKey=secretEnv('SUBSCRIPTION_CONTENT_KEY');
startNoticeWorker(db,'SUBSCRIPTION');
const clock=async tx=>(await one(tx,"SELECT DATE_FORMAT(UTC_TIMESTAMP(),'%Y-%m-%d %H:%i:%s') AS now")).now;
function missing(){fail(404,'not_found','Assinatura indisponível.');}
function adultOnly(a){if(!adult(a))fail(403,'age_required','Maioridade verificada necessária.');}
function adminOnly(a){if(!admin(a))fail(403,'forbidden','Acesso administrativo necessário.');}
function view(r,now,privateView=false){
  return {id:r.id,channelId:r.channel_id,planId:r.plan_id,planName:r.plan_name,level:r.level_rank,priceCents:r.price_cents,currency:r.currency,source:r.source,status:effectiveStatus(r,now),startsAt:r.starts_at,expiresAt:r.expires_at,cancelledAt:r.cancelled_at,autoRenew:false,revision:r.revision,...(privateView?{accountId:r.account_id}:{})};
}
function page(url){
  const raw=url.searchParams.get('offset')??'0';
  if(!/^\d{1,6}$/.test(raw)||Number(raw)>100000)fail(400,'invalid_page','Paginação inválida.');
  return Number(raw);
}
async function list(res,url,filter,args,privateView=false){
  const offset=page(url),now=await clock(db);
  const r=await rows(db,"SELECT * FROM subscriptions WHERE status<>'INACTIVE' AND "+filter+' ORDER BY created_at DESC,id DESC LIMIT 31 OFFSET '+offset,args);
  return json(res,200,{items:r.slice(0,30).map(x=>view(x,now,privateView)),nextOffset:r.length>30?offset+30:null});
}
async function audit(tx,s,actor,requestId,action,planId,days,reason){
  await rows(tx,'INSERT INTO subscription_events(subscription_id,actor_id,request_id,action,plan_id,duration_days,reason,revision) VALUES (?,?,?,?,?,?,?,?)',[s.id,actor.id,requestId,action,planId,days,reason,s.revision]);
}
async function replay(tx,s,actor,requestId,action,planId,days,reason){
  const event=await one(tx,'SELECT * FROM subscription_events WHERE actor_id=? AND request_id=?',[actor.id,requestId]);
  if(!event)return false;
  if(event.subscription_id!==s.id||event.action!==action||event.plan_id!==planId||(event.duration_days===null?null:Number(event.duration_days))!==days||event.reason!==reason)fail(409,'request_reused','Identificador de operação já utilizado.');
  // The replay returns the latest state, never extends or reinstates access.
  return true;
}
async function withDuplicateProtection(fn){
  try{return await transaction(db,fn);}
  catch(e){if(e.code==='ER_DUP_ENTRY')fail(409,'request_reused','Operação concorrente ou identificador já utilizado. Recarregue.');throw e;}
}
async function start(actor,target,c,p,data,source){
  const rid=uuid(data.requestId),days=source==='FREE'?30:data.days;
  if(!Number.isInteger(days)||days<1||days>365)fail(400,'invalid_duration','Duração de 1 a 365 dias.');
  const action=source==='FREE'?'FREE_START':'GRANT',reason=source==='FREE'?'free_plan':text(data.reason,120);
  return withDuplicateProtection(async tx=>{
    await rows(tx,'INSERT INTO subscriptions(id,account_id,channel_id) VALUES (?,?,?) ON DUPLICATE KEY UPDATE id=id',[randomUUID(),target.id,c.id]);
    let s=await one(tx,'SELECT * FROM subscriptions WHERE account_id=? AND channel_id=? FOR UPDATE',[target.id,c.id]);
    const now=await clock(tx);
    if(await replay(tx,s,actor,rid,action,p.id,days,reason))return view(s,now);
    // A new active period is never silently overwritten or extended.
    if(effective(s,now))fail(409,'active_subscription','Já existe uma assinatura ativa neste canal.');
    // A revoked subscription cannot be reactivated by the member.
    if(s.status==='REVOKED'&&source==='FREE')fail(403,'revoked','Assinatura revogada. Contate o suporte.');
    await rows(tx,"UPDATE subscriptions SET plan_id=?,level_rank=?,plan_name=?,price_cents=?,currency=?,source=?,status='ACTIVE',starts_at=UTC_TIMESTAMP(),expires_at=UTC_TIMESTAMP()+INTERVAL ? DAY,cancelled_at=NULL,revision=revision+1 WHERE id=?",[p.id,p.level,p.name,p.priceCents,p.currency,source,days,s.id]);
    s=await one(tx,'SELECT * FROM subscriptions WHERE id=?',[s.id]);
    await audit(tx,s,actor,rid,action,p.id,days,reason);
    await enqueueNotice(tx,{key:'subscription:'+s.id+':'+s.revision,type:'SUBSCRIPTION_STARTED',channelId:s.channel_id,resourceId:s.id,recipientId:s.account_id,ttl:2592000});
    return view(s,await clock(tx));
  });
}
async function change(actor,id,data,action){
  const rid=uuid(data.requestId),reason=action==='CANCEL'?'member_cancel':text(data.reason,120);
  if(!Number.isInteger(data.revision)||data.revision<1)fail(400,'invalid_revision','Revisão inválida.');
  return withDuplicateProtection(async tx=>{
    let s=await one(tx,'SELECT * FROM subscriptions WHERE id=? FOR UPDATE',[id]);
    if(!s||action==='CANCEL'&&s.account_id!==actor.id||s.status==='INACTIVE')missing();
    if(await replay(tx,s,actor,rid,action,null,null,reason))return view(s,await clock(tx),action==='REVOKE');
    const now=await clock(tx);
    if(Number(s.revision)!==data.revision)fail(409,'stale_revision','Assinatura alterada. Recarregue.');
    if(action==='CANCEL'){
      if(!effective(s,now))fail(409,'inactive_subscription','Assinatura não está ativa.');
      if(s.cancelled_at!==null){await audit(tx,s,actor,rid,action,null,null,reason);return view(s,now);}
      await rows(tx,'UPDATE subscriptions SET cancelled_at=UTC_TIMESTAMP(),revision=revision+1 WHERE id=?',[id]);
    }else{
      if(s.status==='REVOKED'){await audit(tx,s,actor,rid,action,null,null,reason);return view(s,now,true);}
      await rows(tx,"UPDATE subscriptions SET status='REVOKED',revision=revision+1 WHERE id=?",[id]);
    }
    s=await one(tx,'SELECT * FROM subscriptions WHERE id=?',[id]);
    await audit(tx,s,actor,rid,action,null,null,reason);
    await enqueueNotice(tx,{key:'subscription:'+s.id+':'+s.revision,type:action==='CANCEL'?'SUBSCRIPTION_CANCELLED':'SUBSCRIPTION_REVOKED',channelId:s.channel_id,resourceId:s.id,recipientId:s.account_id,ttl:2592000});
    return view(s,await clock(tx),action==='REVOKE');
  });
}
server(async(req,res,url)=>{
  const method=req.method,path=url.pathname;
  if(method==='GET'&&path==='/health'){await one(db,'SELECT 1 AS ok');return json(res,200,{service:'subscriptions',status:'ok'});}
  if(method==='POST'&&path==='/internal/realtime/entitlements'){
    const key=process.env.REALTIME_SUBSCRIPTION_KEY;
    if(!key||!/^[a-f0-9]{64}$/i.test(key)||!equalSecret(req.headers['x-privehub-realtime-subscription-key'],key))fail(403,'forbidden','Acesso interno necessário.');
    const data=await body(req),cid=uuid(data.channelId);
    if(!Array.isArray(data.accountIds)||data.accountIds.length>100)fail(400,'invalid_ids','Lista inválida.');
    const ids=[...new Set(data.accountIds.map(uuid))];if(!ids.length)return json(res,200,{entitlements:[]});
    const users=new Set((await accounts(ids)).filter(adult).map(a=>a.id));
    const marks=ids.map(()=>'?').join(','),now=await clock(db);
    const r=await rows(db,"SELECT * FROM subscriptions WHERE channel_id=? AND account_id IN ("+marks+") AND status='ACTIVE' AND starts_at<=UTC_TIMESTAMP() AND expires_at>UTC_TIMESTAMP()",[cid,...ids]);
    return json(res,200,{entitlements:r.filter(s=>users.has(s.account_id)).map(s=>entitlement(s,s.account_id,cid,now)).filter(Boolean)});
  }
  if(method==='POST'&&path==='/internal/subscriptions/entitlements'){
    if(!equalSecret(req.headers['x-privehub-subscription-content-key'],contentKey))fail(403,'forbidden','Acesso interno necessário.');
    const actor=await identify(req),data=await body(req);
    if(!Array.isArray(data.channelIds)||data.channelIds.length>60)fail(400,'invalid_ids','Lista inválida.');
    const ids=[...new Set(data.channelIds.map(uuid))];
    if(!adult(actor)||!ids.length)return json(res,200,{entitlements:[]});
    const marks=ids.map(()=>'?').join(','),now=await clock(db);
    const r=await rows(db,"SELECT * FROM subscriptions WHERE account_id=? AND channel_id IN ("+marks+") AND status='ACTIVE' AND starts_at<=UTC_TIMESTAMP() AND expires_at>UTC_TIMESTAMP()",[actor.id,...ids]);
    return json(res,200,{entitlements:r.map(s=>entitlement(s,actor.id,s.channel_id,now)).filter(Boolean)});
  }
  if(!path.startsWith('/v1/subscriptions'))fail(404,'not_found','Rota inexistente.');
  const actor=await identify(req);
  if(method==='GET'&&path==='/v1/subscriptions/mine'){adultOnly(actor);return list(res,url,'account_id=?',[actor.id]);}
  if(method==='POST'&&path==='/v1/subscriptions/free'){
    adultOnly(actor);const data=await body(req);
    const {channel:c,plan:p}=await channelInfo(uuid(data.channelId),uuid(data.planId));
    if(!eligiblePlan(actor,c,p))missing();
    if(!freeEligible(actor,c,p))fail(409,'payment_required','Plano pago ainda não possui integração de pagamento.');
    return json(res,200,{subscription:await start(actor,actor,c,p,data,'FREE')});
  }
  if(method==='POST'&&path==='/v1/subscriptions/admin/grant'){
    adminOnly(actor);const data=await body(req),targetId=uuid(data.accountId);
    const [result,users]=await Promise.all([channelInfo(uuid(data.channelId),uuid(data.planId)),accounts([targetId])]);
    const target=users.find(a=>a.id===targetId);
    if(!grantEligible(actor,target,result.channel,result.plan))fail(403,'grant_forbidden','Concessão não permitida.');
    return json(res,200,{subscription:await start(actor,target,result.channel,result.plan,data,'COMPLIMENTARY')});
  }
  if(method==='GET'&&path==='/v1/subscriptions/admin'){
    adminOnly(actor);const id=url.searchParams.has('channelId')?uuid(url.searchParams.get('channelId')):null;
    return list(res,url,id?'channel_id=?':'1=1',id?[id]:[],true);
  }
  const channelMatch=/^\/v1\/subscriptions\/channels\/([^/]+)$/.exec(path);
  if(method==='GET'&&channelMatch){
    const cid=uuid(channelMatch[1]),{channel:c}=await channelInfo(cid);
    if(!canListChannel(actor,c))missing();
    return list(res,url,'channel_id=?',[cid],true);
  }
  const adminRevoke=/^\/v1\/subscriptions\/admin\/([^/]+)\/revoke$/.exec(path);
  if(method==='POST'&&adminRevoke){adminOnly(actor);return json(res,200,{subscription:await change(actor,uuid(adminRevoke[1]),await body(req),'REVOKE')});}
  const match=/^\/v1\/subscriptions\/([^/]+)(?:\/(cancel))?$/.exec(path);
  if(!match)fail(404,'not_found','Rota inexistente.');
  adultOnly(actor);const id=uuid(match[1]);
  if(method==='GET'&&!match[2]){
    const s=await one(db,"SELECT * FROM subscriptions WHERE id=? AND account_id=? AND status<>'INACTIVE'",[id,actor.id]);if(!s)missing();
    return json(res,200,{subscription:view(s,await clock(db))});
  }
  if(method==='POST'&&match[2]==='cancel')return json(res,200,{subscription:await change(actor,id,await body(req),'CANCEL')});
  fail(404,'not_found','Rota inexistente.');
},port);
