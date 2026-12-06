import {poolFromEnv,migrate} from '../../shared/db.mjs';
const db=poolFromEnv();try{await migrate(db,new URL('./schema.sql',import.meta.url));console.log('Notifications schema ready.');}finally{await db.end();}
