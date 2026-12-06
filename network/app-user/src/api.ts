import type {Account} from './types';
const raw=process.env.EXPO_PUBLIC_API_URL??'';
export function gatewayUrl(){
 const u=new URL(raw);
 if(u.username||u.password||u.search||u.hash||u.pathname!=='/')throw Error('Configure apenas a origem do Gateway.');
 const local=['127.0.0.1','localhost','10.0.2.2'].includes(u.hostname);
 if(u.protocol!=='https:'&&!(__DEV__&&u.protocol==='http:'&&local))throw Error('HTTPS obrigatório fora de testes locais.');
 return u.origin;
}
export class ApiError extends Error{constructor(public status:number,message:string){super(message);}}
export type Api=<T>(path:string,method?:'GET'|'POST'|'PATCH'|'DELETE',data?:unknown)=>Promise<T>;
export function apiClient(token:string|null,onUnauthorized:()=>void=()=>{}):Api{
 return async <T>(path:string,method:'GET'|'POST'|'PATCH'|'DELETE'='GET',data?:unknown):Promise<T>=>{
  if(!/^\/v1\/[a-z]+(?:\/|$|\?)/.test(path)||path.includes('\\')||path.split('?')[0].includes('%')||path.split('?')[0].split('/').some(x=>x==='..'||x==='.'))throw Error('Rota inválida.');
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
  try{
   const response=await fetch(gatewayUrl()+path,{method,redirect:'error',signal:controller.signal,headers:{Accept:'application/json',...(token?{Authorization:'Bearer '+token}:{}),...(data!==undefined?{'Content-Type':'application/json'}:{})},...(data!==undefined?{body:JSON.stringify(data)}:{})});
   if(response.status===401&&token)onUnauthorized();
   let result;try{result=await response.json();}catch{throw new ApiError(response.status,'Resposta inválida do servidor.');}
   if(!response.ok)throw new ApiError(response.status,typeof result.message==='string'?result.message:'Operação não concluída.');
   return result as T;
  }finally{clearTimeout(timer);}
 };
}
export async function login(email:string,password:string){
 const d=await apiClient(null)<{token:string;account:Account}>('/v1/identity/login','POST',{email,password});
 if(!/^[a-f0-9]{64}$/.test(d.token)||!d.account||d.account.role!=='USER'||d.account.status!=='ACTIVE'){
  if(/^[a-f0-9]{64}$/.test(d.token))await apiClient(d.token)('/v1/identity/logout','POST').catch(()=>{});
  throw Error('Conta de usuário ativa necessária.');
 }
 return d;
}
export function eligible(a:Account){return a.status==='ACTIVE'&&a.role==='USER'&&a.ageStatus==='VERIFIED';}
export function errorText(e:unknown){return e instanceof Error?e.message:'Falha inesperada.';}
export function uuid(v:string){if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v))throw Error('Identificador inválido.');return v;}
