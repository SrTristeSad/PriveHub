import {bearer,fail,secretEnv} from '../../shared/http.mjs';
const base=new URL(process.env.SUBSCRIPTIONS_URL??'http://127.0.0.1:8105');
if(base.username||base.password||base.pathname!=='/'||base.search||base.hash||!['http:','https:'].includes(base.protocol)||(base.protocol==='http:'&&!['127.0.0.1','localhost','[::1]'].includes(base.hostname)))throw new Error('SUBSCRIPTIONS_URL inválida.');
export async function entitlements(req,ids){
  const unique=[...new Set(ids)];if(!unique.length)return new Map();
  const key=secretEnv('SUBSCRIPTION_CONTENT_KEY'),token=bearer(req);
  let r;try{r=await fetch(new URL('/internal/subscriptions/entitlements',base),{method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),headers:{Authorization:'Bearer '+token,'Content-Type':'application/json','X-PriveHub-Subscription-Content-Key':key},body:JSON.stringify({channelIds:unique})});}
  catch{fail(503,'subscriptions_unavailable','Serviço de assinaturas indisponível.');}
  if(r.status===401)fail(401,'unauthorized','Sessão inválida.');
  if(!r.ok)fail(503,'subscriptions_unavailable','Serviço de assinaturas indisponível.');
  try{const d=await r.json();if(!Array.isArray(d.entitlements))throw Error();return new Map(d.entitlements.filter(e=>unique.includes(e.channelId)).map(e=>[e.channelId,e]));}
  catch{fail(503,'subscriptions_unavailable','Resposta de assinaturas inválida.');}
}
export async function entitlementFor(req,a,c,p){
  if(p?.visibility!=='EXCLUSIVE'||p.status!=='PUBLISHED'||a?.ageStatus!=='VERIFIED'||c?.status!=='ACTIVE'||!c.creatorVerified)return null;
  return (await entitlements(req,[p.channel_id])).get(p.channel_id)??null;
}
