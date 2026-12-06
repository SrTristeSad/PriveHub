const uuid='[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}';
const get=[
 '/identity/admin/accounts','/identity/admin/reviews','/channels/admin','/content/admin/posts','/content/admin/review','/content/admin/reports','/subscriptions/admin','/wallet/admin/operations','/wallet/admin/holds','/wallet/admin/gifts','/wallet/admin/gifts/summary','/realtime/admin/gifts/monitor','/realtime/admin/rooms','/realtime/admin/reports','/realtime/admin/chat-reports','/notifications/admin/queue','/messaging/admin/reports'
];
const getId=['/identity/admin/accounts/','/channels/','/content/posts/','/wallet/admin/operations/','/realtime/rooms/'];
const post=[
 '/subscriptions/admin/grant','/wallet/admin/issue','/wallet/admin/burn'
];
const postId=[
 ['/identity/admin/accounts/','/review'],['/channels/','/moderation'],['/content/posts/','/moderation'],['/content/admin/reports/','/resolve'],['/subscriptions/admin/','/revoke'],['/realtime/rooms/','/end'],['/messaging/admin/reports/','/resolve'],['/realtime/admin/chat-reports/','/resolve']
];
export function allowedRoute(method,path){
 if(method==='GET')return get.includes(path)||getId.some(prefix=>new RegExp('^'+prefix+uuid+'$').test(path));
 if(method==='POST')return post.includes(path)||postId.some(([prefix,suffix])=>new RegExp('^'+prefix+uuid+suffix+'$').test(path));
 return false;
}
export function validAdmin(a){return a?.role==='ADMIN'&&a.status==='ACTIVE';}
export function validOrigin(origin,host,expected){return origin===expected.origin&&host===expected.host;}
export function cookieId(header){
 if(typeof header!=='string')return null;
 const values=header.split(';').map(x=>x.trim()).filter(x=>x.startsWith('ph_admin='));
 return values.length===1&&/^ph_admin=[a-f0-9]{64}$/.test(values[0])?values[0].slice(9):null;
}
export function safeQuery(query){
 const allowed=new Set(['offset','q','status','channelId']);
 return [...query.keys()].every(k=>allowed.has(k)&&query.getAll(k).length===1);
}
