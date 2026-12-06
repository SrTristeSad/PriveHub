import {secretEnv,fail} from '../../shared/http.mjs';
import {sameGift} from '../../shared/gift-contract.mjs';
const base=new URL(process.env.WALLET_URL??'http://127.0.0.1:8106'),key=secretEnv('WALLET_REALTIME_KEY');
if(base.username||base.password||base.pathname!=='/'||base.search||base.hash||!['http:','https:'].includes(base.protocol)||(base.protocol==='http:'&&!['127.0.0.1','localhost','[::1]'].includes(base.hostname)))throw Error('WALLET_URL inválida.');
export async function walletGift(intent,token=null){
 const action=token?'charge':'status';
 const response=await fetch(new URL('/internal/wallet/gifts/'+action,base),{method:'POST',redirect:'error',signal:AbortSignal.timeout(6000),headers:{'Content-Type':'application/json','X-PriveHub-Wallet-Service':'REALTIME','X-PriveHub-Wallet-Key':key,...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(intent)});
 if(!response.ok)fail(503,'wallet_unavailable','Resultado da carteira indisponível.');
 const d=(await response.json()).gift;
 if(!d||d.mode!=='TEST'||!sameGift(d,intent)||!['PENDING','SETTLED','DECLINED','EXPIRED'].includes(d.status))throw Error('Invalid wallet receipt');
 if(d.status==='SETTLED'){
  if(!Number.isInteger(d.fee)||d.fee<0||!Number.isInteger(d.creatorNet)||d.creatorNet<0||d.fee+d.creatorNet!==intent.amount||typeof d.holdId!=='string'||!/^[a-f0-9-]{36}$/.test(d.holdId))throw Error('Invalid gift settlement');
 }else if(d.fee!==null||d.creatorNet!==null||d.holdId!==null)throw Error('Invalid unsettled gift');
 return d;
}
