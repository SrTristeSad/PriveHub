import test from 'node:test';
import assert from 'node:assert/strict';
import {amount,split,accountKey,canAdjust,canHold,postings,nextBalance,issueEntries,holdEntries,closeEntries} from '../services/wallet/policy.mjs';
const payerId='11111111-1111-1111-1111-111111111111',creatorId='22222222-2222-2222-2222-222222222222',holdId='33333333-3333-3333-3333-333333333333';
const payer={id:payerId,role:'USER',status:'ACTIVE',ageStatus:'VERIFIED',creatorStatus:'NONE'};
const beneficiary={...payer,id:creatorId,creatorStatus:'VERIFIED'};
const moderator={...payer,id:holdId,role:'ADMIN'};
const hold={id:holdId,payer_id:payerId,creator_id:creatorId,amount:100,fee_bps:1000,fee_amount:10};
test('integer credit and commission rules',()=>{
 assert.equal(amount(1),1);assert.deepEqual(split(100,1000),{fee:10,net:90});assert.deepEqual(split(11,1000),{fee:1,net:10});
 assert.deepEqual(split(5,0),{fee:0,net:5});assert.deepEqual(split(5,10000),{fee:5,net:0});
 for(const n of [0,-1,1.5,'100',10000001,NaN])assert.throws(()=>amount(n));
 assert.throws(()=>split(100,10001));assert.throws(()=>accountKey('USER','bad'));
});
test('adult payer and approved beneficiary; no self adjustment or self payment',()=>{
 assert.equal(canAdjust(moderator,payer),true);assert.equal(canAdjust(moderator,moderator),false);assert.equal(canAdjust(payer,beneficiary),false);
 assert.equal(canAdjust(moderator,{...payer,ageStatus:'PENDING'}),false);
 assert.equal(canHold(payer,beneficiary),true);assert.equal(canHold(beneficiary,beneficiary),false);assert.equal(canHold(payer,{...beneficiary,creatorStatus:'PENDING'}),false);
 assert.equal(canHold({...payer,status:'SUSPENDED'},beneficiary),false);
});
test('all postings balance and insufficient funds denied',()=>{
 const user=accountKey('USER',payerId);assert.throws(()=>postings([[user,1],['ISSUER',-2]]));
 assert.throws(()=>nextBalance(user,10,-11));assert.throws(()=>nextBalance(user,1000000000000,1));
 assert.equal(nextBalance('ISSUER',0,-100),-100);
 for(const entries of [issueEntries(payerId,100),issueEntries(payerId,50,true),holdEntries(payerId,holdId,100),closeEntries(hold,'SETTLE'),closeEntries(hold,'RELEASE')])assert.equal(entries.reduce((sum,[,d])=>sum+d,0),0);
 assert.throws(()=>closeEntries({...hold,fee_amount:11},'SETTLE'));
});
test('issue, reserve, settle and release simulate correct balances',()=>{
 const u=accountKey('USER',payerId),h=accountKey('HOLD',holdId),c=accountKey('CREATOR',creatorId);
 function apply(map,entries){for(const [key,delta] of entries)map[key]=nextBalance(key,map[key]??0,delta);}
 const balances={};apply(balances,issueEntries(payerId,1000));apply(balances,holdEntries(payerId,holdId,100));
 assert.equal(balances[u],900);assert.equal(balances[h],100);
 const refund={...balances};apply(refund,closeEntries(hold,'RELEASE'));assert.equal(refund[u],1000);assert.equal(refund[h],0);
 apply(balances,closeEntries(hold,'SETTLE'));assert.equal(balances[u],900);assert.equal(balances[h],0);assert.equal(balances[c],90);assert.equal(balances.PLATFORM,10);
 assert.equal(Object.values(balances).reduce((a,b)=>a+b,0),0);
 assert.throws(()=>apply(balances,closeEntries(hold,'SETTLE')));
});
