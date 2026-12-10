import test from 'node:test';
import assert from 'node:assert/strict';
import {heartBurst,giftPrice} from '../src/engagement-model.ts';
test('initial counter does not replay older reactions; bounded burst',()=>{
 assert.deepEqual(heartBurst(null,100),{high:100,count:0});
 assert.deepEqual(heartBurst(100,101),{high:101,count:1});
 assert.deepEqual(heartBurst(101,200),{high:200,count:5});
 assert.deepEqual(heartBurst(200,199),{high:200,count:0});
 assert.deepEqual(heartBurst(200,200),{high:200,count:0});
 assert.deepEqual(heartBurst(200,NaN),{high:200,count:0});
 assert.deepEqual(heartBurst(200,1000000001),{high:200,count:0});
});
test('catalog price is positive integer',()=>{
 for(const value of [0,-1,1.5,NaN,1000001,'5'])assert.equal(giftPrice(value),false);
 assert.equal(giftPrice(5),true);assert.equal(giftPrice(100),true);
});
