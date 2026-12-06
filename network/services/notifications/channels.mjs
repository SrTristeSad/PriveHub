import {fail,secretEnv} from '../../shared/http.mjs';
const base=new URL(process.env.CHANNELS_URL??'http://127.0.0.1:8102'),key=secretEnv('NOTIFICATION_CHANNEL_KEY');
if(base.username||base.password||base.pathname!=='/'||base.search||base.hash||!['http:','https:'].includes(base.protocol)||(base.protocol==='http:'&&!['127.0.0.1','localhost','[::1]'].includes(base.hostname)))throw Error('CHANNELS_URL inválida.');
export async function followerPage(channelId,cursor){
 let r;try{r=await fetch(new URL('/internal/notifications/followers',base),{method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),headers:{'Content-Type':'application/json','X-PriveHub-Notification-Channel-Key':key},body:JSON.stringify({channelId,cursor})});}
 catch{fail(503,'channels_unavailable','Serviço de canais indisponível.');}
 if(!r.ok)fail(503,'channels_unavailable','Serviço de canais indisponível.');
 const d=await r.json();if(!Array.isArray(d.ids)||d.ids.length>50||typeof d.done!=='boolean'||typeof d.cursor!=='string'||!d.done&&d.cursor<=cursor)throw Error('Resposta inválida.');
 return d;
}
