import http from 'node:http';
import { timingSafeEqual, randomUUID } from 'node:crypto';

export class HttpError extends Error {
  constructor(status, code, message) { super(message); this.status=status; this.code=code; }
}
export function fail(status,code,message){throw new HttpError(status,code,message);}
export function json(res,status,data){
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});
  res.end(JSON.stringify(data));
}
export function text(value,max,required=true){
  if(typeof value!=='string')fail(400,'invalid_field','Campo inválido.');
  const s=value.trim();
  if((required&&!s)||s.length>max||/[\u0000-\u001f\u007f]/.test(s))fail(400,'invalid_field','Campo inválido.');
  return s;
}
export function email(value){
  const s=text(value,254).toLowerCase();
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s))fail(400,'invalid_email','E-mail inválido.');
  return s;
}
export function uuid(value){
  if(typeof value!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value))fail(400,'invalid_id','Identificador inválido.');
  return value.toLowerCase();
}
export function bearer(req){
  const m=/^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization??'');
  if(!m)fail(401,'unauthorized','Sessão inválida.');
  return m[1];
}
export function equalSecret(a,b){
  if(typeof a!=='string'||typeof b!=='string')return false;
  const x=Buffer.from(a),y=Buffer.from(b);
  return x.length===y.length&&timingSafeEqual(x,y);
}
export function secretEnv(name){
  const value=process.env[name];
  if(!value||!/^[a-f0-9]{64}$/i.test(value))throw new Error(name+' deve ser um segredo aleatório hexadecimal de 64 caracteres.');
  return value;
}
export function portEnv(name,fallback){
  const p=Number(process.env[name]??fallback);
  if(!Number.isInteger(p)||p<1||p>65535)throw new Error('Porta inválida: '+name);
  return p;
}
export async function body(req){
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']??''))fail(415,'unsupported_media_type','Use application/json.');
  const max=32768;
  if(Number(req.headers['content-length']??0)>max)fail(413,'body_too_large','Corpo muito grande.');
  const chunks=[];let size=0;
  for await(const chunk of req){size+=chunk.length;if(size>max)fail(413,'body_too_large','Corpo muito grande.');chunks.push(chunk);}
  let parsed;try{parsed=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{fail(400,'invalid_json','JSON inválido.');}
  if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))fail(400,'invalid_json','Objeto JSON necessário.');
  return parsed;
}
export function server(handler,port,host='127.0.0.1',options={}){
  const s=http.createServer({requestTimeout:15000,headersTimeout:10000,maxHeaderSize:8192,...options},async(req,res)=>{
    const requestId=randomUUID();res.setHeader('X-Request-Id',requestId);
    try{
      if(!req.url?.startsWith('/')||req.url.startsWith('//'))fail(400,'invalid_path','Caminho inválido.');
      const url=new URL(req.url,'http://internal.invalid');
      await handler(req,res,url);
    }catch(e){
      if(res.headersSent){res.destroy();return;}
      if(e instanceof HttpError){if(e.status===413)res.setHeader('Connection','close');json(res,e.status,{error:e.code,message:e.message,requestId});}
      else{console.error(JSON.stringify({requestId,error:e?.code??e?.name??'unknown'}));json(res,500,{error:'internal_error',message:'Falha interna.',requestId});}
    }
  });
  s.listen(port,host,()=>console.log('Listening on '+host+':'+port));
  return s;
}
