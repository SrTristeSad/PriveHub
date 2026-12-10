import test from 'node:test';
import assert from 'node:assert/strict';
import {allowFollow,overlay,opacity,compareSeq,sqlTime} from '../src/live-model.ts';
const m=(seq,createdAt='2026-01-01 00:00:00')=>({id:seq,seq,sender:'Participante',own:false,host:false,body:'Olá',removed:false,createdAt});
const start='2026-01-01 00:00:00';
test('follow only in open live for viewer',()=>{
 assert.equal(allowFollow('WATCH',0),true);assert.equal(allowFollow('WATCH',1),false);
 assert.equal(allowFollow('HOST',0),false);assert.equal(allowFollow('CALL',0),false);
 assert.equal(allowFollow('WATCH',undefined),false);assert.equal(allowFollow('WATCH','0'),false);
});
test('comments fade, expire and do not reappear on polling',()=>{
 const result=overlay([], [m('1')],null,start,100);
 assert.equal(result.items.length,1);assert.equal(result.items[0].until,8100);
 assert.equal(opacity(8100,100),1);assert.equal(opacity(8100,7100),.5);assert.equal(opacity(8100,8100),0);
 const after=overlay(result.items,[m('1')],result.high,'2026-01-01 00:00:09',9100);
 assert.equal(after.items.length,0);assert.equal(after.high,'1');
 const next=overlay(after.items,[m('1'),m('2')],after.high,'2026-01-01 00:00:10',10100);
 assert.equal(next.items.length,1);assert.equal(next.items[0].comment.id,'2');
});
test('first history snapshot does not replay old messages, max four, deleted comments disappear',()=>{
 const old=overlay([],[m('1')],null,'2026-01-01 00:01:00',100);
 assert.equal(old.items.length,0);assert.equal(old.high,'1');
 const next=overlay([],['2','3','4','5','6'].map(x=>m(x)),old.high,start,200);
 assert.deepEqual(next.items.map(x=>x.comment.id),['3','4','5','6']);
 const deleted=overlay(next.items,[m('3'),m('4'),{...m('5'),removed:true,body:null},m('6')],next.high,start,300);
 assert.deepEqual(deleted.items.map(x=>x.comment.id),['3','4','6']);
 assert.equal(compareSeq('9007199254740993','9007199254740992'),1);
 assert.equal(compareSeq('9','10'),-1);assert.equal(Number.isNaN(sqlTime('invalid')),true);
});
