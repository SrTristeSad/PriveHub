import test from 'node:test';
import assert from 'node:assert/strict';
import {definition,validAudience,preferences,allowed,visibleNotice,noticeView} from '../services/notifications/policy.mjs';
const member={id:'member',role:'USER',status:'ACTIVE',ageStatus:'VERIFIED'};
const n={id:'notice',account_id:'member',event_type:'CALL_INVITED',channel_id:'channel',resource_id:'room',created_at:'2026-12-06 12:00:00',expires_at:'2026-12-06 12:01:00',read_at:null,secret:'never expose'};
test('event types and audience are fixed per service',()=>{
 assert.equal(validAudience('CONTENT','POST_PUBLISHED',null),true);
 assert.equal(validAudience('CONTENT','POST_PUBLISHED','member'),false);
 assert.equal(validAudience('REALTIME','POST_PUBLISHED',null),false);
 assert.equal(validAudience('REALTIME','CALL_INVITED','member'),true);
 assert.equal(validAudience('REALTIME','CALL_INVITED',null),false);
 assert.equal(validAudience('SUBSCRIPTION','SUBSCRIPTION_STARTED','member'),true);
 assert.equal(validAudience('SUBSCRIPTION','SUBSCRIPTION_STARTED',null),false);
 assert.equal(definition('constructor'),null);assert.equal(definition('EXCLUSIVE_POST'),null);
});
test('preferences and verified adulthood',()=>{
 assert.deepEqual(preferences(null),{posts:true,lives:true,calls:true});
 assert.deepEqual(preferences({posts:0,lives:1,calls:0}),{posts:false,lives:true,calls:false});
 assert.equal(allowed(member,'POST_PUBLISHED',{posts:0}),false);
 assert.equal(allowed(member,'LIVE_STARTED',{lives:0}),false);
 assert.equal(allowed(member,'CALL_INVITED',{calls:0}),false);
 assert.equal(allowed(member,'SUBSCRIPTION_REVOKED',{calls:0,posts:0,lives:0}),true);
 assert.equal(allowed({...member,ageStatus:'PENDING'},'CALL_INVITED',null),false);
 assert.equal(allowed({...member,status:'SUSPENDED'},'CALL_INVITED',null),false);
});
test('inbox owner, validity and privacy',()=>{
 assert.equal(visibleNotice(member,n,'2026-12-06 12:00:59',null),true);
 assert.equal(visibleNotice(member,n,n.expires_at,null),false);
 assert.equal(visibleNotice({...member,id:'other'},n,n.created_at,null),false);
 assert.equal(visibleNotice(member,n,n.created_at,{calls:0}),false);
 const view=noticeView(n);
 assert.equal(view.secret,undefined);assert.equal(view.account_id,undefined);
 assert.equal(view.resourceId,'room');assert.equal(view.label,'Você recebeu um convite de chamada');
});
