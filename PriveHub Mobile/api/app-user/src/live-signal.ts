import {useEffect,useRef,useState} from 'react';
import {AppState} from 'react-native';
import {gatewayUrl,uuid} from './api';
export function useLiveSignal(roomId:string,token:string,onChanged:()=>void){
 const [connected,C]=useState(false),callback=useRef(onChanged);callback.current=onChanged;
 useEffect(()=>{
  let alive=true,ws:WebSocket|null=null,attempt=0,ready=false;
  let retry:ReturnType<typeof setTimeout>|undefined,deadline:ReturnType<typeof setTimeout>|undefined,coalesce:ReturnType<typeof setTimeout>|undefined;
  function clearTimers(){clearTimeout(retry);clearTimeout(deadline);clearTimeout(coalesce);retry=deadline=coalesce=undefined;}
  function notify(){if(coalesce!==undefined)return;coalesce=setTimeout(()=>{coalesce=undefined;if(alive&&AppState.currentState==='active')callback.current();},250);}
  function stop(){
   clearTimers();ready=false;const old=ws;ws=null;if(old){old.onopen=null;old.onmessage=null;old.onerror=null;old.onclose=null;try{old.close();}catch{}}
   if(alive)C(false);
  }
  function reconnect(){
   stop();if(!alive||AppState.currentState!=='active')return;
   retry=setTimeout(connect,Math.min(15000,1000*2**Math.min(attempt++,4))+Math.floor(Math.random()*300));
  }
  function connect(){
   if(!alive||ws||AppState.currentState!=='active')return;
   if(!/^[a-f0-9]{64}$/.test(token))return;
   try{
    const u=new URL(gatewayUrl());u.protocol=u.protocol==='https:'?'wss:':'ws:';u.pathname='/v1/realtime/rooms/'+uuid(roomId)+'/chat/socket';
    const socket=new WebSocket(u.toString());ws=socket;
    deadline=setTimeout(()=>{if(ws===socket&&!ready)reconnect();},16000);
    socket.onopen=()=>{if(ws!==socket)return;try{socket.send(JSON.stringify({type:'auth',token}));}catch{reconnect();}};
    socket.onmessage=e=>{
     if(ws!==socket||!alive)return;
     if(typeof e.data!=='string'||e.data.length>64){reconnect();return;}
     try{
      const d=JSON.parse(e.data);
      if(!d||Object.keys(d).length!==1)throw Error('invalid');
      if(d.type==='ready'&&!ready){ready=true;attempt=0;clearTimeout(deadline);C(true);notify();}
      else if(d.type==='changed'&&ready)notify();else throw Error('invalid');
     }catch{reconnect();}
    };
    socket.onerror=()=>{if(ws===socket)reconnect();};
    socket.onclose=()=>{if(ws===socket)reconnect();};
   }catch{reconnect();}
  }
  const sub=AppState.addEventListener('change',state=>{if(state==='active'){attempt=0;connect();}else stop();});
  connect();
  return()=>{alive=false;stop();sub.remove();};
 },[roomId,token]);
 return connected;
}
