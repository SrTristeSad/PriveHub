import {randomBytes,scrypt,timingSafeEqual,createHash} from 'node:crypto';
import {promisify} from 'node:util';
import {fail} from '../../shared/http.mjs';
const derive=promisify(scrypt);
const options={N:32768,r:8,p:3,maxmem:64*1024*1024};
export function validatePassword(value){
  if(typeof value!=='string'||Buffer.byteLength(value)<12||Buffer.byteLength(value)>128||value.includes('\0'))fail(400,'invalid_password','Senha de 12 a 128 bytes.');
  return value;
}
export async function hashPassword(value){
  validatePassword(value);const salt=randomBytes(16);
  const key=await derive(value,salt,32,options);
  return 'scrypt-v1:'+salt.toString('hex')+':'+key.toString('hex');
}
export async function verifyPassword(value,encoded){
  if(typeof value!=='string'||Buffer.byteLength(value)>128||typeof encoded!=='string')return false;
  const match=/^scrypt-v1:([a-f0-9]{32}):([a-f0-9]{64})$/.exec(encoded);
  if(!match)return false;
  const actual=await derive(value,Buffer.from(match[1],'hex'),32,options);
  return timingSafeEqual(actual,Buffer.from(match[2],'hex'));
}
export const digest=value=>createHash('sha256').update(value).digest('hex');
export const newToken=()=>randomBytes(32).toString('hex');
