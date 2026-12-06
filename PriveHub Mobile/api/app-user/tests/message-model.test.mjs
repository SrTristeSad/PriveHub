import test from 'node:test';
import assert from 'node:assert/strict';
import {compareSeq,unread,textBody,intentFor,nextBefore} from '../src/message-model.ts';
test('decimal cursors retain precision',()=>{
 assert.equal(compareSeq('9007199254740992','9007199254740993'),-1);
 assert.equal(compareSeq('9','10'),-1);
 assert.equal(compareSeq('18446744073709551615','18446744073709551614'),1);
 assert.equal(compareSeq('0','0'),0);
 assert.equal(unread({lastSeq:'10',readSeq:'9'}),true);
 assert.equal(unread({lastSeq:'10',readSeq:'10'}),false);
 assert.equal(nextBefore([{seq:'9007199254740993'},{seq:'9007199254740994'}]),'9007199254740993');
 assert.equal(nextBefore([]),null);
});
test('retry retains the exact send intention',()=>{
 let calls=0;const gen=()=>String(++calls);
 const a=intentFor(null,'hello',gen);
 assert.deepEqual(a,{body:'hello',requestId:'1'});
 assert.equal(intentFor(a,'hello',gen),a);
 assert.deepEqual(intentFor(a,'different',gen),{body:'different',requestId:'2'});
 assert.equal(calls,2);
});
test('plain text constraints match server',()=>{
 assert.equal(textBody(' hello\nworld '),'hello\nworld');
 assert.equal(textBody('https://example.org'),'https://example.org');
 assert.throws(()=>textBody('  '));
 assert.throws(()=>textBody('x'.repeat(2001)));
 assert.throws(()=>textBody('x\u0000'));
});
