// Read-only reporting. Wallet, not Realtime, is authoritative for settlements.
import {adult,admin} from '../../shared/policy.mjs';
import {fail} from '../../shared/http.mjs';

export function reportQuery(actor,adminView,params){
 if(adminView?!admin(actor):!adult(actor))fail(403,'forbidden','Acesso não permitido.');
 const raw=params.get('offset')??'0';
 if(!/^\d{1,6}$/.test(raw)||Number(raw)>100000||params.getAll('offset').length>1||params.getAll('status').length>1)fail(400,'invalid_page','Paginação inválida.');
 const status=params.get('status')??'';
 if(status&&(!adminView||!['PENDING','SETTLED','DECLINED','EXPIRED'].includes(status)))fail(400,'invalid_status','Situação inválida.');
 const offset=Number(raw);
 return {offset,where:adminView?(status?' WHERE status=?':''):" WHERE creator_id=? AND status='SETTLED'",args:adminView?(status?[status]:[]):[actor.id]};
}
export function reportItem(r,adminView){
 return {referenceId:r.reference_id,status:r.status,amount:Number(r.amount),fee:r.fee===null?null:Number(r.fee),creatorNet:r.creator_net===null?null:Number(r.creator_net),createdAt:r.created_at,closedAt:r.closed_at,...(adminView?{payerId:r.payer_id,creatorId:r.creator_id,expiresAt:r.expires_at,reason:r.reason}:{}),mode:'TEST'};
}
export async function giftReport(db,actor,adminView,params){
 const {offset,where,args}=reportQuery(actor,adminView,params);
 const [list]=await db.execute('SELECT reference_id,payer_id,creator_id,amount,status,fee,creator_net,reason,created_at,closed_at,expires_at FROM wallet_live_gifts'+where+' ORDER BY created_at DESC,reference_id DESC LIMIT 31 OFFSET '+offset,args);
 return {mode:'TEST',items:list.slice(0,30).map(r=>reportItem(r,adminView)),nextOffset:list.length>30?offset+30:null};
}
