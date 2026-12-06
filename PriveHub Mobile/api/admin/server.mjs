import {randomBytes,createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {server,json,body,fail,equalSecret,uuid,portEnv} from '../shared/http.mjs';
import {allowedRoute,validAdmin,validOrigin,cookieId,safeQuery} from './policy.mjs';
const port=portEnv('ADMIN_PORT',8090),origin=new URL(process.env.ADMIN_ORIGIN??'http://127.0.0.1:'+port);
const gateway=new URL(process.env.GATEWAY_URL??'http://127.0.0.1:8100');
if(origin.origin!=='http://127.0.0.1:'+port||origin.href!==origin.origin+'/')throw Error('Painel experimental: use ADMIN_ORIGIN=http://127.0.0.1:'+port);
if(gateway.protocol!=='http:'||gateway.hostname!=='127.0.0.1'||gateway.href!==gateway.origin+'/')throw Error('Gateway local obrigatório.');
const random=()=>randomBytes(32).toString('hex'),digest=s=>createHash('sha256').update(s).digest('hex');
const sessions=new Map(),attempts=new Map(),ttl=3600000;
const assets=new Map();
for(const [path,name,mime] of [['/','index.html','text/html; charset=utf-8'],['/app.js','app.js','text/javascript; charset=utf-8'],['/style.css','style.css','text/css; charset=utf-8']]){
 assets.set(path,{data:await readFile(new URL('./public/'+name,import.meta.url)),mime});
}
function headers(res){
 res.setHeader('Cache-Control','no-store');
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('X-Frame-Options','DENY');
 res.setHeader('Referrer-Policy','no-referrer');
 res.setHeader('Cross-Origin-Resource-Policy','same-origin');
 res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; media-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
 res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');
}
function cookie(res,id){res.setHeader('Set-Cookie','ph_admin='+id+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+(id?3600:0));}
function session(req){
 const id=cookieId(req.headers.cookie),key=id?digest(id):null,s=key?sessions.get(key):null;
 if(!s||s.expires<=Date.now()){if(key)sessions.delete(key);fail(401,'unauthorized','Entre novamente.');}
 return {key,s};
}
async function upstream(path,method='GET',token=null,data=undefined){
 try{return await fetch(new URL(path,gateway),{method,redirect:'error',signal:AbortSignal.timeout(11000),headers:{Accept:'application/json',...(token?{Authorization:'Bearer '+token}:{}),...(data!==undefined?{'Content-Type':'application/json'}:{})},body:data===undefined?undefined:JSON.stringify(data)});}
 catch{fail(503,'gateway_unavailable','Gateway indisponível.');}
}
async function parse(r){
 try{return await r.json();}catch{fail(502,'invalid_response','Resposta inválida da API.');}
}
async function requireAdmin(req,res){
 const {key,s}=session(req),r=await upstream('/v1/identity/me','GET',s.token),d=await parse(r);
 if(r.status===401||r.status===403||r.ok&&!validAdmin(d.account)){sessions.delete(key);cookie(res,'');fail(401,'unauthorized','Sessão administrativa encerrada.');}
 if(!r.ok)fail(503,'identity_unavailable','Identidade indisponível.');
 return {key,s,account:d.account};
}
function limit(req){
 const key=req.socket.remoteAddress??'local',now=Date.now(),old=attempts.get(key);
 const a=old&&old.until>now?old:{count:0,until:now+600000};
 if(a.count>=15)fail(429,'rate_limited','Muitas tentativas.');
 a.count++;attempts.set(key,a);
}
function sweep(){
 const now=Date.now();
 for(const [k,s] of sessions)if(s.expires<=now)sessions.delete(k);
 for(const [k,a] of attempts)if(a.until<=now)attempts.delete(k);
}
setInterval(sweep,60000).unref();
const servicePorts={gateway:8100,identity:8101,channels:8102,content:8103,media:8104,subscriptions:8105,wallet:8106,realtime:8107,notifications:8108,messaging:8109};
async function serviceHealth(){
 return Promise.all(Object.entries(servicePorts).map(async ([service,p])=>{
  try{const r=await fetch(service==='gateway'?new URL('/health',gateway):'http://127.0.0.1:'+p+'/health',{redirect:'error',signal:AbortSignal.timeout(1800)});const d=await r.json();return {service,port:service==='gateway'?Number(gateway.port||80):p,ok:r.ok&&d.service===service&&d.status==='ok'};}
  catch{return {service,port:service==='gateway'?Number(gateway.port||80):p,ok:false};}
 }));
}
server(async(req,res,url)=>{
 headers(res);
 if(req.headers.host!==origin.host||req.headers['sec-fetch-site']==='cross-site')fail(403,'forbidden','Origem inválida.');
 const method=req.method,path=url.pathname;
 if(!['GET','POST'].includes(method))fail(405,'method_not_allowed','Método inválido.');
 if(method==='POST'&&(!validOrigin(req.headers.origin,req.headers.host,origin)||req.headers['x-ph-request']!=='1'))fail(403,'csrf','Origem inválida.');
 if(method==='GET'&&assets.has(path)){const a=assets.get(path);res.writeHead(200,{'Content-Type':a.mime});res.end(a.data);return;}
 if(method==='POST'&&path==='/session/login'){
  limit(req);const data=await body(req);
  if(typeof data.email!=='string'||typeof data.password!=='string')fail(400,'invalid_credentials','Credenciais inválidas.');
  const r=await upstream('/v1/identity/login','POST',null,{email:data.email,password:data.password}),d=await parse(r);
  if(!r.ok)fail(r.status===429?429:r.status>=500?503:401,'login_failed','Não foi possível entrar.');
  if(!/^[a-f0-9]{64}$/.test(d.token??''))fail(502,'invalid_response','Sessão inválida.');
  if(!validAdmin(d.account)){await upstream('/v1/identity/logout','POST',d.token).catch(()=>{});fail(403,'forbidden','Acesso administrativo necessário.');}
  sweep();if(sessions.size>=100){await upstream('/v1/identity/logout','POST',d.token).catch(()=>{});fail(503,'session_limit','Limite de sessões locais.');}
  const old=cookieId(req.headers.cookie);if(old){const previous=sessions.get(digest(old));sessions.delete(digest(old));if(previous)void upstream('/v1/identity/logout','POST',previous.token).catch(()=>{});}
  const id=random(),csrf=random();sessions.set(digest(id),{token:d.token,csrf,expires:Date.now()+ttl});
  cookie(res,id);return json(res,200,{account:d.account,csrf});
 }
 if(path==='/session/logout'&&method==='POST'){
  const {key,s}=session(req);
  if(!equalSecret(req.headers['x-ph-csrf'],s.csrf))fail(403,'csrf','Sessão inválida.');
  sessions.delete(key);cookie(res,'');
  let revoked=false;
  try{const r=await upstream('/v1/identity/logout','POST',s.token);revoked=r.ok;}catch{}
  return json(res,200,{success:true,revoked});
 }
 const {s,account}=await requireAdmin(req,res);
 if(method==='GET'&&path==='/session/me')return json(res,200,{account,csrf:s.csrf});
 if(method==='GET'&&path==='/system/status')return json(res,200,{services:await serviceHealth()});
 if(method==='POST'&&!equalSecret(req.headers['x-ph-csrf'],s.csrf))fail(403,'csrf','Sessão inválida.');
 if(method==='GET'&&/^\/preview\/[a-f0-9-]{36}$/.test(path)){
  const id=uuid(path.split('/').at(-1));
  let r;try{r=await fetch(new URL('/v1/media/files/'+id,gateway),{redirect:'error',signal:AbortSignal.timeout(1800000),headers:{Authorization:'Bearer '+s.token,'Accept-Encoding':'identity',...(typeof req.headers.range==='string'?{Range:req.headers.range}:{})}});}catch{fail(503,'media_unavailable','Mídia indisponível.');}
  const mime=r.headers.get('content-type');
  if(r.status===416){res.setHeader('Content-Range',r.headers.get('content-range')??'bytes */0');res.writeHead(416);res.end();return;}
  if(![200,206].includes(r.status)||!['image/jpeg','image/png','image/webp','video/mp4','video/webm'].includes(mime)||r.headers.has('content-encoding')){await r.body?.cancel();fail(404,'not_found','Mídia indisponível.');}
  for(const h of ['content-type','content-length','content-range','accept-ranges']){const v=r.headers.get(h);if(v!==null)res.setHeader(h,v);}
  res.setHeader('Content-Disposition','inline');res.writeHead(r.status);
  if(r.body)await pipeline(Readable.fromWeb(r.body),res);else res.end();return;
 }
 if(path.startsWith('/api/')){
  const route=path.slice(4);
  if(!allowedRoute(method,route)||!safeQuery(url.searchParams))fail(404,'not_found','Rota administrativa inexistente.');
  const r=await upstream('/v1'+route+url.search,method,s.token,method==='POST'?await body(req):undefined);
  const d=await parse(r);return json(res,r.status,d);
 }
 fail(404,'not_found','Rota inexistente.');
},port);
