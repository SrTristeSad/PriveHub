import {AccessToken,RoomServiceClient,TrackSource} from 'livekit-server-sdk';
import {fail} from '../../shared/http.mjs';
import {grant} from './policy.mjs';
const host=new URL(process.env.LIVEKIT_URL??'http://127.0.0.1:7880');
const publicUrl=new URL(process.env.LIVEKIT_PUBLIC_URL??'ws://127.0.0.1:7880');
function valid(u,secure,insecure){return !u.username&&!u.password&&u.pathname==='/'&&!u.search&&!u.hash&&(u.protocol===secure||u.protocol===insecure&&['127.0.0.1','localhost','[::1]'].includes(u.hostname));}
if(!valid(host,'https:','http:')||!valid(publicUrl,'wss:','ws:'))throw Error('Configure HTTPS/WSS para LiveKit remoto.');
const key=process.env.LIVEKIT_API_KEY,secret=process.env.LIVEKIT_API_SECRET;
if(!key||key==='CHANGE_ME'||!secret||secret==='CHANGE_ME'||secret.length<32)throw Error('Credenciais privadas LiveKit obrigatórias.');
if(process.env.LIVEKIT_AUTOCREATE_DISABLED!=='true')throw Error('Desative room.auto_create no LiveKit antes de iniciar a API.');
const maxViewers=Number(process.env.LIVEKIT_MAX_VIEWERS??30);
if(!Number.isInteger(maxViewers)||maxViewers<1||maxViewers>99)throw Error('LIVEKIT_MAX_VIEWERS deve ser 1 a 99.');
const client=new RoomServiceClient(host.origin,key,secret,{requestTimeout:5});
export async function create(r){
 try{await client.createRoom({name:r.livekit_name,maxParticipants:r.kind==='LIVE'?maxViewers+1:2,emptyTimeout:120,departureTimeout:30});}
 catch{fail(503,'livekit_unavailable','Não foi possível criar a sala.');}
}
export async function exists(name){return (await client.listRooms([name])).some(r=>r.name===name);}
export async function participants(name){if(!await exists(name))return null;return client.listParticipants(name);}
export async function remove(name,id){await client.removeParticipant(name,id);}
export async function destroy(name){
 if(await exists(name))await client.deleteRoom(name);
 if(await exists(name))throw Error('Sala ainda presente.');
}
export async function token(r,a){
 const jwt=new AccessToken(key,secret,{identity:a.id,ttl:60});
 jwt.addGrant(grant(r,a.id,TrackSource));
 return {url:publicUrl.origin,token:await jwt.toJwt(),expiresIn:60,roomId:r.id};
}
export async function allRooms(){return client.listRooms();}
