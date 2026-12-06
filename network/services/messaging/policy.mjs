import {adult,creator} from '../../shared/policy.mjs';
import {fail} from '../../shared/http.mjs';
export function activeChannel(c){return c?.status==='ACTIVE'&&c.creatorVerified===true;}
export function owns(a,c){return creator(a)&&activeChannel(c)&&a.id===c.ownerId;}
export function participant(a,c){return adult(a)&&Boolean(c)&&(a.id===c.owner_id||a.id===c.member_id);}
export function accessible(a,c,ch){return participant(a,c)&&activeChannel(ch)&&ch.id===c.channel_id&&ch.ownerId===c.owner_id;}
export function canCreate(a,ch,enabled,blocked){return adult(a)&&activeChannel(ch)&&a.id!==ch.ownerId&&enabled===true&&!blocked;}
export function canSend(a,c,ch,peer,blocked){return accessible(a,c,ch)&&adult(peer)&&peer.id===other(a,c)&&!blocked;}
export function other(a,c){return a.id===c.owner_id?c.member_id:c.owner_id;}
export function canReport(a,c,m){return participant(a,c)&&m?.conversation_id===c.id&&m.sender_id===other(a,c);}
export function messageText(value,max=2000,required=true){
 if(typeof value!=='string')fail(400,'invalid_text','Texto inválido.');
 const s=value.trim();
 if((required&&!s)||s.length>max||/[\u0000-\u0008\u000b-\u001f\u007f]/.test(s))fail(400,'invalid_text','Texto inválido.');
 return s;
}
export function cursor(v){if(typeof v!=='string'||!/^(0|[1-9]\d{0,19})$/.test(v)||BigInt(v)>18446744073709551615n)fail(400,'invalid_cursor','Cursor inválido.');return v;}
export function pair(a,b){if(a===b)fail(400,'invalid_peer','Conta inválida.');return [a,b].sort();}
export function messageView(m){return {id:m.id,seq:String(m.seq_text),conversationId:m.conversation_id,senderId:m.sender_id,body:m.body_text,createdAt:m.created_at};}
export function conversationView(c,a,blocked){return {id:c.id,channelId:c.channel_id,peerId:other(a,c),role:a.id===c.owner_id?'owner':'member',lastSeq:String(c.last_seq_text),readSeq:String(a.id===c.owner_id?c.owner_read_text:c.member_read_text),blocked,createdAt:c.created_at,updatedAt:c.updated_at};}
