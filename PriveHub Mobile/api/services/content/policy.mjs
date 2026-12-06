import {adult,creator,admin} from '../../shared/policy.mjs';
export const validLevel=n=>Number.isInteger(n)&&n>=1&&n<=10;
export function liveChannel(c){return c?.status==='ACTIVE'&&c.creatorVerified===true;}
export function manage(a,c){return creator(a)&&liveChannel(c)&&a.id===c.ownerId;}
export function viewPost(a,c,p,entitlement=null){
  if(!adult(a)||!liveChannel(c)||p?.channel_id!==c.id||p.status!=='PUBLISHED')return false;
  if(p.visibility==='FREE'||p.visibility==='PROMOTIONAL')return true;
  return p.visibility==='EXCLUSIVE'&&validLevel(p.minimum_level)&&entitlement?.active===true&&entitlement.accountId===a.id&&entitlement.channelId===c.id&&validLevel(entitlement.level)&&entitlement.level>=p.minimum_level;
}
export function inspectPost(a,c,p){return admin(a)||Boolean(p&&c&&p.channel_id===c.id&&manage(a,c));}
export function canEdit(status){return ['DRAFT','REJECTED','ARCHIVED'].includes(status);}
export function canSubmit(p,c){
  return liveChannel(c)&&canEdit(p.status)&&Number(p.rights_confirmed)===1&&typeof p.consent_reference==='string'&&p.consent_reference.length>0&&(p.visibility!=='EXCLUSIVE'||c.activeLevels.includes(Number(p.minimum_level)));
}
export function canModerate(a,c,p,decision){
  if(!admin(a)||a.id===c?.ownerId||!p)return false;
  if(decision==='APPROVE')return p.status==='PENDING'&&liveChannel(c)&&Number(p.rights_confirmed)===1&&Boolean(p.consent_reference)&&(p.visibility!=='EXCLUSIVE'||c.activeLevels.includes(Number(p.minimum_level)));
  if(decision==='REJECT')return p.status==='PENDING';
  if(decision==='REMOVE')return p.status!=='REMOVED';
  return false;
}

export function mediaAccess(a,c,p,action,attached=false,entitlement=null){
  if(!p)return false;
  const owner=p.channel_id===c?.id&&manage(a,c);
  if(action==='UPLOAD')return owner&&canEdit(p.status);
  if(action==='LIST')return owner&&p.status!=='REMOVED';
  if(action==='VIEW')return attached===true&&(admin(a)||p.status!=='REMOVED'&&(owner||viewPost(a,c,p,entitlement)));
  return false;
}
