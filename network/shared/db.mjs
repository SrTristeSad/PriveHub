import mysql from 'mysql2/promise';
import { readFile } from 'node:fs/promises';
export function poolFromEnv(){
  for(const k of ['DB_HOST','DB_NAME','DB_USER','DB_PASSWORD'])if(!process.env[k])throw new Error('Variável ausente: '+k);
  if(process.env.DB_PASSWORD==='CHANGE_ME')throw new Error('Defina uma senha SQL própria.');
  const port=Number(process.env.DB_PORT??3306);if(!Number.isInteger(port)||port<1||port>65535)throw new Error('Porta SQL inválida.');
  if(process.env.DB_USER.toLowerCase()==='root')throw new Error('Use um usuário SQL dedicado.');
  return mysql.createPool({host:process.env.DB_HOST,port,database:process.env.DB_NAME,user:process.env.DB_USER,password:process.env.DB_PASSWORD,connectionLimit:8,queueLimit:40,connectTimeout:5000,charset:'utf8mb4',timezone:'Z',dateStrings:true,multipleStatements:false});
}
export async function rows(db,sql,args=[]){const [r]=await db.execute(sql,args);return r;}
export async function one(db,sql,args=[]){return (await rows(db,sql,args))[0]??null;}
export async function transaction(pool,fn){
  const db=await pool.getConnection();
  try{await db.beginTransaction();const result=await fn(db);await db.commit();return result;}
  catch(e){await db.rollback();throw e;}finally{db.release();}
}
export async function migrate(pool,location){
  const sql=await readFile(location,'utf8');
  for(const statement of sql.split(';'))if(statement.trim())await pool.query(statement);
}
