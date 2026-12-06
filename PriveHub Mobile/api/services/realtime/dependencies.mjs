import {fail,secretEnv} from '../../shared/http.mjs';
function url(name,fallback){
 const u=new URL(process.env[name]??fallback);
 if(u.username||u.password||u.pathname!=='/'||u.search||u.hash||!['http:','https:'].includes(u.protocol)||(u.protocol==='http:'&&!['127.0.0.1','localhost','[::1]'].includes(u.hostname)))throw Error(name+' inválida.');
 return u;
}
const channelBase=url('CHANNELS_URL','http://127.0.0.1:8102'),subscriptionBase=url('SUBSCRIPTIONS_URL','http://127.0.0.1:8105');
const channelKey=secretEnv('REALTIME_CHANNEL_KEY'),subscriptionKey=secretEnv('REALTIME_SUBSCRIPTION_KEY');
async function call(base,path,headers,data){
 let r;try{r=await fetch(new URL(path,base),{method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(data)});}catch{fail(503,'dependency_unavailable','Serviço interno indisponível.');}
 if(!r.ok)fail(503,'dependency_unavailable','Serviço interno indisponível.');
 try{return await r.json();}catch{fail(503,'dependency_unavailable','Resposta interna inválida.');}
}
export async function channels(ids){
 const unique=[...new Set(ids)];if(!unique.length)return new Map();
 const d=await call(channelBase,'/internal/realtime/channels',{'X-PriveHub-Realtime-Channel-Key':channelKey},{ids:unique});
 if(!Array.isArray(d.channels))fail(503,'invalid_response','Resposta de canais inválida.');
 return new Map(d.channels.map(c=>[c.id,c]));
}
export async function channel(id){return (await channels([id])).get(id)??null;}
export async function rights(cid,ids){
 const unique=[...new Set(ids)];if(!unique.length)return new Map();
 const d=await call(subscriptionBase,'/internal/realtime/entitlements',{'X-PriveHub-Realtime-Subscription-Key':subscriptionKey},{channelId:cid,accountIds:unique});
 if(!Array.isArray(d.entitlements))fail(503,'invalid_response','Resposta de assinaturas inválida.');
 return new Map(d.entitlements.filter(e=>e.channelId===cid&&unique.includes(e.accountId)).map(e=>[e.accountId,e]));
}
