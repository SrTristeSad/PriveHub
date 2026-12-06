import {fail,secretEnv} from '../../shared/http.mjs';
const key=secretEnv('CONTENT_KEY');
const base=new URL(process.env.CHANNELS_URL??'http://127.0.0.1:8102');
if(base.username||base.password||base.pathname!=='/'||base.search||base.hash||!['http:','https:'].includes(base.protocol)||(base.protocol==='http:'&&!['127.0.0.1','localhost','[::1]'].includes(base.hostname)))throw new Error('CHANNELS_URL precisa usar loopback HTTP ou HTTPS.');
export async function channels(ids){
  const unique=[...new Set(ids)];if(!unique.length)return new Map();
  let response;
  try{response=await fetch(new URL('/internal/content/channels',base),{method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),headers:{'Content-Type':'application/json','X-PriveHub-Content-Key':key},body:JSON.stringify({ids:unique})});}
  catch{fail(503,'channels_unavailable','Serviço de canais indisponível.');}
  if(!response.ok)fail(503,'channels_unavailable','Serviço de canais indisponível.');
  try{const result=await response.json();if(!Array.isArray(result.channels))throw Error();return new Map(result.channels.map(c=>[c.id,c]));}
  catch{fail(503,'channels_unavailable','Resposta de canais inválida.');}
}
export async function channel(id){return (await channels([id])).get(id)??null;}
