export type Conversation={id:string;channelId:string;channelName?:string|null;peerId:string;role:'owner'|'member';lastSeq:string;readSeq:string;blocked:boolean;createdAt:string;updatedAt:string};
export type Message={id:string;seq:string;conversationId:string;senderId:string;body:string;createdAt:string};
export type MessagePage={items:Message[];hasMore:boolean};
export type ConversationPage={items:Conversation[];nextOffset:number|null};
export function compareSeq(a:string,b:string){return a.length===b.length?(a===b?0:a<b?-1:1):a.length<b.length?-1:1;}
export function unread(c:Conversation){return compareSeq(c.lastSeq,c.readSeq)>0;}
export function textBody(s:string){const v=s.trim();if(!v||v.length>2000||/[\u0000-\u0008\u000b-\u001f\u007f]/.test(v))throw Error('Escreva uma mensagem válida de até 2000 caracteres.');return v;}
export type Intent={body:string;requestId:string};
export function intentFor(previous:Intent|null,body:string,createId:()=>string):Intent{return previous?.body===body?previous:{body,requestId:createId()};}
export function nextBefore(items:Message[]){return items[0]?.seq??null;}
