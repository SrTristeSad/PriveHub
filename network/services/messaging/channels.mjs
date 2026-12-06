import {fail,secretEnv} from '../../shared/http.mjs';
const base=new URL(process.env.CHANNELS_URL??'http://127.0.0.1:8102'),key=secretEnv('MESSAGING_CHANNEL_KEY');
if(base.username||base.password||base.pathname!=='/'||base.search||base.hash||!['http:','https:'].includes(base.protocol)||(base.protocol==='http:'&&!['127.0.0.1','localhost','[::1]'].includes(base.hostname)))throw Error('CHANNELS_URL inválida.');
export async function channels(ids){
 const unique=[...new Set(ids)];if(!unique.length)return new Map();
 let r;try{r=await fetch(new URL('/internal/messaging/channels',base),{method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),headers:{'Content-Type':'application/json','X-PriveHub-Messaging-Channel-Key':key},body:JSON.stringify({ids:unique})});}catch{fail(503,'channels_unavailable','Canais indisponíveis.');}
 if(!r.ok)fail(503,'channels_unavailable','Canais indisponíveis.');
 const d=await r.json();if(!Array.isArray(d.channels))fail(503,'invalid_response','Resposta inválida.');
 return new Map(d.channels.map(c=>[c.id,c]));
}
export async function channel(id){return (await channels([id])).get(id)??null;}
