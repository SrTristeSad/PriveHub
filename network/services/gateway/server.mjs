import {attachLiveProxy} from './live-socket.mjs';
import {isIP} from 'node:net';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {server,json,body,fail,secretEnv,portEnv} from '../../shared/http.mjs';
const key=secretEnv('GATEWAY_KEY'),port=portEnv('PORT',8100);
function upstream(name,fallback){
  const url=new URL(process.env[name]??fallback);
  if(url.username||url.password||url.pathname!=='/'||url.search||url.hash||!['http:','https:'].includes(url.protocol)||(url.protocol==='http:'&&!['127.0.0.1','localhost','[::1]'].includes(url.hostname)))throw new Error('URL interna inválida: '+name);
  return url;
}
const routes=[['/v1/identity',upstream('IDENTITY_URL','http://127.0.0.1:8101')],['/v1/channels',upstream('CHANNELS_URL','http://127.0.0.1:8102')],['/v1/content',upstream('CONTENT_URL','http://127.0.0.1:8103')],['/v1/subscriptions',upstream('SUBSCRIPTIONS_URL','http://127.0.0.1:8105')],['/v1/wallet',upstream('WALLET_URL','http://127.0.0.1:8106')],['/v1/realtime',upstream('REALTIME_URL','http://127.0.0.1:8107')],['/v1/notifications',upstream('NOTIFICATIONS_URL','http://127.0.0.1:8108')],['/v1/messaging',upstream('MESSAGING_URL','http://127.0.0.1:8109')]];
const media=upstream('MEDIA_URL','http://127.0.0.1:8104');
const transferTimeout=Number(process.env.TRANSFER_TIMEOUT_MS??1800000);
if(!Number.isSafeInteger(transferTimeout)||transferTimeout<60000||transferTimeout>86400000)throw new Error('TRANSFER_TIMEOUT_MS inválido.');
async function proxyMedia(req,res,url){
  const list=/^\/v1\/media\/posts\/[a-f0-9-]{36}\/files$/i.test(url.pathname);
  const file=/^\/v1\/media\/files\/[a-f0-9-]{36}$/i.test(url.pathname);
  if(!(list&&['GET','POST'].includes(req.method)||file&&['GET','HEAD'].includes(req.method)))fail(404,'not_found','Rota inexistente.');
  const upload=req.method==='POST';
  const target=new URL(media);target.pathname=url.pathname;target.search=url.search;
  const headers={'Accept-Encoding':'identity'};
  if(typeof req.headers.authorization==='string')headers.Authorization=req.headers.authorization;
  if(upload){
    if(req.headers['transfer-encoding']||!req.headers['content-length'])fail(411,'length_required','Informe Content-Length.');
    if(req.headers['content-encoding'])fail(415,'invalid_format','Codificação de corpo não aceita.');
    headers['Content-Length']=req.headers['content-length'];
    headers['Content-Type']=req.headers['content-type']??'application/octet-stream';
    res.setHeader('Connection','close');
  }else{
    if(Number(req.headers['content-length']??0)>0||req.headers['transfer-encoding'])fail(400,'invalid_body','Corpo não permitido.');
    if(file&&typeof req.headers.range==='string')headers.Range=req.headers.range;
  }
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),transferTimeout);timer.unref();
  const abort=()=>{if(!res.writableFinished)controller.abort();};
  req.once('aborted',abort);res.once('close',abort);
  req.setTimeout(60000,()=>controller.abort());res.setTimeout(60000,()=>controller.abort());
  try{
    let response;
    try{response=await fetch(target,{method:req.method,headers,body:upload?req:undefined,...(upload?{duplex:'half'}:{}),redirect:'error',signal:controller.signal});}
    catch{fail(503,'media_unavailable','Serviço de mídias indisponível ou transferência interrompida.');}
    if(response.headers.has('content-encoding'))fail(502,'invalid_response','Codificação de mídia inesperada.');
    for(const name of ['content-type','content-length','content-range','accept-ranges','content-disposition','content-security-policy','cross-origin-resource-policy','referrer-policy','x-content-type-options']){
      const value=response.headers.get(name);if(value!==null)res.setHeader(name,value);
    }
    res.setHeader('Cache-Control','private, no-store');
    res.writeHead(response.status);
    if(req.method==='HEAD'||!response.body){res.end();return;}
    await pipeline(Readable.fromWeb(response.body),res);
  }finally{clearTimeout(timer);req.off('aborted',abort);res.off('close',abort);controller.abort();}
}
function ip(req){
  const remote=req.socket.remoteAddress??'unknown';
  if(process.env.TRUST_LOCAL_PROXY==='true'&&['127.0.0.1','::1','::ffff:127.0.0.1'].includes(remote)){
    const forwarded=req.headers['x-forwarded-for'];
    // Reverse proxy must OVERWRITE this header, not append a user-controlled chain.
    if(typeof forwarded==='string'&&isIP(forwarded))return forwarded;
  }
  return remote;
}
const listener=server(async(req,res,url)=>{
  if(req.method==='GET'&&url.pathname==='/health')return json(res,200,{service:'gateway',status:'ok'});
  if(url.pathname.startsWith('/v1/media/'))return proxyMedia(req,res,url);
  req.setTimeout(15000,()=>req.destroy());
  const route=routes.find(([prefix])=>url.pathname===prefix||url.pathname.startsWith(prefix+'/'));
  if(!route||!['GET','POST','PATCH','DELETE'].includes(req.method))fail(404,'not_found','Rota inexistente.');
  // Never proxy /internal, arbitrary origins or incoming internal authentication headers.
  const target=new URL(route[1]);target.pathname=url.pathname;target.search=url.search;
  const headers={'Accept':'application/json','X-PriveHub-Edge-Key':key,'X-PriveHub-Client-Ip':ip(req)};
  if(typeof req.headers.authorization==='string')headers.Authorization=req.headers.authorization;
  const hasBody=Number(req.headers['content-length']??0)>0||Boolean(req.headers['transfer-encoding']);
  let payload;
  if(hasBody){if(req.method==='GET')fail(400,'invalid_body','GET não aceita corpo.');payload=JSON.stringify(await body(req));headers['Content-Type']='application/json';}
  let response;try{response=await fetch(target,{method:req.method,headers,body:payload,redirect:'error',signal:AbortSignal.timeout(12000)});}catch{fail(503,'service_unavailable','Serviço temporariamente indisponível.');}
  let result;try{result=await response.json();}catch{fail(502,'invalid_response','Resposta inválida do serviço.');}
  return json(res,response.status,result);
},port,'127.0.0.1',{requestTimeout:transferTimeout});

attachLiveProxy(listener,routes.find(([prefix])=>prefix==='/v1/realtime')[1]);
