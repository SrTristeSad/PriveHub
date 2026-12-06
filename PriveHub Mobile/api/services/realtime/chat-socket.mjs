import {WebSocketServer,WebSocket} from 'ws';
import {socketRoom,authFrame} from '../../shared/live-socket-policy.mjs';
const MAX_TOTAL=100,MAX_ROOM=50,MAX_ACCOUNT=2;
export function attachChatSocket(server,{authorize}){
 const wss=new WebSocketServer({noServer:true,perMessageDeflate:false,maxPayload:256,maxFragments:8,maxBufferedChunks:32,maxPendingAutoPongs:8});
 const clients=new Set();let authenticating=0;
 function drop(c){c.ws.terminate();}
 function send(c,type){
  if(c.ws.readyState!==WebSocket.OPEN||c.ws.bufferedAmount>4096){drop(c);return;}
  try{c.ws.send(JSON.stringify({type}),err=>{if(err)drop(c);});}catch{drop(c);}
 }
 server.on('upgrade',(req,socket,head)=>{
  socket.on('error',()=>socket.destroy());
  const rid=socketRoom(req.url);
  if(!rid||req.method!=='GET'||clients.size>=MAX_TOTAL){socket.destroy();return;}
  wss.handleUpgrade(req,socket,head,ws=>{
   const c={ws,rid,token:null,account:null,authenticated:false,alive:true,checking:false,nextCheck:0,authStarted:false};
   clients.add(c);
   const timer=setTimeout(()=>{if(!c.authenticated)drop(c);},12000);timer.unref();
   ws.on('error',()=>drop(c));ws.on('pong',()=>{c.alive=true;});
   ws.on('close',()=>{clearTimeout(timer);clients.delete(c);c.token=null;});
   ws.on('message',async(raw,binary)=>{
    if(c.authStarted){drop(c);return;}c.authStarted=true;
    const token=authFrame(raw.toString(),binary);if(!token){drop(c);return;}
    if(authenticating>=8){drop(c);return;}authenticating++;
    try{
     const account=await authorize(rid,token);
     if(!account||ws.readyState!==WebSocket.OPEN||!clients.has(c))return drop(c);
     const ready=[...clients].filter(x=>x.authenticated);
     if(ready.filter(x=>x.rid===rid).length>=MAX_ROOM||ready.filter(x=>x.account===account).length>=MAX_ACCOUNT)return drop(c);
     c.token=token;c.account=account;c.authenticated=true;c.nextCheck=Date.now()+10000+Math.floor(Math.random()*5000);
     clearTimeout(timer);send(c,'ready');
    }catch{drop(c);}finally{authenticating--;}
   });
  });
 });
 const heartbeat=setInterval(()=>{
  for(const c of clients){
   if(!c.alive){drop(c);continue;}c.alive=false;
   if(c.ws.readyState===WebSocket.OPEN)c.ws.ping();else drop(c);
  }
 },20000);heartbeat.unref();
 // Bound concurrent dependency checks. Expired authorization is fail-closed.
 let active=0;
 const verify=setInterval(()=>{
  const now=Date.now();
  for(const c of clients){
   if(!c.authenticated||c.checking)continue;
   if(c.nextCheck+10000<now){drop(c);continue;}
   if(c.nextCheck>now||active>=4)continue;
   c.checking=true;active++;
   void (async()=>{try{
    if(await authorize(c.rid,c.token)!==c.account)drop(c);
    else c.nextCheck=Date.now()+10000+Math.floor(Math.random()*5000);
   }catch{drop(c);}finally{c.checking=false;active--;}})();
  }
 },500);verify.unref();
 server.on('close',()=>{clearInterval(heartbeat);clearInterval(verify);for(const c of clients)drop(c);wss.close();});
 return {
  changed(rid){for(const c of clients)if(c.authenticated&&c.rid===rid&&Date.now()<=c.nextCheck+10000)send(c,'changed');},
  end(rid){for(const c of clients)if(c.rid===rid)drop(c);}
 };
}
