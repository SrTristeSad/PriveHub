import test from 'node:test';
import assert from 'node:assert/strict';
import {historyCursor} from '../services/realtime/chat-policy.mjs';
test('history accepts exact positive unsigned SQL cursor',()=>{
 assert.equal(historyCursor('1'),'1');assert.equal(historyCursor('9007199254740993'),'9007199254740993');assert.equal(historyCursor('18446744073709551615'),'18446744073709551615');
 for(const value of [null,1,'','0','01','-1','1.5','1e4','18446744073709551616','1 OR 1=1'])assert.throws(()=>historyCursor(value));
});
