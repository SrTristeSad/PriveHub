import {randomUUID} from 'node:crypto';
import {pipeline} from 'node:stream/promises';
import {server,json,body,fail,uuid,portEnv,secretEnv,equalSecret} from '../../shared/http.mjs';
import {poolFromEnv,rows,one} from '../../shared/db.mjs';
import {authorize} from './content.mjs';
import {MIME_TYPES,byteRange} from './format.mjs';
import {numericEnv,initStorage,uploadHeaders,saveFile,removeFile,openFile} from './storage.mjs';

const db=poolFromEnv(),port=portEnv('PORT',8104),key=secretEnv('MEDIA_KEY');
const root=await initStorage(),max=numericEnv('MAX_UPLOAD_BYTES',0,0,Number.MAX_SAFE_INTEGER);
const concurrency=numericEnv('MAX_CONCURRENT_UPLOADS',4,1,128),timeout=numericEnv('TRANSFER_TIMEOUT_MS',1800000,60000,86400000);
let uploads=0;
const view=m=>({id:m.id,postId:m.post_id,mime:m.mime,sizeBytes:Number(m.size_bytes),createdAt:m.created_at,url:'/v1/media/files/'+m.id});
function missing(){fail(404,'not_found','Mídia indisponível.');}
function page(url){
  const raw=url.searchParams.get('offset')??'0';
  if(!/^\d{1,6}$/.test(raw)||Number(raw)>100000)fail(400,'invalid_page','Paginação inválida.');
  return Number(raw);
}
server(async(req,res,url)=>{
  const method=req.method,path=url.pathname;
  if(method==='GET'&&path==='/health'){await one(db,'SELECT 1 AS ok');return json(res,200,{service:'media',status:'ok'});}
  if(method==='POST'&&path==='/internal/media/check'){
    if(!equalSecret(req.headers['x-privehub-media-key'],key))fail(403,'forbidden','Acesso interno necessário.');
    const data=await body(req);
    const m=await one(db,'SELECT * FROM media_files WHERE id=? AND post_id=? AND channel_id=? AND owner_id=?',[uuid(data.id),uuid(data.postId),uuid(data.channelId),uuid(data.ownerId)]);
    if(!m)missing();
    const {file}=await openFile(root,m);await file.close();
    return json(res,200,{exists:true});
  }
  const post=/^\/v1\/media\/posts\/([^/]+)\/files$/.exec(path);
  if(post&&method==='GET'){
    const pid=uuid(post[1]),access=await authorize(req,pid,'LIST'),offset=page(url);
    const r=await rows(db,'SELECT * FROM media_files WHERE post_id=? AND channel_id=? AND owner_id=? ORDER BY created_at DESC,id DESC LIMIT 31 OFFSET '+offset,[pid,access.channelId,access.accountId]);
    return json(res,200,{items:r.slice(0,30).map(view),nextOffset:r.length>30?offset+30:null});
  }
  if(post&&method==='POST'){
    // Reject early without consuming unbounded unauthorized bodies.
    res.setHeader('Connection','close');
    const pid=uuid(post[1]),expected=uploadHeaders(req,max);
    const access=await authorize(req,pid,'UPLOAD');
    if(uploads>=concurrency)fail(429,'busy','Muitos uploads simultâneos. Tente novamente.');
    uploads++;
    let saved,insertAttempted=false;
    req.setTimeout(60000,()=>req.destroy());
    try{
      saved=await saveFile(req,root,expected);
      const fresh=await authorize(req,pid,'UPLOAD');
      if(fresh.accountId!==access.accountId||fresh.channelId!==access.channelId)missing();
      const id=randomUUID();
      // Preserve the file on an ambiguous SQL error: the INSERT may have committed.
      insertAttempted=true;
      await rows(db,'INSERT INTO media_files(id,post_id,channel_id,owner_id,storage_key,mime,size_bytes,sha256) VALUES (?,?,?,?,?,?,?,?)',[id,pid,fresh.channelId,fresh.accountId,saved.key,saved.mime,saved.size,saved.sha256]);
      return json(res,201,{file:view(await one(db,'SELECT * FROM media_files WHERE id=?',[id])),attached:false});
    }catch(e){if(saved&&!insertAttempted)await removeFile(root,saved.key).catch(()=>{});throw e;}
    finally{uploads--;}
  }
  const fileRoute=/^\/v1\/media\/files\/([^/]+)$/.exec(path);
  if(fileRoute&&['GET','HEAD'].includes(method)){
    const id=uuid(fileRoute[1]),m=await one(db,'SELECT * FROM media_files WHERE id=?',[id]);
    if(!m||!MIME_TYPES.includes(m.mime))missing();
    const access=await authorize(req,m.post_id,'VIEW',id);
    if(access.channelId!==m.channel_id)missing();
    const {file,size}=await openFile(root,m);
    try{
      const range=byteRange(req.headers.range,size);
      res.setHeader('Accept-Ranges','bytes');
      res.setHeader('Cache-Control','private, no-store');
      res.setHeader('Cross-Origin-Resource-Policy','same-origin');
      res.setHeader('X-Content-Type-Options','nosniff');
      res.setHeader('Content-Security-Policy',"default-src 'none'; sandbox");
      res.setHeader('Referrer-Policy','no-referrer');
      if(!range){res.setHeader('Content-Range','bytes */'+size);res.writeHead(416);res.end();return;}
      const {start,end,partial}=range;
      res.setHeader('Content-Type',m.mime);
      res.setHeader('Content-Disposition','inline');
      res.setHeader('Content-Length',end-start+1);
      if(partial)res.setHeader('Content-Range','bytes '+start+'-'+end+'/'+size);
      res.writeHead(partial?206:200);
      if(method==='HEAD'){res.end();return;}
      res.setTimeout(60000,()=>res.destroy());
      await pipeline(file.createReadStream({start,end,autoClose:false}),res);
    }finally{await file.close().catch(()=>{});}
    return;
  }
  fail(404,'not_found','Rota inexistente.');
},port,'127.0.0.1',{requestTimeout:timeout});
