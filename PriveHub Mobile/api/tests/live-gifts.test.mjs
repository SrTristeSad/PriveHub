import test from 'node:test';
import assert from 'node:assert/strict';
import {giftDeadline,giftIntent,sameGift,giftDecision} from '../shared/gift-contract.mjs';
import {giftItem,catalog} from '../services/realtime/engagement-policy.mjs';
import {holdEntries,closeEntries,split,nextBalance} from '../services/wallet/policy.mjs';
const payer='11111111-1111-4111-8111-111111111111',creator='22222222-2222-4222-8222-222222222222',reference='33333333-3333-4333-8333-333333333333',hold='44444444-4444-4444-8444-444444444444';
const intent={referenceId:reference,payerId:payer,creatorId:creator,amount:30,expiresAt:'2026-12-07 12:00:45'};
test('immutable intent and valid UTC deadline',()=>{
 assert.deepEqual(giftIntent(intent),intent);assert.equal(sameGift(intent,{...intent}),true);
 for(const [key,value] of [['amount',31],['payerId',creator],['creatorId',payer],['expiresAt','2026-12-07 12:00:46'],['referenceId',hold]])assert.equal(sameGift(intent,{...intent,[key]:value}),false);
 assert.throws(()=>giftIntent({...intent,creatorId:payer}));assert.throws(()=>giftIntent({...intent,amount:0}));assert.throws(()=>giftIntent({...intent,amount:1.5}));
 for(const x of ['2026-02-30 00:00:00','2026-12-07T12:00:45Z','2026-12-07 24:00:00',null])assert.throws(()=>giftDeadline(x));
});
test('expiry and committed status are terminal, status lookup never charges',()=>{
 assert.equal(giftDecision('PENDING',false,false),'PENDING');
 assert.equal(giftDecision('PENDING',false,true),'CHARGE');
 assert.equal(giftDecision('PENDING',true,true),'EXPIRED');
 assert.equal(giftDecision('PENDING',true,false),'EXPIRED');
 for(const status of ['SETTLED','DECLINED','EXPIRED'])for(const expired of [false,true])for(const charge of [false,true])assert.equal(giftDecision(status,expired,charge),status);
});
test('server catalog and integer double-entry settlement',()=>{
 assert.equal(catalog().purchaseEnabled,true);assert.equal(giftItem('heart').credits,30);assert.throws(()=>giftItem('missing'));
 const {fee,net}=split(30,1000);assert.equal(fee,3);assert.equal(net,27);
 const entries=[...holdEntries(payer,hold,30),...closeEntries({id:hold,payer_id:payer,creator_id:creator,amount:30,fee_bps:1000,fee_amount:fee},'SETTLE')];
 const balance=new Map();for(const [key,n] of entries)balance.set(key,(balance.get(key)??0)+n);
 assert.equal(balance.get('USER:'+payer),-30);assert.equal(balance.get('HOLD:'+hold),0);assert.equal(balance.get('CREATOR:'+creator),27);assert.equal(balance.get('PLATFORM'),3);
 assert.equal([...balance.values()].reduce((a,b)=>a+b,0),0);
 assert.throws(()=>nextBalance('USER:'+payer,29,-30));
 assert.equal(split(5,1000).fee,0);
});
