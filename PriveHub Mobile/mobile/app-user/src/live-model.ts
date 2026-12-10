export type LiveComment={id:string;seq:string;sender:string;own:boolean;host:boolean;body:string|null;removed:boolean;createdAt:string};
export type OverlayComment={comment:LiveComment;until:number};
export const VISIBLE_MS=8000,MAX_VISIBLE=4;
export function allowFollow(mode:string,minimumLevel:unknown){return mode==='WATCH'&&minimumLevel===0;}
export function compareSeq(a:string,b:string){return a.length===b.length?(a===b?0:a<b?-1:1):a.length<b.length?-1:1;}
export function sqlTime(value:string){return /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(value)?Date.parse(value.replace(' ','T')+'Z'):NaN;}
export function overlay(previous:OverlayComment[],items:LiveComment[],high:string|null,serverTime:string,now:number){
 const live=items.filter(m=>!m.removed&&m.body!==null),map=new Map(live.map(m=>[m.id,m]));
 const existing=previous.filter(x=>x.until>now&&map.has(x.comment.id)).map(x=>({...x,comment:map.get(x.comment.id)!}));
 const current=sqlTime(serverTime);
 const added=live.filter(m=>high===null?Number.isFinite(current)&&current-sqlTime(m.createdAt)>=0&&current-sqlTime(m.createdAt)<VISIBLE_MS:compareSeq(m.seq,high)>0)
 .filter(m=>!existing.some(x=>x.comment.id===m.id)).map(m=>({comment:m,until:now+Math.max(0,high===null?VISIBLE_MS-(current-sqlTime(m.createdAt)):VISIBLE_MS)}));
 const last=items.at(-1)?.seq;
 return {items:[...existing,...added].slice(-MAX_VISIBLE),high:last&&(high===null||compareSeq(last,high)>0)?last:high};
}
export function opacity(until:number,now:number){return Math.max(0,Math.min(1,(until-now)/2000));}
