import test from 'node:test';
import assert from 'node:assert/strict';
import {socketRoom,authFrame,signalFrame} from '../shared/live-socket-policy.mjs';
const id='11111111-1111-4111-8111-111111111111',path='/v1/realtime/rooms/'+id+'/chat/socket',token='a'.repeat(64);
test('socket routes are exact and never accept credentials in URL',()=>{
 assert.equal(socketRoom(path),id);
 for(const x of [null,path+'?token='+token,path+'/',path+'/other','https://example.org'+path,'/internal/chat/socket',path.replace(id,'../x')])assert.equal(socketRoom(x),null);
});
test('only a single strict auth frame is accepted by protocol parser',()=>{
 const raw=JSON.stringify({type:'auth',token});
 assert.equal(authFrame(raw),token);assert.equal(authFrame(raw,true),null);
 for(const x of [null,'{}','invalid',JSON.stringify({type:'send',token}),JSON.stringify({type:'auth',token:'x'}),JSON.stringify({type:'auth',token,body:'text'}),'x'.repeat(257)])assert.equal(authFrame(x),null);
});
test('only generic invalidation frames can cross the gateway',()=>{
 assert.equal(signalFrame('{"type":"ready"}'),true);
 assert.equal(signalFrame('{"type":"changed"}'),true);
 for(const x of ['{"type":"changed","body":"private"}','{"type":"message"}','{}','invalid','x'.repeat(65)])assert.equal(signalFrame(x),false);
 assert.equal(signalFrame('{"type":"changed"}',true),false);
});
