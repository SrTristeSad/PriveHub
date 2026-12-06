import {poolFromEnv,migrate} from '../../shared/db.mjs';
if(process.env.WALLET_MODE!=='TEST')throw Error('A carteira atual só suporta ambiente TEST.');
const db=poolFromEnv();
try{await migrate(db,new URL('./schema.sql',import.meta.url));console.log('Wallet test schema ready.');}finally{await db.end();}
