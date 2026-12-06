import test from 'node:test';
import assert from 'node:assert/strict';
import {activeChannel,owner,levelAllowed,canInvite,current,invited,canJoin,canEnd,grant} from '../services/realtime/policy.mjs';
const a={id:'host',status:'ACTIVE',role:'USER',ageStatus:'VERIFIED',creatorStatus:'VERIFIED'};
const g={...a,id:'guest',creatorStatus:'NONE'},other={...g,id:'other'},mod={...g,id:'admin',role:'ADMIN'};
const c={id:'channel',ownerId:'host',status:'ACTIVE',creatorVerified:true,activeLevels:[1,2]};
const p={available:1,allow_audio:1,allow_video:0,minimum_level:2};
const now='2026-12-06 12:00:00',expiry='2026-12-06 13:00:00';
const right={active:true,accountId:'guest',channelId:'channel',level:2};
const room={kind:'LIVE',channel_id:'channel',host_id:'host',guest_id:null,status:'ACTIVE',expires_at:expiry,minimum_level:2,livekit_name:'ph-id'};
test('live and subscription permissions are scoped',()=>{
 assert.equal(owner(a,c),true);assert.equal(owner(other,c),false);
 assert.equal(canJoin(a,c,room,now,null),true);assert.equal(canJoin(g,c,room,now,right),true);
 assert.equal(canJoin(g,c,room,now,null),false);assert.equal(canJoin(other,c,room,now,right),false);
 assert.equal(canJoin(g,{...c,status:'SUSPENDED'},room,now,right),false);
 assert.equal(canJoin({...g,ageStatus:'PENDING'},c,room,now,right),false);
 assert.equal(canJoin(g,c,room,expiry,right),false);
 assert.equal(canJoin(g,c,{...room,minimum_level:0},now,null),true);
});
test('calls require availability, accepted room and correct participants',()=>{
 assert.equal(canInvite(g,c,p,'AUDIO',right,false),true);assert.equal(canInvite(g,c,p,'VIDEO',right,false),false);
 assert.equal(canInvite(g,c,p,'AUDIO',right,true),false);assert.equal(canInvite(a,c,p,'AUDIO',right,false),false);
 assert.equal(canInvite(g,c,{...p,available:0},'AUDIO',right,false),false);assert.equal(canInvite(g,c,p,'AUDIO',null,false),false);
 const call={...room,kind:'AUDIO',guest_id:'guest'};
 assert.equal(canJoin(g,c,call,now,right),true);assert.equal(canJoin(g,c,{...call,status:'INVITED'},now,right),false);
 assert.equal(canJoin(other,c,call,now,{...right,accountId:'other'}),false);
 assert.equal(canJoin(g,c,call,now,right,true),false);
 assert.equal(invited({...call,status:'INVITED'},now),true);assert.equal(invited({...call,status:'INVITED'},expiry),false);
});
test('ending is limited to host, private guest or administrator',()=>{
 assert.equal(canEnd(a,room),true);assert.equal(canEnd(mod,room),true);assert.equal(canEnd(g,room),false);
 assert.equal(canEnd(g,{...room,kind:'VIDEO',guest_id:'guest'}),true);assert.equal(canEnd(other,{...room,kind:'VIDEO',guest_id:'guest'}),false);
});
test('LiveKit grants are least privilege',()=>{
 const sources={CAMERA:1,MICROPHONE:2};
 const audience=grant(room,'guest',sources),host=grant(room,'host',sources),audio=grant({...room,kind:'AUDIO'},'guest',sources);
 assert.equal(audience.canPublish,false);assert.equal(audience.canSubscribe,true);assert.equal(audience.room,'ph-id');
 for(const g of [audience,host,audio]){assert.equal(g.roomCreate,false);assert.equal(g.roomAdmin,false);assert.equal(g.roomRecord,false);assert.equal(g.canPublishData,false);}
 assert.deepEqual(host.canPublishSources,[1,2]);assert.deepEqual(audio.canPublishSources,[2]);
});
