import {admin} from '../../shared/policy.mjs';
import {fail} from '../../shared/http.mjs';

export async function giftMonitor(db,actor){
 if(!admin(actor))fail(403,'forbidden','Acesso administrativo necessário.');
 const [[r]]=await db.execute(`SELECT CAST(COUNT(*) AS CHAR) AS pending,
 CAST(COUNT(CASE WHEN expires_at<=UTC_TIMESTAMP() THEN 1 END) AS CHAR) AS pastDeadline,
 MIN(created_at) AS oldestCreatedAt,
 DATE_FORMAT(UTC_TIMESTAMP(),'%Y-%m-%d %H:%i:%s') AS asOf
 FROM live_gifts WHERE status='PENDING'`);
 return {mode:'TEST',...r};
}

// A failed lookup leaves the financial outcome unknown. Never initiate a charge.
export function reconciliationWorker({load,lookup,markChecked,onError=()=>{}}){
 let working=false;
 return async function reconcile(){
  if(working)return false;
  working=true;
  try{
   const batch=await load();
   for(let i=0;i<batch.length;i+=2)await Promise.allSettled(batch.slice(i,i+2).map(async r=>{
    try{await lookup(r);}catch{/* Unknown remains pending. */}
    finally{try{await markChecked(r);}catch(e){onError(e);}}
   }));
   return true;
  }catch(e){onError(e);return false;}finally{working=false;}
 };
}
