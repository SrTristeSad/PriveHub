import {adult,admin,creator} from '../../shared/policy.mjs';
import {fail} from '../../shared/http.mjs';
export const MAX_BALANCE=1000000000000;
export const MAX_AMOUNT=10000000;
export function amount(v){if(!Number.isInteger(v)||v<1||v>MAX_AMOUNT)fail(400,'invalid_amount','Use créditos inteiros positivos de 1 a 10000000.');return v;}
export function feeBps(v){if(!Number.isInteger(v)||v<0||v>10000)fail(400,'invalid_fee','Comissão inválida.');return v;}
export function split(total,bps){amount(total);feeBps(bps);const fee=Math.floor(total*bps/10000);return {fee,net:total-fee};}
export function accountKey(kind,id){
  if(kind==='PLATFORM'||kind==='ISSUER')return kind;
  if(!['USER','CREATOR','HOLD'].includes(kind)||typeof id!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id))throw Error('Conta contábil inválida.');
  return kind+':'+id;
}
export function accountKind(key){return key.split(':')[0];}
export function canAdjust(actor,target){return admin(actor)&&adult(target)&&actor.id!==target.id;}
export function canHold(payer,beneficiary){return adult(payer)&&creator(beneficiary)&&payer.id!==beneficiary.id;}
export function postings(entries){
  const sums=new Map();
  for(const [key,delta] of entries){
    if(!Number.isSafeInteger(delta)||Math.abs(delta)>MAX_AMOUNT)throw Error('Lançamento inválido.');
    if(!['USER','CREATOR','HOLD','ISSUER','PLATFORM'].includes(accountKind(key)))throw Error('Conta inválida.');
    sums.set(key,(sums.get(key)??0)+delta);
  }
  const result=[...sums].filter(([,d])=>d!==0).sort(([a],[b])=>a<b?-1:a>b?1:0);
  if(result.length<2||result.reduce((s,[,d])=>s+d,0)!==0)throw Error('Lançamento não balanceado.');
  return result;
}
export function nextBalance(key,current,delta){
  const before=Number(current),after=before+delta;
  if(!Number.isSafeInteger(before)||!Number.isSafeInteger(after)||Math.abs(after)>MAX_BALANCE)fail(409,'balance_limit','Limite contábil excedido.');
  if(accountKind(key)!=='ISSUER'&&after<0)fail(409,'insufficient_credits','Saldo de créditos insuficiente.');
  return after;
}
export function issueEntries(target,total,burn=false){amount(total);return postings([['ISSUER',burn?total:-total],[accountKey('USER',target),burn?-total:total]]);}
export function holdEntries(payer,id,total){amount(total);return postings([[accountKey('USER',payer),-total],[accountKey('HOLD',id),total]]);}
export function closeEntries(h,action){
  const total=amount(Number(h.amount));
  if(action==='RELEASE')return postings([[accountKey('HOLD',h.id),-total],[accountKey('USER',h.payer_id),total]]);
  if(action!=='SETTLE')throw Error('Ação inválida.');
  const fee=Number(h.fee_amount);
  if(fee!==split(total,Number(h.fee_bps)).fee)throw Error('Comissão inconsistente.');
  return postings([[accountKey('HOLD',h.id),-total],[accountKey('CREATOR',h.creator_id),total-fee],['PLATFORM',fee]]);
}
