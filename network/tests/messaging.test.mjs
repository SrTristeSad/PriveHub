import test from 'node:test';
import assert from 'node:assert/strict';
import {participant,accessible,canCreate,canSend,canReport,other,pair,cursor,messageText,conversationView,messageView} from '../services/messaging/policy.mjs';
const member={id:'m',status:'ACTIVE',role:'USER',ageStatus:'VERIFIED'},owner={...member,id:'o',creatorStatus:'VERIFIED'},stranger={...member,id:'x'};
const ch={id:'c',ownerId:'o',status:'ACTIVE',creatorVerified:true},c={id:'conversation',channel_id:'c',owner_id:'o',member_id:'m',last_seq_text:'9007199254740993',member_read_text:'2',owner_read_text:'3'};
test('channel opt-in, ownership and conversation isolation',()=>{
 assert.equal(canCreate(member,ch,true,false),true);assert.equal(canCreate(member,ch,false,false),false);assert.equal(canCreate(member,ch,true,true),false);assert.equal(canCreate(owner,ch,true,false),false);
 assert.equal(canCreate({...member,ageStatus:'PENDING'},ch,true,false),false);
 assert.equal(participant(stranger,c),false);assert.equal(accessible(member,c,ch),true);assert.equal(accessible(member,c,{...ch,id:'else'}),false);assert.equal(accessible(member,c,{...ch,status:'SUSPENDED'}),false);
 assert.equal(canSend(member,c,ch,owner,false),true);assert.equal(canSend(owner,c,ch,member,false),true);assert.equal(canSend(member,c,ch,owner,true),false);assert.equal(canSend(member,c,ch,stranger,false),false);assert.equal(canSend(owner,c,ch,{...member,status:'SUSPENDED'},false),false);
});
test('reporting is limited to received messages and conversation',()=>{
 const m={conversation_id:c.id,sender_id:'o'};
 assert.equal(canReport(member,c,m),true);assert.equal(canReport(owner,c,m),false);assert.equal(canReport(stranger,c,m),false);assert.equal(canReport(member,c,{...m,conversation_id:'other'}),false);
});
test('canonical lock, exact cursors and bounded text',()=>{
 assert.deepEqual(pair('z','a'),['a','z']);assert.throws(()=>pair('a','a'));assert.equal(cursor('9007199254740993'),'9007199254740993');
 for(const v of [1,'-1','00','1e3','18446744073709551616'])assert.throws(()=>cursor(v));
 assert.equal(messageText(' hello\nworld '),'hello\nworld');assert.throws(()=>messageText('  '));assert.throws(()=>messageText('x'.repeat(2001)));assert.throws(()=>messageText('x\u0000'));
});
test('responses do not expose other participant read marker or request id',()=>{
 const v=conversationView(c,member,true);assert.equal(v.peerId,'o');assert.equal(v.readSeq,'2');assert.equal(v.lastSeq,'9007199254740993');assert.equal(v.owner_read_text,undefined);
 const m=messageView({id:'id',seq_text:'123',conversation_id:c.id,sender_id:'o',body_text:'hello',request_id:'private'});
 assert.equal(m.body,'hello');assert.equal(m.request_id,undefined);
});
