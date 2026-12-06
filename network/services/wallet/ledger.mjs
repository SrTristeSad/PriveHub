import {randomUUID,createHash} from 'node:crypto';
import {one,rows,transaction} from '../../shared/db.mjs';
import {fail} from '../../shared/http.mjs';
import {accountKind,nextBalance,postings} from './policy.mjs';
export const payloadHash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
export async function existing(tx,scope,requestId,kind,hash){
  const op=await one(tx,'SELECT * FROM wallet_operations WHERE scope=? AND request_id=?',[scope,requestId]);
  if(!op)return null;
  if(op.kind!==kind||op.payload_hash!==hash)fail(409,'request_reused','Identificador já usado com outros dados.');
  return op;
}
export async function post(tx,{scope,requestId,kind,hash,referenceId=null,reason,entries}){
  const list=postings(entries);
  const id=randomUUID();
  // Unique request lock is acquired before wallet accounts; any failure rolls back all writes.
  await rows(tx,'INSERT INTO wallet_operations(id,scope,request_id,kind,payload_hash,reference_id,reason) VALUES (?,?,?,?,?,?,?)',[id,scope,requestId,kind,hash,referenceId,reason]);
  for(const [key] of list)await rows(tx,'INSERT INTO wallet_accounts(account_key,kind) VALUES (?,?) ON DUPLICATE KEY UPDATE account_key=account_key',[key,accountKind(key)]);
  for(const [key,delta] of list){
    const current=await one(tx,'SELECT * FROM wallet_accounts WHERE account_key=? FOR UPDATE',[key]);
    const balance=nextBalance(key,current.balance,delta);
    await rows(tx,'UPDATE wallet_accounts SET balance=? WHERE account_key=?',[balance,key]);
    await rows(tx,'INSERT INTO wallet_entries(operation_id,account_key,delta) VALUES (?,?,?)',[id,key,delta]);
  }
  return {id,scope,request_id:requestId,kind,reference_id:referenceId};
}
export async function transact(pool,fn){
  for(let n=0;n<3;n++){
    try{return await transaction(pool,fn);}
    catch(e){if(n===2||!['ER_LOCK_DEADLOCK','ER_LOCK_WAIT_TIMEOUT','ER_DUP_ENTRY'].includes(e.code))throw e;}
  }
}
