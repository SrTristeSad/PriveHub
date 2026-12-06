import {admin} from '../../shared/policy.mjs';
import {fail} from '../../shared/http.mjs';

// SQL sums may exceed JS's safe integer range. Keep exact decimal strings.
export async function giftSummary(db,actor){
 if(!admin(actor))fail(403,'forbidden','Acesso administrativo necessário.');
 const [[r]]=await db.execute(`SELECT
 CAST(COUNT(CASE WHEN status='SETTLED' THEN 1 END) AS CHAR) AS settled,
 CAST(COUNT(CASE WHEN status='PENDING' THEN 1 END) AS CHAR) AS pending,
 CAST(COUNT(CASE WHEN status='DECLINED' THEN 1 END) AS CHAR) AS declined,
 CAST(COUNT(CASE WHEN status='EXPIRED' THEN 1 END) AS CHAR) AS expired,
 CAST(COALESCE(SUM(CASE WHEN status='SETTLED' THEN amount END),0) AS CHAR) AS gross,
 CAST(COALESCE(SUM(CASE WHEN status='SETTLED' THEN fee END),0) AS CHAR) AS commission,
 CAST(COALESCE(SUM(CASE WHEN status='SETTLED' THEN creator_net END),0) AS CHAR) AS creatorNet,
 DATE_FORMAT(UTC_TIMESTAMP(),'%Y-%m-%d %H:%i:%s') AS asOf
 FROM wallet_live_gifts`);
 return {mode:'TEST',period:'ALL_TIME',...r};
}
