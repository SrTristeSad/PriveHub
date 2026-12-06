import {poolFromEnv,rows} from '../../shared/db.mjs';
if(process.env.WALLET_MODE!=='TEST')throw Error('Modo TEST obrigatório.');
const db=poolFromEnv();
try{
  // Read-only, repeatable-read snapshot on a single connection.
  const tx=await db.getConnection();
  let result;
  try{
    await tx.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
    await tx.query('START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY');
    const balances=await rows(tx,"SELECT a.account_key FROM wallet_accounts a LEFT JOIN (SELECT account_key,SUM(delta) total FROM wallet_entries GROUP BY account_key) e ON e.account_key=a.account_key WHERE a.balance<>COALESCE(e.total,0) LIMIT 100");
    const operations=await rows(tx,"SELECT o.id FROM wallet_operations o LEFT JOIN wallet_entries e ON e.operation_id=o.id GROUP BY o.id HAVING COUNT(e.account_key)<2 OR COALESCE(SUM(e.delta),0)<>0 LIMIT 100");
    const holds=await rows(tx,"SELECT h.id FROM wallet_holds h LEFT JOIN wallet_accounts a ON a.account_key=CONCAT('HOLD:',h.id) WHERE a.account_key IS NULL OR a.balance<>CASE WHEN h.status='HELD' THEN h.amount ELSE 0 END LIMIT 100");
    const orphanHolds=await rows(tx,"SELECT a.account_key FROM wallet_accounts a LEFT JOIN wallet_holds h ON a.account_key=CONCAT('HOLD:',h.id) WHERE a.kind='HOLD' AND h.id IS NULL LIMIT 100");
    result={balances,operations,holds,orphanHolds};
    await tx.commit();
  }catch(e){await tx.rollback();throw e;}finally{tx.release();}
  const ok=Object.values(result).every(r=>r.length===0);
  console.log(JSON.stringify({mode:'TEST',ok,...result},null,2));if(!ok)process.exitCode=1;
}finally{await db.end();}
