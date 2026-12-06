import {createHash} from 'node:crypto';
import {canJoin,owner} from './policy.mjs';
import {fail} from '../../shared/http.mjs';
export function chatAccess(a,c,r,now,right,admitted){return r?.kind==='LIVE'&&admitted===true&&canJoin(a,c,r,now,right);}
export function chatHost(a,c,r){return r?.kind==='LIVE'&&r.host_id===a?.id&&owner(a,c);}
export function canWrite(access,host,enabled,muted){return access&&(host||enabled&&!muted);}
export function chatText(v,max=500,required=true){
 if(typeof v!=='string')fail(400,'invalid_text','Texto inválido.');
 const s=v.trim();if((required&&!s)||s.length>max||/[\u0000-\u001f\u007f]/.test(s))fail(400,'invalid_text','Texto inválido.');
 return s;
}
export function label(room,account){return account===room.host_id?'Criador':'Participante '+createHash('sha256').update(room.id+':'+account).digest('hex').slice(0,10);}
export function messageView(m,r,a){return {id:m.id,seq:String(m.seq_text),sender:label(r,m.sender_id),own:m.sender_id===a.id,host:m.sender_id===r.host_id,body:m.removed_at?null:m.body_text,removed:Boolean(m.removed_at),createdAt:m.created_at};}
export function historyCursor(v){if(typeof v!=='string'||!/^[1-9]\d{0,19}$/.test(v)||BigInt(v)>18446744073709551615n)fail(400,'invalid_cursor','Cursor inválido.');return v;}
