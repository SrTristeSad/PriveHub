import {poolFromEnv,one} from '../shared/db.mjs';
const db=poolFromEnv();
try{await one(db,'SELECT 1 AS ok');console.log('SQL_OK');}
catch(e){console.error('SQL_FAIL',e.code??e.name);process.exitCode=1;}
finally{await db.end();}
