import test from 'node:test';
import assert from 'node:assert/strict';
import {catalog,canReact,reactionKind} from '../services/realtime/engagement-policy.mjs';
test('reactions require access and enabled, unmuted viewer',()=>{
 assert.equal(canReact(true,false,true,false),true);
 assert.equal(canReact(false,false,true,false),false);
 assert.equal(canReact(true,true,true,false),false);
 assert.equal(canReact(true,false,false,false),false);
 assert.equal(canReact(true,false,true,true),false);
 assert.equal(canReact(1,false,true,false),false);
 assert.equal(reactionKind('HEART'),'HEART');
 for(const x of [null,'heart','GIFT','HEARTS',1])assert.throws(()=>reactionKind(x));
});
test('gift catalog is server-defined, read-only and test credits only',()=>{
 const d=catalog();assert.equal(d.mode,'TEST');assert.equal(d.purchaseEnabled,false);
 assert.deepEqual(d.items.map(x=>x.id),['rose','star','heart','crown']);
 assert.deepEqual(d.items.map(x=>x.credits),[5,15,30,100]);
 assert.equal(new Set(d.items.map(x=>x.id)).size,d.items.length);
 assert.equal(d.items.every(x=>Number.isSafeInteger(x.credits)&&x.credits>0),true);
 assert.throws(()=>{d.items[0].credits=0;});
});
