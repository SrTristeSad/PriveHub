import {adult,creator,admin} from '../../shared/policy.mjs';
export function activeChannel(c){return c?.status==='ACTIVE'&&c.creatorVerified===true;}
export function owner(a,c){return creator(a)&&activeChannel(c)&&a.id===c.ownerId;}
export function levelAllowed(a,c,level,right){
 if(!adult(a)||!activeChannel(c)||!Number.isInteger(level)||level<0||level>10)return false;
 if(level===0)return true;
 return right?.active===true&&right.accountId===a.id&&right.channelId===c.id&&Number.isInteger(right.level)&&right.level>=level&&right.level<=10;
}
export function canInvite(a,c,p,kind,right,blocked){
 return !blocked&&a?.id!==c?.ownerId&&Number(p?.available)===1&&(kind==='AUDIO'&&Number(p?.allow_audio)===1||kind==='VIDEO'&&Number(p?.allow_video)===1)&&levelAllowed(a,c,Number(p.minimum_level),right);
}
export function current(r,now){return r?.status==='ACTIVE'&&r.expires_at>now;}
export function invited(r,now){return r?.status==='INVITED'&&r.expires_at>now;}
export function canJoin(a,c,r,now,right,blocked=false){
 if(!adult(a)||!activeChannel(c)||c.id!==r?.channel_id||c.ownerId!==r.host_id||!current(r,now)||blocked)return false;
 if(a.id===r.host_id)return owner(a,c);
 if(r.kind!=='LIVE'&&a.id!==r.guest_id)return false;
 return levelAllowed(a,c,Number(r.minimum_level),right);
}
export function canEnd(a,r){return admin(a)||adult(a)&&(a.id===r?.host_id||r?.kind!=='LIVE'&&a.id===r?.guest_id);}
export function grant(r,accountId,sources){
 const publish=r.kind!=='LIVE'||r.host_id===accountId;
 return {room:r.livekit_name,roomJoin:true,roomCreate:false,roomAdmin:false,roomRecord:false,roomList:false,canSubscribe:true,canPublish:publish,canPublishData:false,canUpdateOwnMetadata:false,...(publish?{canPublishSources:r.kind==='AUDIO'?[sources.MICROPHONE]:[sources.CAMERA,sources.MICROPHONE]}:{})};
}
