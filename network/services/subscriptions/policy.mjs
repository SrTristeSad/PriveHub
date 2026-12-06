import {adult,admin,creator} from '../../shared/policy.mjs';
export function eligiblePlan(a,c,p){
  return adult(a)&&c?.status==='ACTIVE'&&c.creatorVerified===true&&c.ownerId!==a.id&&p?.channelId===c.id&&p.status==='ACTIVE'&&p.currency==='BRL'&&Number.isInteger(p.level)&&p.level>=1&&p.level<=10&&Number.isInteger(p.priceCents)&&p.priceCents>=0;
}
export function freeEligible(a,c,p){return eligiblePlan(a,c,p)&&p.priceCents===0;}
export function grantEligible(actor,target,c,p){return admin(actor)&&actor.id!==target?.id&&actor.id!==c?.ownerId&&eligiblePlan(target,c,p);}
export function canListChannel(a,c){return creator(a)&&c?.status==='ACTIVE'&&c.creatorVerified===true&&c.ownerId===a.id;}
export function effective(row,now){
  if(!row||row.status!=='ACTIVE'||typeof row.starts_at!=='string'||typeof row.expires_at!=='string'||!Number.isInteger(Number(row.level_rank))||Number(row.level_rank)<1||Number(row.level_rank)>10)return false;
  return row.starts_at<=now&&row.expires_at>now;
}
export function entitlement(row,accountId,channelId,now){
  if(!effective(row,now)||row.account_id!==accountId||row.channel_id!==channelId)return null;
  return {active:true,accountId,channelId,level:Number(row.level_rank),expiresAt:row.expires_at};
}
export function effectiveStatus(row,now){return effective(row,now)?'ACTIVE':row.status==='ACTIVE'?'EXPIRED':row.status;}
