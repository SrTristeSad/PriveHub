import {LiveStage} from './LiveStage';
import React,{useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {AppState,View,Text,BackHandler} from 'react-native';
import {AudioSession,LiveKitRoom,VideoTrack,useTracks,isTrackReference} from '@livekit/react-native';
import {Room,Track,ConnectionState,RoomEvent} from 'livekit-client';
import type {Api} from './api';
import {uuid,gatewayUrl} from './api';
import {Button,Card,Choice,Feedback,Field,H,Screen,T,useAction,styles} from './ui';

export type MediaRoom={id:string;kind:'LIVE'|'AUDIO'|'VIDEO';status:string;title:string;hostId?:string;guestId?:string|null;channelId:string;minimumLevel?:number};
export type RoomMode='WATCH'|'HOST'|'CALL';
type Ticket={url:string;token:string;roomId:string;expiresIn:number};
export function roomPath(id:string){return '/v1/realtime/rooms/'+uuid(id);}
export function validTicket(t:Ticket,id:string){
 if(t.roomId!==id||typeof t.token!=='string'||!/^[-\w]+\.[-\w]+\.[-\w]+$/.test(t.token)||!Number.isInteger(t.expiresIn)||t.expiresIn<1||t.expiresIn>60)throw Error('Credencial de sala inválida.');
 const u=new URL(t.url),gateway=new URL(gatewayUrl());
 if(u.username||u.password||u.pathname!=='/'||u.search||u.hash)throw Error('Endereço de mídia inválido.');
 if(u.protocol==='wss:')return u.origin;
 if(__DEV__&&u.protocol==='ws:'&&['127.0.0.1','localhost'].includes(u.hostname)&&['127.0.0.1','localhost','10.0.2.2'].includes(gateway.hostname)){
  // Android emulator reaches the host via 10.0.2.2; USB uses adb reverse.
  u.hostname=gateway.hostname;return u.origin;
 }
 throw Error('Conexão WSS obrigatória fora de teste local.');
}
function Tracks({kind}:{kind:MediaRoom['kind']}){
 const tracks=useTracks([Track.Source.Camera]).filter(isTrackReference);
 if(kind==='AUDIO')return <T muted>Chamada de voz · sem câmera.</T>;
 return <>{tracks.length===0&&<T muted>Nenhuma câmera ativa.</T>}{tracks.map(t=><VideoTrack key={t.participant.identity+':'+t.publication.trackSid} trackRef={t} style={{width:'100%',height:230,backgroundColor:'#08090c'}}/>)}</>;
}
function Controls({room,kind,mode,api,roomId}:{room:Room;kind:MediaRoom['kind'];mode:RoomMode;api:Api;roomId:string}){
 const [connected,C]=useState(room.state===ConnectionState.Connected),[mic,M]=useState(false),[cam,V]=useState(false),a=useAction();
 useEffect(()=>{
  const sync=()=>{C(room.state===ConnectionState.Connected);M(room.localParticipant.isMicrophoneEnabled);V(room.localParticipant.isCameraEnabled);};
  room.on(RoomEvent.ConnectionStateChanged,sync);room.on(RoomEvent.LocalTrackPublished,sync);room.on(RoomEvent.LocalTrackUnpublished,sync);room.on(RoomEvent.TrackMuted,sync);room.on(RoomEvent.TrackUnmuted,sync);sync();
  return()=>{room.off(RoomEvent.ConnectionStateChanged,sync);room.off(RoomEvent.LocalTrackPublished,sync);room.off(RoomEvent.LocalTrackUnpublished,sync);room.off(RoomEvent.TrackMuted,sync);room.off(RoomEvent.TrackUnmuted,sync);};
 },[room]);
 return <Card><T>{connected?'Conectado':'Conectando / reconectando'}</T><Tracks kind={kind}/>{mode!=='WATCH'&&<><Button secondary label={mic?'Desligar microfone':'Ligar microfone'} disabled={!connected||a.busy} onPress={()=>void a.run(async()=>{await room.localParticipant.setMicrophoneEnabled(!mic);M(room.localParticipant.isMicrophoneEnabled);})}/>{kind!=='AUDIO'&&<Button secondary label={cam?'Desligar câmera':'Ligar câmera'} disabled={!connected||a.busy} onPress={()=>void a.run(async()=>{await room.localParticipant.setCameraEnabled(!cam);V(room.localParticipant.isCameraEnabled);})}/>}<Feedback {...a}/></>}</Card>;
}
export function RoomScreen({api,token,info,mode,onClose}:{api:Api;token:string;info:MediaRoom;mode:RoomMode;onClose:()=>void}){
 const [ticket,Tk]=useState<Ticket|null>(null),[error,E]=useState(''),[report,R]=useState(false),[category,C]=useState('CONSENT'),[detail,D]=useState(''),[sent,S]=useState(false);
 const a=useAction(),room=useMemo(()=>new Room({adaptiveStream:true,dynacast:true}),[]);
 const closeRef=useRef(onClose);closeRef.current=onClose;
 const alive=useRef(false),closing=useRef(false);
 const rid=uuid(info.id),path=roomPath(rid),participant=mode!=='WATCH';
 const close=useCallback(()=>{
  if(closing.current)return;closing.current=true;
  // Disconnect locally first. Never wait for the control plane to stop capture.
  void room.disconnect().catch(()=>{});closeRef.current();
 },[room]);
 useEffect(()=>{
  alive.current=true;closing.current=false;let active=true,started=false;
  async function start(){
   try{
    await AudioSession.startAudioSession();started=true;
    if(!active){await AudioSession.stopAudioSession();return;}
    const t=await api<Ticket>(path+'/token','POST',{});
    if(active)Tk({...t,url:validTicket(t,rid)});
   }catch{if(active)E('Não foi possível entrar na sala. Confira a rede, permissões e servidor LiveKit.');}
  }
  void start();
  const sub=AppState.addEventListener('change',s=>{if(s!=='active')close();});
  const back=BackHandler.addEventListener('hardwareBackPress',()=>{close();return true;});
  // Revalidate via token endpoint periodically, without replacing the connected token.
  let running=false;
  const timer=setInterval(async()=>{if(!active||running)return;running=true;try{const t=await api<Ticket>(path+'/token','POST',{});validTicket(t,rid);}catch{if(active)close();}finally{running=false;}},15000);
  return()=>{active=false;alive.current=false;clearInterval(timer);sub.remove();back.remove();void room.disconnect().catch(()=>{});if(started)void AudioSession.stopAudioSession().catch(()=>{});if(participant)void api(path+'/end','POST',{reason:'client_left'}).catch(()=>{});};
 },[api,path,rid,participant,room,close]);
 const disconnected=useCallback(()=>{if(alive.current&&!closing.current)E('Conexão encerrada. Saia da sala para retornar.');},[]);
 const failed=useCallback(()=>{if(alive.current){void room.disconnect().catch(()=>{});E('Falha de conexão ou dispositivo de mídia.');}},[room]);
 function leave(){close();}
 if(info.kind==='LIVE')return <View style={{flex:1,backgroundColor:'#08090d'}}>{ticket&&!error?<LiveKitRoom room={room} serverUrl={ticket.url} token={ticket.token} connect audio={false} video={false} screen={false} onDisconnected={disconnected} onError={failed} onMediaDeviceFailure={failed}><LiveStage room={room} api={api} token={token} info={info} mode={mode} onClose={leave}/></LiveKitRoom>:<Screen><H>{info.title}</H><Button secondary label={participant?'Encerrar sessão':'Sair da live'} onPress={leave}/><Feedback busy={!error} error={error}/></Screen>}</View>;
 return <Screen><H>{info.title}</H><T muted>{mode==='WATCH'?'Espectador':mode==='HOST'?'Transmissão de teste':'Chamada privada de teste'} · sem gravação pela plataforma</T><Button label={participant?'Encerrar sessão':'Sair da live'} onPress={leave}/>{!ticket&&!error&&<Feedback busy error=""/>}{!!error&&<Text accessibilityRole="alert" style={styles.error}>{error}</Text>}{ticket&&!error&&<LiveKitRoom room={room} serverUrl={ticket.url} token={ticket.token} connect audio={false} video={false} screen={false} onDisconnected={disconnected} onError={failed} onMediaDeviceFailure={failed}><Controls room={room} kind={info.kind} mode={mode} api={api} roomId={rid}/></LiveKitRoom>}<Card><Button secondary label="Denunciar sala" onPress={()=>R(!report)}/>{report&&<><Choice label="Categoria" value={category} options={[{value:'AGE',label:'Idade'},{value:'CONSENT',label:'Consentimento'},{value:'ABUSE',label:'Abuso'},{value:'PRIVACY',label:'Privacidade'},{value:'OTHER',label:'Outro'}]} onChange={C}/><Field label="Descrição opcional" value={detail} onChangeText={D} maxLength={1000}/><Button secondary label="Enviar denúncia" disabled={a.busy||sent} onPress={()=>void a.run(async()=>{await api(path+'/report','POST',{category,detail});S(true);D('');})}/>{sent&&<T>Denúncia registrada.</T>}<Feedback {...a}/></>}</Card></Screen>;
}
