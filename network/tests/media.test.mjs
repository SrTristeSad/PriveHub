import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {mkdtemp,rm,readFile,writeFile,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {byteRange,detectMime} from '../services/media/format.mjs';
import {mediaAccess} from '../services/content/policy.mjs';
import {uploadHeaders,saveFile,openFile} from '../services/media/storage.mjs';
const owner={id:'a',status:'ACTIVE',role:'USER',ageStatus:'VERIFIED',creatorStatus:'VERIFIED'};
const viewer={...owner,id:'b',creatorStatus:'NONE'},admin={...owner,id:'admin',role:'ADMIN'};
const channel={id:'c',ownerId:'a',status:'ACTIVE',creatorVerified:true,activeLevels:[1,2]};
const post={channel_id:'c',status:'PUBLISHED',visibility:'FREE',minimum_level:null};
test('byte ranges cover full, closed, open and suffix requests',()=>{
 assert.deepEqual(byteRange(undefined,100),{start:0,end:99,partial:false});
 assert.deepEqual(byteRange('bytes=10-19',100),{start:10,end:19,partial:true});
 assert.deepEqual(byteRange('bytes=90-',100),{start:90,end:99,partial:true});
 assert.deepEqual(byteRange('bytes=-10',100),{start:90,end:99,partial:true});
 assert.deepEqual(byteRange('bytes=-999',100),{start:0,end:99,partial:true});
 assert.deepEqual(byteRange('bytes=90-999',100),{start:90,end:99,partial:true});
});
test('bad and multiple ranges rejected',()=>{
 for(const v of ['bytes=','bytes=0-1,3-4','bytes=100-','bytes=20-10','bytes=-0','items=1-2','bytes=9007199254740992-','bytes=0-9007199254740992'])assert.equal(byteRange(v,100),null);
 assert.equal(byteRange(undefined,0),null);
});
test('media authorization requires attachment, ownership and active state',()=>{
 assert.equal(mediaAccess(viewer,channel,post,'VIEW',true),true);
 assert.equal(mediaAccess(viewer,channel,post,'VIEW',false),false);
 assert.equal(mediaAccess(owner,channel,post,'UPLOAD'),false);
 assert.equal(mediaAccess(owner,channel,{...post,status:'DRAFT'},'UPLOAD'),true);
 assert.equal(mediaAccess(viewer,channel,{...post,status:'DRAFT'},'UPLOAD'),false);
 assert.equal(mediaAccess(owner,channel,{...post,status:'REMOVED'},'VIEW',true),false);
 assert.equal(mediaAccess(admin,channel,{...post,status:'REMOVED'},'VIEW',true),true);
 assert.equal(mediaAccess(viewer,channel,{...post,visibility:'EXCLUSIVE',minimum_level:2},'VIEW',true),false);
 assert.equal(mediaAccess(viewer,{...channel,status:'SUSPENDED'},post,'VIEW',true),false);
 assert.equal(mediaAccess({...viewer,ageStatus:'PENDING'},channel,post,'VIEW',true),false);
 assert.equal(mediaAccess(owner,{...channel,id:'other'},post,'UPLOAD'),false);
});
test('binary header allowlist',()=>{
 assert.equal(detectMime(Buffer.from([255,216,255,0])),'image/jpeg');
 assert.equal(detectMime(Buffer.from([137,80,78,71,13,10,26,10])),'image/png');
 assert.equal(detectMime(Buffer.from('RIFF1234WEBP')),'image/webp');
 assert.equal(detectMime(Buffer.concat([Buffer.from([0,0,0,24]),Buffer.from('ftypisom0000')])),'video/mp4');
 assert.equal(detectMime(Buffer.concat([Buffer.from([26,69,223,163,0,0,0,0,0]),Buffer.from([0x42,0x82,0x84,0x77,0x65,0x62,0x6d])])),'video/webm');
 assert.equal(detectMime(Buffer.from('<svg onload="alert(1)">')) ,null);
});
test('raw upload length and content type validated',()=>{
 const req={headers:{'content-length':'1024','content-type':'image/png'}};
 assert.deepEqual(uploadHeaders(req,0),{size:1024,mime:'image/png'});
 assert.throws(()=>uploadHeaders(req,100),e=>e.status===413);
 assert.throws(()=>uploadHeaders({headers:{'content-type':'image/png'}},0),e=>e.status===411);
 assert.throws(()=>uploadHeaders({headers:{...req.headers,'content-encoding':'gzip'}},0),e=>e.status===415);
});
test('streamed storage preserves bytes and rejects truncated or mismatched format',async()=>{
 const root=await mkdtemp(join(tmpdir(),'privehub-media-'));
 try{
  const data=Buffer.from([255,216,255,0,1,2]);
  const saved=await saveFile(Readable.from([data.subarray(0,2),data.subarray(2)]),root,{size:data.length,mime:'image/jpeg'});
  assert.deepEqual(await readFile(join(root,saved.key)),data);
  assert.match(saved.sha256,/^[a-f0-9]{64}$/);
  const opened=await openFile(root,{storage_key:saved.key,size_bytes:data.length});assert.equal(opened.size,data.length);await opened.file.close();
  await assert.rejects(saveFile(Readable.from([data]),root,{size:data.length+1,mime:'image/jpeg'}),e=>e.status===400);
  await assert.rejects(saveFile(Readable.from([data]),root,{size:data.length,mime:'image/png'}),e=>e.status===415);
  await writeFile(join(root,saved.key),Buffer.from([0]));
  await assert.rejects(openFile(root,{storage_key:saved.key,size_bytes:data.length}),e=>e.status===404);
  if(process.platform!=='win32'){const link='a'.repeat(64);await symlink(join(root,saved.key),join(root,link));await assert.rejects(openFile(root,{storage_key:link,size_bytes:1}),e=>e.status===404);}
 }finally{await rm(root,{recursive:true,force:true});}
});
