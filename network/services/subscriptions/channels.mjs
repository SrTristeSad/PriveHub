import {fail,secretEnv} from '../../shared/http.mjs';
const key=secretEnv('SUBSCRIPTION_CHANNEL_KEY'),base=new URL(process.env.CHANNELS_URL??'http://127.0.0.1:8102');
if(base.username||base.password||base.pathname!=='/'||base.search||base.hash||!['http:','https:'].includes(base.protocol)||(base.protocol==='http:'&&!['127.0.0.1','localhost','[::1]'].includes(base.hostname)))throw Error('CHANNELS_URL inválida.');
export async function channelInfo(channelId,planId=null){
  let r;try{r=await fetch(new URL('/internal/subscriptions/channel',base),{method:'POST',redirect:'error',signal:AbortSignal.timeout(6000),headers:{'Content-Type':'application/json','X-PriveHub-Subscription-Key':key},body:JSON.stringify({channelId,planId})});}
  catch{fail(503,'channels_unavailable','Serviço de canais indisponível.');}
  if(r.status===404)fail(404,'not_found','Canal ou plano indisponível.');
  if(!r.ok)fail(503,'channels_unavailable','Serviço de canais indisponível.');
  try{const d=await r.json();if(d.channel?.id!==channelId||planId&&d.plan?.id!==planId)throw Error();return d;}
  catch{fail(503,'channels_unavailable','Resposta de canais inválida.');}
}
