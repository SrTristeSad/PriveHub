import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {WebSocket} from 'ws';
import {attachChatSocket} from '../services/realtime/chat-socket.mjs';
import {attachLiveProxy} from '../services/gateway/live-socket.mjs';
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222',token='a'.repeat(64),second='b'.repeat(64);
async function listen(s){s.listen(0,'127.0.0.1');await once(s,'listening');return 'http://127.0.0.1:'+s.address().port;}
function event(ws,name,ms=3000){return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{ws.off(name,handler);reject(Error('timeout '+name));},ms);function handler(...args){clearTimeout(timer);resolve(args);}ws.once(name,handler);});}
test('gateway forwards authenticated room-scoped invalidations, denies other traffic',async t=>{
 const rt=createServer(),gw=createServer(),peers=[];
 const hub=attachChatSocket(rt,{authorize:async(id,value)=>id===A&&value===token?'viewerA':id===B&&value===second?'viewerB':null});
 const origin=await listen(rt);attachLiveProxy(gw,new URL(origin));const base=(await listen(gw)).replace('http:','ws:');
 t.after(async()=>{for(const ws of peers)ws.terminate();await Promise.all([new Promise(r=>gw.close(r)),new Promise(r=>rt.close(r))]);});
 function open(id,suffix=''){const ws=new WebSocket(base+'/v1/realtime/rooms/'+id+'/chat/socket'+suffix);ws.on('error',()=>{});peers.push(ws);return ws;}
 async function auth(id,value){
  const ws=open(id);await event(ws,'open');const message=event(ws,'message');ws.send(JSON.stringify({type:'auth',token:value}));assert.equal((await message)[0].toString(),'{"type":"ready"}');return ws;
 }
 const a=await auth(A,token),b=await auth(B,second);
 const seen=[];b.on('message',m=>seen.push(m.toString()));
 const change=event(a,'message');hub.changed(A);assert.equal((await change)[0].toString(),'{"type":"changed"}');
 await new Promise(r=>setTimeout(r,100));assert.deepEqual(seen,[]);
 const invalid=open(A);await event(invalid,'open');const denied=event(invalid,'close');invalid.send(JSON.stringify({type:'auth',token:second}));await denied;
 const extra=open(A);await event(extra,'open');const extraClosed=event(extra,'close');extra.send(JSON.stringify({type:'message',body:'x'}));await extraClosed;
 const bad=open(A,'?token='+token);await event(bad,'close');
 const ended=event(a,'close');hub.end(A);await ended;assert.equal(b.readyState,WebSocket.OPEN);
});
