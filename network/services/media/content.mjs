import {bearer,fail,secretEnv} from '../../shared/http.mjs';
const key=secretEnv('MEDIA_KEY'),base=new URL(process.env.CONTENT_URL??'http://127.0.0.1:8103');
if(base.username||base.password||base.pathname!=='/'||base.search||base.hash||!['http:','https:'].includes(base.protocol)||(base.protocol==='http:'&&!['127.0.0.1','localhost','[::1]'].includes(base.hostname)))throw new Error('CONTENT_URL inválida.');
export async function authorize(req,postId,action,mediaId=null){
  const token=bearer(req);let r;
  try{r=await fetch(new URL('/internal/media/authorize',base),{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),headers:{Authorization:'Bearer '+token,'Content-Type':'application/json','X-PriveHub-Media-Key':key},body:JSON.stringify({postId,action,mediaId})});}
  catch{fail(503,'content_unavailable','Serviço de conteúdo indisponível.');}
  if(r.status===401)fail(401,'unauthorized','Sessão inválida.');
  if(r.status===404||r.status===403)fail(404,'not_found','Mídia indisponível.');
  if(!r.ok)fail(503,'content_unavailable','Serviço de conteúdo indisponível.');
  try{const data=await r.json();if(data.allowed!==true||typeof data.accountId!=='string'||typeof data.channelId!=='string')throw Error();return data;}
  catch{fail(503,'content_unavailable','Resposta de conteúdo inválida.');}
}
