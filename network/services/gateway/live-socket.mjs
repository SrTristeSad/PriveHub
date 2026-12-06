import {WebSocket,WebSocketServer} from 'ws';
import {socketRoom,authFrame,signalFrame} from '../../shared/live-socket-policy.mjs';
export function attachLiveProxy(server,base){
 const wss=new WebSocketServer({noServer:true,perMessageDeflate:false,maxPayload:256,maxFragments:8,maxBufferedChunks:32,maxPendingAutoPongs:8});
 const clients=new Set(),MAX_TOTAL=100;
 server.on('upgrade',(req,socket,head)=>{
  socket.on('error',()=>socket.destroy());
  const rid=socketRoom(req.url);
  if(!rid||req.method!=='GET'||clients.size>=MAX_TOTAL){socket.destroy();return;}
  const url=new URL(req.url,base);url.protocol=base.protocol==='https:'?'wss:':'ws:';
  wss.handleUpgrade(req,socket,head,down=>{
   const up=new WebSocket(url,{perMessageDeflate:false,maxPayload:256,maxFragments:8,maxBufferedChunks:32,maxPendingAutoPongs:8,handshakeTimeout:5000,followRedirects:false});
   const c={down,up,alive:true};clients.add(c);
   let closed=false,received=false,pending=null,ready=false;
   const timeout=setTimeout(()=>{if(!ready)close();},15000);timeout.unref();
   function close(){if(closed)return;closed=true;clearTimeout(timeout);clients.delete(c);pending=null;down.terminate();up.terminate();}
   function forward(ws,value){if(ws.readyState!==WebSocket.OPEN||ws.bufferedAmount>4096){close();return;}ws.send(value,err=>{if(err)close();});}
   down.on('error',close);up.on('error',close);down.on('close',close);up.on('close',close);
   down.on('pong',()=>{c.alive=true;});
   down.on('message',(raw,binary)=>{
    if(received||!authFrame(raw.toString(),binary)){close();return;}received=true;
    const value=raw.toString();if(up.readyState===WebSocket.OPEN)forward(up,value);else if(up.readyState===WebSocket.CONNECTING)pending=value;else close();
   });
   up.on('open',()=>{if(pending){const value=pending;pending=null;forward(up,value);}});
   up.on('message',(raw,binary)=>{
    const value=raw.toString();if(!signalFrame(value,binary)){close();return;}
    if(!ready){if(JSON.parse(value).type!=='ready'){close();return;}ready=true;clearTimeout(timeout);}
    forward(down,value);
   });
  });
 });
 const timer=setInterval(()=>{for(const c of clients){if(!c.alive)c.down.terminate();else{c.alive=false;if(c.down.readyState===WebSocket.OPEN)c.down.ping();}}},20000);timer.unref();
 server.on('close',()=>{clearInterval(timer);for(const c of clients){c.down.terminate();c.up.terminate();}wss.close();});
}
