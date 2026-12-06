import React,{useEffect,useRef,useState} from 'react';
import {Alert} from 'react-native';
import {randomUUID} from 'expo-crypto';
import type {Api} from './api';
import {uuid} from './api';
import {Button,Card,Feedback,H,Screen,T,useAction,useLoad} from './ui';
import {MediaRoom,RoomMode,roomPath} from './RoomScreen';
import type {Page} from './types';
type Availability={available:boolean;allowAudio:boolean;allowVideo:boolean;minimumLevel:number;busy?:boolean};
export function CallRequest({api,channelId,ownerId,onOpen}:{api:Api;channelId:string;ownerId:string;onOpen:(r:MediaRoom)=>void}){
 const cid=uuid(channelId),a=useAction(),[notice,N]=useState(''),[pending,P]=useState<MediaRoom|null>(null),intent=useRef<{id:string;kind:string}|null>(null);
 const d=useLoad(()=>api<{availability:Availability}>('/v1/realtime/channels/'+cid+'/availability'),cid);
 const live=useRef(true);useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
 useEffect(()=>{
  if(!pending||pending.status!=='INVITED')return;
  let active=true,busy=false;
  async function poll(){if(busy||!pending)return;busy=true;try{const x=await api<{room:MediaRoom}>(roomPath(pending.id));if(active){P(x.room);N('');}}catch{if(active)N('Não foi possível consultar o convite.');}finally{busy=false;}}
  void poll();const timer=setInterval(poll,3000);return()=>{active=false;clearInterval(timer);};
 },[api,pending?.id,pending?.status]);
 function invite(kind:'AUDIO'|'VIDEO'){
  Alert.alert(kind==='AUDIO'?'Solicitar chamada de voz?':'Solicitar videochamada?','O criador precisa aceitar. Você decide quando ligar seus dispositivos. Sem cobrança neste teste.',[{text:'Voltar',style:'cancel'},{text:'Solicitar',onPress:()=>void a.run(async()=>{
   if(intent.current?.kind!==kind)intent.current={id:randomUUID(),kind};
   const x=await api<{room:MediaRoom}>('/v1/realtime/channels/'+cid+'/call','POST',{kind,requestId:intent.current.id,consentConfirmed:true});
   intent.current=null;if(live.current)P(x.room);
  })}]);
 }
 async function end(){if(!pending)return;const d=await api<{room:MediaRoom}>(roomPath(pending.id)+'/end','POST',{reason:'caller_cancel'});P(d.room);N('Encerramento solicitado.');}
 const v=d.data?.availability;
 return <Card><H>Chamadas privadas</H><T muted>Gratuitas neste teste. O servidor verifica disponibilidade, assinatura e bloqueios.</T><Feedback busy={d.busy} error={d.error}/>{v&&<><T>{v.available?(v.busy?'Criador ocupado':'Criador disponível'):'Indisponível'}</T>{v.minimumLevel>0&&<T muted>Nível mínimo: {v.minimumLevel}</T>}<Button secondary label="Solicitar chamada de voz" disabled={a.busy||!v.available||!!v.busy||!v.allowAudio||['INVITED','ACTIVE'].includes(pending?.status??'')} onPress={()=>invite('AUDIO')}/><Button secondary label="Solicitar videochamada" disabled={a.busy||!v.available||!!v.busy||!v.allowVideo||['INVITED','ACTIVE'].includes(pending?.status??'')} onPress={()=>invite('VIDEO')}/></>}{pending&&<><T>Convite: {pending.status}</T>{pending.status==='ACTIVE'&&<Button label="Entrar na chamada" disabled={a.busy} onPress={()=>onOpen(pending)}/>}{['INVITED','ACTIVE'].includes(pending.status)&&<Button secondary label="Cancelar / encerrar" disabled={a.busy} onPress={()=>void a.run(end)}/>}</>}{!!notice&&<T>{notice}</T>}<Feedback {...a}/><Button secondary label="Atualizar disponibilidade" onPress={d.reload}/><Button secondary label="Bloquear chamadas desta conta" disabled={a.busy} onPress={()=>Alert.alert('Bloquear conta?','Impede novas chamadas entre vocês.',[{text:'Voltar'},{text:'Bloquear',onPress:()=>void a.run(async()=>{await api('/v1/realtime/blocks/'+uuid(ownerId),'POST',{});P(null);N('Chamadas bloqueadas.');d.reload();})}])}/><Button secondary label="Desbloquear chamadas desta conta" disabled={a.busy} onPress={()=>void a.run(async()=>{await api('/v1/realtime/blocks/'+uuid(ownerId),'DELETE');N('Bloqueio próprio removido.');d.reload();})}/></Card>;
}
export function Calls({api,accountId,onOpen}:{api:Api;accountId:string;onOpen:(r:MediaRoom)=>void}){
 const [offset,O]=useState(0),a=useAction();
 const d=useLoad(()=>api<Page<MediaRoom>>('/v1/realtime/rooms/mine?offset='+offset),String(offset));
 return <Screen><H>Minhas chamadas</H><T muted>Consulte convites e sessões próprias. Não há chamadas em segundo plano.</T><Feedback busy={d.busy} error={d.error}/>{d.data?.items.filter(r=>r.kind!=='LIVE'&&r.guestId===accountId).map(r=><Card key={r.id}><H>{r.title}</H><T>{r.kind} · {r.status}</T>{r.status==='ACTIVE'&&<Button label="Entrar na chamada" onPress={()=>onOpen(r)}/>}{['ACTIVE','INVITED'].includes(r.status)&&<Button secondary label="Cancelar / encerrar" disabled={a.busy} onPress={()=>void a.run(async()=>{await api(roomPath(r.id)+'/end','POST',{reason:'caller_end'});d.reload();})}/>}</Card>)}<Feedback {...a}/><Button secondary label="Atualizar chamadas" onPress={d.reload}/><Button secondary label="Página anterior" disabled={!offset} onPress={()=>O(Math.max(0,offset-30))}/><Button secondary label="Próxima página" disabled={d.data?.nextOffset==null} onPress={()=>{if(d.data?.nextOffset!=null)O(d.data.nextOffset);}}/></Screen>;
}
