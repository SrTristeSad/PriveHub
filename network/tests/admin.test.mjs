import test from 'node:test';
import assert from 'node:assert/strict';
import {allowedRoute,validAdmin,validOrigin,cookieId,safeQuery} from '../admin/policy.mjs';
const id='11111111-1111-1111-1111-111111111111',token='a'.repeat(64);
test('admin proxy allows only explicit methods and paths',()=>{
 for(const p of ['/identity/admin/accounts','/content/admin/posts','/realtime/admin/rooms','/notifications/admin/queue','/wallet/admin/operations/'+id,'/content/posts/'+id])assert.equal(allowedRoute('GET',p),true);
 for(const p of ['/identity/admin/accounts/'+id+'/review','/channels/'+id+'/moderation','/content/posts/'+id+'/moderation','/subscriptions/admin/'+id+'/revoke','/wallet/admin/issue','/realtime/rooms/'+id+'/end'])assert.equal(allowedRoute('POST',p),true);
 for(const p of ['/internal/introspect','/identity/login','/wallet/me','/realtime/rooms/'+id+'/token','/content/posts/../admin/posts','/content/posts/not-a-uuid','//evil.example','/channels/'+id+'/plans'])assert.equal(allowedRoute('GET',p),false);
 assert.equal(allowedRoute('POST','/identity/admin/accounts'),false);
 assert.equal(allowedRoute('DELETE','/content/posts/'+id),false);
 assert.equal(allowedRoute('POST','/wallet/admin/operations'),false);
});
test('active admin and strict origin required',()=>{
 assert.equal(validAdmin({role:'ADMIN',status:'ACTIVE'}),true);
 assert.equal(validAdmin({role:'USER',status:'ACTIVE'}),false);
 assert.equal(validAdmin({role:'ADMIN',status:'SUSPENDED'}),false);
 assert.equal(validAdmin(null),false);
 const origin={origin:'http://127.0.0.1:8090',host:'127.0.0.1:8090'};
 assert.equal(validOrigin(origin.origin,origin.host,origin),true);
 assert.equal(validOrigin('http://evil.example',origin.host,origin),false);
 assert.equal(validOrigin(origin.origin,'evil.example',origin),false);
});
test('cookie and query parsing reject ambiguous input',()=>{
 assert.equal(cookieId('other=x; ph_admin='+token),token);
 assert.equal(cookieId('ph_admin='+token+'; ph_admin='+token),null);
 assert.equal(cookieId('ph_admin=bad'),null);
 assert.equal(cookieId(null),null);
 assert.equal(safeQuery(new URLSearchParams('offset=0&q=test')),true);
 assert.equal(safeQuery(new URLSearchParams('q=a&q=b')),false);
 assert.equal(safeQuery(new URLSearchParams('token=secret')),false);
});
