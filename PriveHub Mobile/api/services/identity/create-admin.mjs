import {randomUUID} from 'node:crypto';
import {poolFromEnv,rows} from '../../shared/db.mjs';
import {email,text} from '../../shared/http.mjs';
import {hashPassword} from './password.mjs';
// Read password from stdin instead of argv or a committed config.
const input=[];for await(const chunk of process.stdin)input.push(chunk);
const password=Buffer.concat(input).toString('utf8').replace(/\r?\n$/,'');
const address=email(process.argv[2]),name=text(process.argv[3],120);
const db=poolFromEnv();
try{await rows(db,"INSERT INTO accounts(id,email,name,password_hash,role) VALUES (?,?,?,?,'ADMIN')",[randomUUID(),address,name,await hashPassword(password)]);console.log('Administrator created.');}
finally{await db.end();}
