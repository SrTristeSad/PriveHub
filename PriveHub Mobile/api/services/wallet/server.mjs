import {giftHandler} from './gifts.mjs';
import {giftReport} from './gift-reports.mjs';
import {giftSummary} from './gift-summary.mjs';
import {randomUUID} from 'node:crypto';
import {server,json,body,fail,text,uuid,portEnv,secretEnv,equalSecret} from '../../shared/http.mjs';
import {poolFromEnv,one,rows} from '../../shared/db.mjs';
import {adult,admin} from '../../shared/policy.mjs';
import {identify,accounts} from './identity.mjs';
import {amount,feeBps,split,accountKey,canAdjust,canHold,issueEntries,holdEntries,closeEntries} from './policy.mjs';
import {payloadHash,existing,post,transact} from './ledger.mjs';

if(process.env.WALLET_MODE!=='TEST')throw Error('Esta versão só suporta créditos fictícios. WALLET_MODE=TEST é obrigatório.');
const db=poolFromEnv(),port=portEnv('PORT',8106);
const keys={SUBSCRIPTION:secretEnv('WALLET_SUBSCRIPTION_KEY'),REALTIME:secretEnv('WALLET_REALTIME_KEY')};
if(keys.SUBSCRIPTION===keys.REALTIME||Object.values(keys).includes(secretEnv('INTERNAL_KEY')))throw Error('Use segredos distintos por serviço.');
const bps=feeBps(Number(process.env.PLATFORM_FEE_BPS??1000));
function adultOnly(a){if(!adult(a))fail(403,'age_required','Maioridade verificada necessária.');}
function adminOnly(a){if(!admin(a))fail(403,'forbidden','Acesso administrativo necessário.');}
function missing(){fail(404,'not_found','Operação indisponível.');}
function internalScope(req){
  const s=req.headers['x-privehub-wallet-service'];
  if(typeof s!=='string'||!Object.hasOwn(keys,s)||!equalSecret(req.headers['x-privehub-wallet-key'],keys[s]))fail(403,'forbidden','Acesso interno necessário.');
  return s;
}
function page(url){
  const raw=url.searchParams.get('offset')??'0';
  if(!/^\d{1,6}$/.test(raw)||Number(raw)>100000)fail(400,'invalid_page','Paginação inválida.');
  return Number(raw);
}
const operationView=o=>({id:o.id,kind:o.kind,referenceId:o.reference_id,createdAt:o.created_at,mode:'TEST'});
const holdView=h=>({id:h.id,referenceId:h.reference_id,service:h.service,amount:Number(h.amount),feeBps:Number(h.fee_bps),fee:Number(h.fee_amount),creatorNet:Number(h.amount)-Number(h.fee_amount),status:h.status,createdAt:h.created_at,closedAt:h.closed_at,mode:'TEST'});
async function balances(a){
  const user=accountKey('USER',a.id),earnings=accountKey('CREATOR',a.id);
  const r=await one(db,"SELECT COALESCE((SELECT balance FROM wallet_accounts WHERE account_key=?),0) AS available,COALESCE((SELECT balance FROM wallet_accounts WHERE account_key=?),0) AS earnings,COALESCE((SELECT SUM(amount) FROM wallet_holds WHERE payer_id=? AND status='HELD'),0) AS held",[user,earnings,a.id]);
  return {mode:'TEST',availableCredits:Number(r.available),heldCredits:Number(r.held),creatorCredits:Number(r.earnings),cashValue:null};
}
async function adjust(actor,data,burn){
  const id=uuid(data.accountId),rid=uuid(data.requestId),total=amount(data.amount),reason=text(data.reason,120);
  const target=(await accounts([id])).find(a=>a.id===id);
  if(!canAdjust(actor,target))fail(403,'adjustment_forbidden','Ajuste não permitido.');
  const scope='ADMIN:'+actor.id,kind=burn?'BURN_TEST':'ISSUE_TEST',hash=payloadHash([id,total,reason]);
  return transact(db,async tx=>{
    const prior=await existing(tx,scope,rid,kind,hash);
    if(prior)return operationView(prior);
    const op=await post(tx,{scope,requestId:rid,kind,hash,reason,entries:issueEntries(id,total,burn)});
    return operationView(await one(tx,'SELECT * FROM wallet_operations WHERE id=?',[op.id]));
  });
}
async function reserve(req,service,data){
  const payer=await identify(req),payerId=uuid(data.payerId),creatorId=uuid(data.creatorId);
  if(payer.id!==payerId)fail(403,'forbidden','Titular da carteira inválido.');
  const beneficiary=(await accounts([creatorId])).find(a=>a.id===creatorId);
  if(!canHold(payer,beneficiary))fail(403,'hold_forbidden','Participantes indisponíveis.');
  const reference=uuid(data.referenceId),rid=uuid(data.requestId),total=amount(data.amount);
  const hash=payloadHash([reference,payerId,creatorId,total]),scope='SERVICE:'+service;
  return transact(db,async tx=>{
    const prior=await existing(tx,scope,rid,'HOLD',hash);
    if(prior){
      const h=await one(tx,'SELECT * FROM wallet_holds WHERE service=? AND reference_id=?',[service,reference]);
      if(!h)throw Error('Reserva ausente.');
      return holdView(h);
    }
    const duplicate=await one(tx,'SELECT * FROM wallet_holds WHERE service=? AND reference_id=? FOR UPDATE',[service,reference]);
    if(duplicate)fail(409,'reference_reused','Referência já utilizada.');
    const id=randomUUID(),{fee}=split(total,bps);
    await rows(tx,'INSERT INTO wallet_holds(id,service,reference_id,payer_id,creator_id,amount,fee_bps,fee_amount) VALUES (?,?,?,?,?,?,?,?)',[id,service,reference,payerId,creatorId,total,bps,fee]);
    await post(tx,{scope,requestId:rid,kind:'HOLD',hash,referenceId:reference,reason:'test_reservation',entries:holdEntries(payerId,id,total)});
    return holdView(await one(tx,'SELECT * FROM wallet_holds WHERE id=?',[id]));
  });
}
async function close(service,id,data,action){
  const rid=uuid(data.requestId),scope='SERVICE:'+service,hash=payloadHash([id,action]);
  return transact(db,async tx=>{
    const h=await one(tx,'SELECT * FROM wallet_holds WHERE id=? AND service=? FOR UPDATE',[id,service]);if(!h)missing();
    const prior=await existing(tx,scope,rid,action,hash);
    if(prior)return holdView(h);
    if(h.status!=='HELD')fail(409,'hold_closed','Reserva já finalizada.');
    const state=action==='SETTLE'?'SETTLED':'RELEASED';
    await post(tx,{scope,requestId:rid,kind:action,hash,referenceId:h.reference_id,reason:action==='SETTLE'?'test_settlement':'test_release',entries:closeEntries(h,action)});
    await rows(tx,'UPDATE wallet_holds SET status=?,closed_at=UTC_TIMESTAMP() WHERE id=?',[state,id]);
    return holdView(await one(tx,'SELECT * FROM wallet_holds WHERE id=?',[id]));
  });
}
const handleGift=giftHandler({db,bps,identify,accounts});
server(async(req,res,url)=>{
  const method=req.method,path=url.pathname;
  if(method==='GET'&&path==='/health'){await one(db,'SELECT 1 AS ok');return json(res,200,{service:'wallet',status:'ok',mode:'TEST'});}
  if(path.startsWith('/internal/wallet/')){
    const service=internalScope(req);
    if(await handleGift(req,res,path,service))return;
    if(method==='POST'&&path==='/internal/wallet/holds')return json(res,200,{hold:await reserve(req,service,await body(req))});
    const match=/^\/internal\/wallet\/holds\/([^/]+)(?:\/(settle|release))?$/.exec(path);
    if(!match)missing();
    const id=uuid(match[1]);
    if(method==='GET'&&!match[2]){
      const h=await one(db,'SELECT * FROM wallet_holds WHERE id=? AND service=?',[id,service]);if(!h)missing();
      return json(res,200,{hold:holdView(h)});
    }
    if(method==='POST'&&match[2])return json(res,200,{hold:await close(service,id,await body(req),match[2].toUpperCase())});
    missing();
  }
  if(!path.startsWith('/v1/wallet/'))missing();
  const actor=await identify(req);
  if(method==='GET'&&path==='/v1/wallet/admin/gifts/summary')return json(res,200,await giftSummary(db,actor));
  if(method==='GET'&&['/v1/wallet/gifts/received','/v1/wallet/admin/gifts'].includes(path))return json(res,200,await giftReport(db,actor,path.endsWith('/admin/gifts'),url.searchParams));
  if(method==='GET'&&path==='/v1/wallet/me'){adultOnly(actor);return json(res,200,await balances(actor));}
  if(method==='GET'&&path==='/v1/wallet/history'){
    adultOnly(actor);const offset=page(url),user=accountKey('USER',actor.id),earnings=accountKey('CREATOR',actor.id);
    const r=await rows(db,'SELECT o.*,e.account_key,e.delta FROM wallet_entries e JOIN wallet_operations o ON o.id=e.operation_id WHERE e.account_key IN (?,?) ORDER BY o.created_at DESC,o.id DESC,e.account_key LIMIT 31 OFFSET '+offset,[user,earnings]);
    return json(res,200,{mode:'TEST',items:r.slice(0,30).map(o=>({...operationView(o),wallet:o.account_key===user?'AVAILABLE':'CREATOR',delta:Number(o.delta)})),nextOffset:r.length>30?offset+30:null});
  }
  if(method==='POST'&&['/v1/wallet/admin/issue','/v1/wallet/admin/burn'].includes(path)){
    adminOnly(actor);return json(res,200,{operation:await adjust(actor,await body(req),path.endsWith('/burn'))});
  }
  if(method==='GET'&&path==='/v1/wallet/admin/operations'){
    adminOnly(actor);const offset=page(url);
    const r=await rows(db,'SELECT * FROM wallet_operations ORDER BY created_at DESC,id DESC LIMIT 31 OFFSET '+offset);
    return json(res,200,{mode:'TEST',items:r.slice(0,30).map(o=>({...operationView(o),scope:o.scope,reason:o.reason,requestId:o.request_id})),nextOffset:r.length>30?offset+30:null});
  }
  const opMatch=/^\/v1\/wallet\/admin\/operations\/([^/]+)$/.exec(path);
  if(method==='GET'&&opMatch){
    adminOnly(actor);const id=uuid(opMatch[1]);
    const o=await one(db,'SELECT * FROM wallet_operations WHERE id=?',[id]);if(!o)missing();
    const entries=await rows(db,'SELECT account_key,delta FROM wallet_entries WHERE operation_id=? ORDER BY account_key',[id]);
    return json(res,200,{operation:{...operationView(o),scope:o.scope,reason:o.reason,requestId:o.request_id},entries:entries.map(e=>({accountKey:e.account_key,delta:Number(e.delta)}))});
  }
  if(method==='GET'&&path==='/v1/wallet/admin/holds'){
    adminOnly(actor);const offset=page(url);
    const r=await rows(db,'SELECT * FROM wallet_holds ORDER BY created_at DESC,id DESC LIMIT 31 OFFSET '+offset);
    return json(res,200,{mode:'TEST',items:r.slice(0,30).map(h=>({...holdView(h),payerId:h.payer_id,creatorId:h.creator_id})),nextOffset:r.length>30?offset+30:null});
  }
  missing();
},port);
