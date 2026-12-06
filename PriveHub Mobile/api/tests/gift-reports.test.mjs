import test from 'node:test';
import assert from 'node:assert/strict';
import {giftReport,reportQuery} from '../services/wallet/gift-reports.mjs';
import {allowedRoute} from '../admin/policy.mjs';
const actor={id:'creator-a',status:'ACTIVE',ageStatus:'VERIFIED',role:'USER'};
const admin={...actor,role:'ADMIN'};
const row={reference_id:'ref',payer_id:'payer',creator_id:actor.id,status:'SETTLED',amount:30,fee:3,creator_net:27,created_at:'2026-12-06',closed_at:'2026-12-06',expires_at:'2026-12-06',reason:null};
test('creator receipt query uses authenticated ID and only settled gifts',async()=>{
 const db={execute:async(sql,args)=>{assert.match(sql,/WHERE creator_id=\? AND status='SETTLED'/);assert.deepEqual(args,[actor.id]);return [[row]];}};
 const d=await giftReport(db,actor,false,new URLSearchParams('creatorId=other'));
 assert.equal(d.items[0].creatorNet,27);assert.equal('payerId' in d.items[0],false);assert.equal('creatorId' in d.items[0],false);
});
test('admin scope and strict filter validation',()=>{
 assert.throws(()=>reportQuery(actor,true,new URLSearchParams()));
 assert.throws(()=>reportQuery({...actor,status:'SUSPENDED'},false,new URLSearchParams()));
 assert.throws(()=>reportQuery(actor,false,new URLSearchParams('status=PENDING')));
 assert.throws(()=>reportQuery(admin,true,new URLSearchParams('offset=1&offset=2')));
 assert.throws(()=>reportQuery(admin,true,new URLSearchParams('status=INVALID')));
 assert.deepEqual(reportQuery(admin,true,new URLSearchParams('status=PENDING&offset=30')),{offset:30,where:' WHERE status=?',args:['PENDING']});
 assert.equal(allowedRoute('GET','/wallet/admin/gifts'),true);
 assert.equal(allowedRoute('POST','/wallet/admin/gifts'),false);
});
test('admin pagination and pending amounts are not reported as settled',async()=>{
 const db={execute:async(sql,args)=>{assert.match(sql,/LIMIT 31 OFFSET 30$/);assert.deepEqual(args,['PENDING']);return [Array.from({length:31},()=>({...row,status:'PENDING',fee:null,creator_net:null}))];}};
 const d=await giftReport(db,admin,true,new URLSearchParams('status=PENDING&offset=30'));
 assert.equal(d.items.length,30);assert.equal(d.nextOffset,60);assert.equal(d.items[0].creatorNet,null);assert.equal(d.items[0].payerId,'payer');
});
