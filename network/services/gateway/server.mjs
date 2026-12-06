import {isIP} from 'node:net';
import {server,json,body,fail,secretEnv,portEnv} from '../../shared/http.mjs';
const key=secretEnv('GATEWAY_KEY'),port=portEnv('PORT',8100);
function upstream(name,fallback){
  const url=new URL(process.env[name]??fallback);
  if(url.username||url.password||url.pathname!=='/'||url.search||url.hash||!['http:','https:'].includes(url.protocol)||(url.protocol==='http:'&&!['127.0.0.1','localhost','[::1]'].includes(url.hostname)))throw new Error('URL interna inválida: '+name);
  return url;
}
const routes=[['/v1/identity',upstream('IDENTITY_URL','http://127.0.0.1:8101')],['/v1/channels',upstream('CHANNELS_URL','http://127.0.0.1:8102')],['/v1/content',upstream('CONTENT_URL','http://127.0.0.1:8103')]];
function ip(req){
  const remote=req.socket.remoteAddress??'unknown';
  if(process.env.TRUST_LOCAL_PROXY==='true'&&['127.0.0.1','::1','::ffff:127.0.0.1'].includes(remote)){
    const forwarded=req.headers['x-forwarded-for'];
    // Reverse proxy must OVERWRITE this header, not append a user-controlled chain.
    if(typeof forwarded==='string'&&isIP(forwarded))return forwarded;
  }
  return remote;
}
server(async(req,res,url)=>{
  if(req.method==='GET'&&url.pathname==='/health')return json(res,200,{service:'gateway',status:'ok'});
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
},port);
