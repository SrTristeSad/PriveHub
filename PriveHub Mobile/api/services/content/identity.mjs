import {bearer,fail,secretEnv} from '../../shared/http.mjs';
const key=secretEnv('INTERNAL_KEY');
const base=new URL(process.env.IDENTITY_URL??'http://127.0.0.1:8101');
if(base.username||base.password||base.pathname!=='/'||base.search||base.hash||!['http:','https:'].includes(base.protocol)||(base.protocol==='http:'&&!['127.0.0.1','localhost','[::1]'].includes(base.hostname)))throw new Error('IDENTITY_URL precisa usar loopback HTTP ou HTTPS.');
async function call(path,token,data){
  let r;try{r=await fetch(new URL(path,base),{method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),headers:{'Content-Type':'application/json','X-PriveHub-Internal-Key':key,...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(data)});}
  catch{fail(503,'identity_unavailable','Serviço de identidade indisponível.');}
  if(r.status===401)fail(401,'unauthorized','Sessão inválida.');
  if(!r.ok)fail(503,'identity_unavailable','Serviço de identidade indisponível.');
  try{return await r.json();}catch{fail(503,'identity_unavailable','Resposta de identidade inválida.');}
}
export async function identify(req){return (await call('/internal/introspect',bearer(req),{})).account;}
export async function accounts(ids){return (await call('/internal/accounts',null,{ids})).accounts;}
