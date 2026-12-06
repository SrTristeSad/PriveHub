import {adult} from '../../shared/policy.mjs';
const types=Object.freeze({
 MESSAGE_RECEIVED:{source:'MESSAGING',audience:'DIRECT',preference:null,label:'Você recebeu uma nova mensagem'},
 POST_PUBLISHED:{source:'CONTENT',audience:'FOLLOWERS',preference:'posts',label:'Nova publicação disponível'},
 LIVE_STARTED:{source:'REALTIME',audience:'FOLLOWERS',preference:'lives',label:'Uma transmissão começou'},
 CALL_INVITED:{source:'REALTIME',audience:'DIRECT',preference:'calls',label:'Você recebeu um convite de chamada'},
 CALL_ACCEPTED:{source:'REALTIME',audience:'DIRECT',preference:'calls',label:'Seu convite de chamada foi aceito'},
 CALL_DECLINED:{source:'REALTIME',audience:'DIRECT',preference:'calls',label:'Seu convite de chamada foi recusado'},
 CALL_ENDED:{source:'REALTIME',audience:'DIRECT',preference:'calls',label:'Uma chamada foi encerrada'},
 SUBSCRIPTION_STARTED:{source:'SUBSCRIPTION',audience:'DIRECT',preference:null,label:'Assinatura registrada'},
 SUBSCRIPTION_CANCELLED:{source:'SUBSCRIPTION',audience:'DIRECT',preference:null,label:'Cancelamento registrado'},
 SUBSCRIPTION_REVOKED:{source:'SUBSCRIPTION',audience:'DIRECT',preference:null,label:'Assinatura revogada'}
});
export function definition(type){return typeof type==='string'&&Object.hasOwn(types,type)?types[type]:null;}
export function validAudience(source,type,recipientId){const d=definition(type);return Boolean(d&&d.source===source&&(d.audience==='DIRECT'?typeof recipientId==='string'&&recipientId.length>0:recipientId===null));}
export function preferences(p){return {posts:p?.posts==null?true:Boolean(Number(p.posts)),lives:p?.lives==null?true:Boolean(Number(p.lives)),calls:p?.calls==null?true:Boolean(Number(p.calls))};}
export function allowed(a,type,p){const d=definition(type);return adult(a)&&Boolean(d)&&(!d.preference||preferences(p)[d.preference]);}
export function visibleNotice(a,n,now,p){return allowed(a,n.event_type,p)&&n.account_id===a.id&&n.expires_at>now;}
export function noticeView(n){return {id:n.id,type:n.event_type,label:definition(n.event_type)?.label??'Notificação',channelId:n.channel_id,resourceId:n.resource_id,createdAt:n.created_at,expiresAt:n.expires_at,readAt:n.read_at};}
