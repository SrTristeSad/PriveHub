import {fail,uuid} from './http.mjs';
export function giftDeadline(value){
 if(typeof value!=='string'||!/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(value))fail(400,'invalid_deadline','Prazo inválido.');
 const n=Date.parse(value.replace(' ','T')+'Z');
 if(!Number.isFinite(n)||new Date(n).toISOString().slice(0,19).replace('T',' ')!==value)fail(400,'invalid_deadline','Prazo inválido.');
 return value;
}
export function giftIntent(data){
 const referenceId=uuid(data.referenceId),payerId=uuid(data.payerId),creatorId=uuid(data.creatorId),expiresAt=giftDeadline(data.expiresAt),amount=data.amount;
 if(payerId===creatorId||!Number.isInteger(amount)||amount<1||amount>1000000)fail(400,'invalid_gift','Presente inválido.');
 return {referenceId,payerId,creatorId,amount,expiresAt};
}
export function sameGift(a,b){return a.referenceId===b.referenceId&&a.payerId===b.payerId&&a.creatorId===b.creatorId&&a.amount===b.amount&&a.expiresAt===b.expiresAt;}
export function giftDecision(status,expired,charge){if(status!=='PENDING')return status;if(expired)return 'EXPIRED';return charge?'CHARGE':'PENDING';}
