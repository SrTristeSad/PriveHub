const route=/^\/v1\/realtime\/rooms\/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})\/chat\/socket$/;
export function socketRoom(path){return typeof path==='string'?route.exec(path)?.[1]??null:null;}
export function authFrame(raw,binary=false){
 if(binary||typeof raw!=='string'||raw.length>256)return null;
 try{const d=JSON.parse(raw);return d&&Object.keys(d).length===2&&d.type==='auth'&&typeof d.token==='string'&&/^[a-f0-9]{64}$/.test(d.token)?d.token:null;}catch{return null;}
}
export function signalFrame(raw,binary=false){
 if(binary||typeof raw!=='string'||raw.length>64)return false;
 try{const d=JSON.parse(raw);return d&&Object.keys(d).length===1&&['ready','changed'].includes(d.type);}catch{return false;}
}
