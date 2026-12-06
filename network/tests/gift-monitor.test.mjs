import test from 'node:test';
import assert from 'node:assert/strict';
import {giftSummary} from '../services/wallet/gift-summary.mjs';
import {giftMonitor,reconciliationWorker} from '../services/realtime/gift-monitor.mjs';
import {allowedRoute} from '../admin/policy.mjs';
const admin={role:'ADMIN',status:'ACTIVE'};
test('summary keeps exact decimal strings and only settled sums',async()=>{
 const row={gross:'9007199254740993',commission:'1',creatorNet:'9007199254740992',settled:'2',pending:'1',declined:'0',expired:'0'};
 const db={execute:async sql=>{assert.match(sql,/SUM\(CASE WHEN status='SETTLED' THEN amount END\)/);return [[row]];}};
 assert.equal((await giftSummary(db,admin)).gross,row.gross);
 await assert.rejects(giftSummary(db,{role:'USER',status:'ACTIVE'}));
});
test('realtime deadline is not an expiry decision and admin routes are read-only',async()=>{
 const db={execute:async sql=>{assert.match(sql,/expires_at<=UTC_TIMESTAMP\(\)/);assert.match(sql,/WHERE status='PENDING'/);return [[{pending:'3',pastDeadline:'1'}]];}};
 assert.equal((await giftMonitor(db,admin)).pastDeadline,'1');
 await assert.rejects(giftMonitor(db,{role:'ADMIN',status:'SUSPENDED'}));
 for(const path of ['/wallet/admin/gifts/summary','/realtime/admin/gifts/monitor']){
  assert.equal(allowedRoute('GET',path),true);assert.equal(allowedRoute('POST',path),false);
 }
});
test('lookup failure is retried next pass without concurrent workers',async()=>{
 let pending=true,attempts=0,checks=0,release;
 const wait=new Promise(r=>{release=r;});
 const run=reconciliationWorker({load:async()=>pending?[{id:'x'}]:[],lookup:async()=>{attempts++;if(attempts===1){await wait;throw Error('Wallet offline');}pending=false;},markChecked:async()=>{checks++;}});
 const first=run();assert.equal(await run(),false);release();await first;
 assert.equal(pending,true);assert.equal(checks,1);
 await run();assert.equal(pending,false);assert.equal(attempts,2);assert.equal(checks,2);
 await run();assert.equal(attempts,2);
});
