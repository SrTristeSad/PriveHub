import {randomUUID} from 'node:crypto';
import {body,json,fail} from '../../shared/http.mjs';
import {one,rows} from '../../shared/db.mjs';
import {giftIntent,sameGift,giftDecision} from '../../shared/gift-contract.mjs';
import {canHold,split,holdEntries,closeEntries} from './policy.mjs';
import {payloadHash,post,transact} from './ledger.mjs';
const view=r=>({referenceId:r.reference_id,payerId:r.payer_id,creatorId:r.creator_id,amount:Number(r.amount),expiresAt:r.expires_at,status:r.status,holdId:r.hold_id,fee:r.fee===null?null:Number(r.fee),creatorNet:r.creator_net===null?null:Number(r.creator_net),reason:r.reason,mode:'TEST'});
export function giftHandler({db,bps,identify,accounts}){
 return async(req,res,path,service)=>{
  if(!['/internal/wallet/gifts/charge','/internal/wallet/gifts/status'].includes(path)||req.method!=='POST')return false;
  if(service!=='REALTIME')fail(403,'forbidden','Escopo inválido.');
  const d=giftIntent(await body(req)),charge=path.endsWith('/charge');
  if(charge){
   const payer=await identify(req),beneficiary=(await accounts([d.creatorId])).find(a=>a.id===d.creatorId);
   if(payer?.id!==d.payerId||!canHold(payer,beneficiary))fail(403,'gift_forbidden','Participantes indisponíveis.');
  }
  const result=await transact(db,async tx=>{
   // Reference row serializes charge and expiry even when responses are lost.
   await rows(tx,"INSERT INTO wallet_live_gifts(reference_id,payer_id,creator_id,amount,expires_at,status) VALUES (?,?,?,?,?,'PENDING') ON DUPLICATE KEY UPDATE reference_id=reference_id",[d.referenceId,d.payerId,d.creatorId,d.amount,d.expiresAt]);
   const read=()=>one(tx,'SELECT * FROM wallet_live_gifts WHERE reference_id=? FOR UPDATE',[d.referenceId]);
   const existing=await read();
   if(!sameGift(view(existing),d))fail(409,'reference_reused','Referência já usada.');
   const time=await one(tx,"SELECT DATE_FORMAT(UTC_TIMESTAMP(),'%Y-%m-%d %H:%i:%s') AS now,DATE_FORMAT(UTC_TIMESTAMP()+INTERVAL 60 SECOND,'%Y-%m-%d %H:%i:%s') AS maximum");
   if(d.expiresAt>time.maximum)fail(400,'invalid_deadline','Prazo excede janela de teste.');
   const decision=giftDecision(existing.status,d.expiresAt<=time.now,charge);
   if(decision==='EXPIRED'&&existing.status==='PENDING'){
    await rows(tx,"UPDATE wallet_live_gifts SET status='EXPIRED',reason='deadline',closed_at=UTC_TIMESTAMP() WHERE reference_id=?",[d.referenceId]);return view(await read());
   }
   if(decision!=='CHARGE')return view(existing);
   const id=randomUUID(),fee=split(d.amount,bps).fee,scope='SERVICE:REALTIME';
   await tx.query('SAVEPOINT gift_payment');
   try{
    await rows(tx,"INSERT INTO wallet_holds(id,service,reference_id,payer_id,creator_id,amount,fee_bps,fee_amount) VALUES (?,'REALTIME',?,?,?,?,?,?)",[id,d.referenceId,d.payerId,d.creatorId,d.amount,bps,fee]);
    await post(tx,{scope,requestId:randomUUID(),kind:'HOLD',hash:payloadHash([d.referenceId,d.payerId,d.creatorId,d.amount]),referenceId:d.referenceId,reason:'live_gift_reservation',entries:holdEntries(d.payerId,id,d.amount)});
    await post(tx,{scope,requestId:randomUUID(),kind:'SETTLE',hash:payloadHash([id,'SETTLE']),referenceId:d.referenceId,reason:'live_gift_settlement',entries:closeEntries({id,payer_id:d.payerId,creator_id:d.creatorId,amount:d.amount,fee_bps:bps,fee_amount:fee},'SETTLE')});
    await rows(tx,"UPDATE wallet_holds SET status='SETTLED',closed_at=UTC_TIMESTAMP() WHERE id=?",[id]);
    await rows(tx,"UPDATE wallet_live_gifts SET status='SETTLED',hold_id=?,fee=?,creator_net=?,closed_at=UTC_TIMESTAMP() WHERE reference_id=?",[id,fee,d.amount-fee,d.referenceId]);
   }catch(e){
    if(!['insufficient_credits','balance_limit'].includes(e.code))throw e;
    await tx.query('ROLLBACK TO SAVEPOINT gift_payment');
    await rows(tx,"UPDATE wallet_live_gifts SET status='DECLINED',reason=?,closed_at=UTC_TIMESTAMP() WHERE reference_id=?",[e.code,d.referenceId]);
   }
   return view(await read());
  });
  json(res,200,{gift:result});return true;
 };
}
