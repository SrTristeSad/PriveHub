import test from 'node:test';
import assert from 'node:assert/strict';
import {chatAccess,chatHost,canWrite,chatText,messageView,label} from '../services/realtime/chat-policy.mjs';
const host={id:'host',role:'USER',status:'ACTIVE',ageStatus:'VERIFIED',creatorStatus:'VERIFIED'},viewer={...host,id:'viewer',creatorStatus:'NONE'};
const channel={id:'c',ownerId:'host',status:'ACTIVE',creatorVerified:true};
const room={id:'room',channel_id:'c',host_id:'host',kind:'LIVE',status:'ACTIVE',expires_at:'2026-12-07 00:00:00',minimum_level:0};
const now='2026-12-06 00:00:00';
test('only admitted adults in an authorized active live',()=>{
 assert.equal(chatAccess(viewer,channel,room,now,null,true),true);
 assert.equal(chatAccess(viewer,channel,room,now,null,false),false);
 assert.equal(chatAccess(viewer,channel,{...room,kind:'VIDEO'},now,null,true),false);
 assert.equal(chatAccess(viewer,channel,{...room,status:'ENDED'},now,null,true),false);
 assert.equal(chatAccess(viewer,channel,room,room.expires_at,null,true),false);
 assert.equal(chatAccess({...viewer,ageStatus:'PENDING'},channel,room,now,null,true),false);
 assert.equal(chatAccess(viewer,channel,{...room,minimum_level:2},now,null,true),false);
 assert.equal(chatAccess(viewer,channel,{...room,minimum_level:2},now,{active:true,accountId:'viewer',channelId:'c',level:2},true),true);
 assert.equal(chatAccess(viewer,{...channel,status:'SUSPENDED'},room,now,null,true),false);
 assert.equal(chatHost(host,channel,room),true);assert.equal(chatHost(viewer,channel,room),false);
});
test('host can comment while audience paused; mute is enforced',()=>{
 assert.equal(canWrite(true,false,true,false),true);
 assert.equal(canWrite(true,false,false,false),false);
 assert.equal(canWrite(true,false,true,true),false);
 assert.equal(canWrite(true,true,false,false),true);
 assert.equal(canWrite(false,true,true,false),false);
});
test('plain text, privacy and tombstones',()=>{
 assert.equal(chatText(' hello '),'hello');assert.throws(()=>chatText(''));assert.throws(()=>chatText('x'.repeat(501)));assert.throws(()=>chatText('x\nx'));
 const m={id:'m',seq_text:'9007199254740993',sender_id:'viewer',body_text:'hello',request_id:'secret'};
 const v=messageView(m,room,viewer);assert.equal(v.body,'hello');assert.equal(v.own,true);assert.equal(v.sender_id,undefined);assert.equal(v.request_id,undefined);assert.equal(v.seq,'9007199254740993');
 assert.equal(messageView({...m,removed_at:'now'},room,host).body,null);assert.equal(label(room,'host'),'Criador');
});
