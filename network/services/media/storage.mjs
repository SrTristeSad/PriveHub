import {mkdir,realpath,lstat,open,unlink} from 'node:fs/promises';
import {constants} from 'node:fs';
import {resolve,join} from 'node:path';
import {randomBytes,createHash} from 'node:crypto';
import {fail} from '../../shared/http.mjs';
import {detectMime,MIME_TYPES} from './format.mjs';

export function numericEnv(name,fallback,min,max){
  const n=Number(process.env[name]??fallback);
  if(!Number.isSafeInteger(n)||n<min||n>max)throw new Error('Configuração inválida: '+name);
  return n;
}
export async function initStorage(){
  const configured=resolve(process.env.MEDIA_ROOT??'./private-storage');
  await mkdir(configured,{recursive:true,mode:0o700});
  const info=await lstat(configured),root=await realpath(configured);
  if(!info.isDirectory()||info.isSymbolicLink()||root!==configured)throw new Error('MEDIA_ROOT precisa ser uma pasta real, sem links simbólicos.');
  if(process.platform!=='win32'&&(info.mode&0o077)!==0)throw new Error('Proteja MEDIA_ROOT com permissões 0700.');
  return root;
}
function safePath(root,key){
  if(!/^[a-f0-9]{64}$/.test(key))throw new Error('Chave inválida.');
  return join(root,key);
}
export async function removeFile(root,key){await unlink(safePath(root,key)).catch(e=>{if(e.code!=='ENOENT')throw e;});}
export function uploadHeaders(req,max){
  const length=req.headers['content-length'];
  if(req.headers['transfer-encoding']||typeof length!=='string'||!/^[0-9]{1,16}$/.test(length))fail(411,'length_required','Informe Content-Length do arquivo.');
  const size=Number(length);
  if(!Number.isSafeInteger(size)||size<1)fail(400,'invalid_size','Tamanho inválido.');
  if(max>0&&size>max)fail(413,'file_too_large','Limite da hospedagem excedido.');
  const mime=req.headers['content-type'];
  if(!MIME_TYPES.includes(mime)||req.headers['content-encoding'])fail(415,'invalid_format','Formato de mídia não aceito.');
  return {size,mime};
}
export async function saveFile(req,root,expected){
  const key=randomBytes(32).toString('hex'),path=safePath(root,key);
  let handle,created=false,received=0,header=Buffer.alloc(0);
  const hash=createHash('sha256');
  try{
    handle=await open(path,'wx',0o600);created=true;
    for await(const chunk of req){
      received+=chunk.length;
      if(received>expected.size)fail(400,'invalid_size','Tamanho recebido não corresponde ao declarado.');
      if(header.length<4096)header=Buffer.concat([header,chunk.subarray(0,4096-header.length)]);
      hash.update(chunk);
      let offset=0;
      while(offset<chunk.length){
        const {bytesWritten}=await handle.write(chunk,offset,chunk.length-offset,null);
        if(bytesWritten<1)throw Error('Falha de gravação.');
        offset+=bytesWritten;
      }
    }
    if(received!==expected.size)fail(400,'incomplete_upload','Envio incompleto.');
    const mime=detectMime(header);
    if(mime!==expected.mime)fail(415,'invalid_format','Cabeçalho do arquivo incompatível com o formato declarado.');
    await handle.sync();await handle.close();handle=null;
    return {key,size:received,mime,sha256:hash.digest('hex')};
  }catch(e){
    if(handle)await handle.close().catch(()=>{});
    if(created)await removeFile(root,key).catch(()=>{});
    throw e;
  }
}
export async function openFile(root,m){
  const path=safePath(root,m.storage_key);
  let f;
  try{
    const before=await lstat(path);
    if(!before.isFile()||before.isSymbolicLink()||await realpath(path)!==path)throw Error();
    f=await open(path,constants.O_RDONLY|(constants.O_NOFOLLOW??0));
    const stat=await f.stat();
    if(!stat.isFile()||stat.ino!==before.ino||stat.dev!==before.dev||stat.size!==Number(m.size_bytes)||!Number.isSafeInteger(stat.size)||stat.size<1)throw Error();
    return {file:f,size:stat.size};
  }catch{if(f)await f.close().catch(()=>{});fail(404,'not_found','Mídia indisponível.');}
}
