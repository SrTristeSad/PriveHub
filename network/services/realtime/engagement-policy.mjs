import {fail} from '../../shared/http.mjs';
const gifts=Object.freeze([
 Object.freeze({id:'rose',name:'Rosa',symbol:'🌹',credits:5}),
 Object.freeze({id:'star',name:'Estrela',symbol:'⭐',credits:15}),
 Object.freeze({id:'heart',name:'Coração',symbol:'💖',credits:30}),
 Object.freeze({id:'crown',name:'Coroa',symbol:'👑',credits:100})
]);
export function catalog(){return {mode:'TEST',purchaseEnabled:true,items:gifts};}
export function canReact(access,host,enabled,muted){return access===true&&!host&&enabled===true&&!muted;}
export function reactionKind(v){if(v!=='HEART')fail(400,'invalid_reaction','Reação inválida.');return v;}

export function giftItem(id){const item=gifts.find(g=>g.id===id);if(!item)fail(400,'invalid_gift','Presente inválido.');return item;}
