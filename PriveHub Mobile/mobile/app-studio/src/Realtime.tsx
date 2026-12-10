import React,{useEffect,useRef,useState} from 'react';
import {Alert,AppState} from 'react-native';
import {randomUUID} from 'expo-crypto';
import type {Api} from './api';
import {uuid} from './api';
import type {Availability,Channel,Page,Plan,Room} from './types';
import {Button,Card,Choice,Feedback,Field,H,Screen,T,Toggle,useAction,useLoad,styles} from './ui';
import {MediaRoom,RoomMode,roomPath} from './RoomScreen';
export function Realtime({api,channel,onOpen}:{api:Api;channel:Channel;onOpen:(r:MediaRoom,mode:RoomMode)=>void}){
 const cid=uuid(channel.id),a=useAction(),[title,Tl]=useState(''),[level,L]=useState('0'),[consent,C]=useState(false),[notice,N]=useState('');
 const request=useRef<{id:string;signature:string}|null>(null);
 const [calls,Calls]=useState<MediaRoom[]>([]),[pollError,PE]=useState('');
 const d=useLoad(async()=>{
  const [pref,plans,rooms]=await Promise.all([api<{availability:Availability}>('/v1/realtime/channels/'+cid+'/availability'),api<{plans:Plan[]}>('/v1/channels/'+cid),api<Page<MediaRoom>>('/v1/realtime/rooms/mine')]);
  return {pref:pref.availability,plans:plans.plans.filter(x=>x.status==='ACTIVE'),rooms:rooms.items.filter(x=>x.channelId===cid)};
 },cid);
 const live=useRef(true);useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
 useEffect(()=>{
  let active=true,running=false;
  async function poll(){if(running)return;running=true;try{const x=await api<Page<MediaRoom>>('/v1/realtime/calls/incoming');if(active){Calls(x.items.filter(x=>x.channelId===cid));PE('');}}catch{if(active){Calls([]);PE('Convites indisponíveis.');}}finally{running=false;}}
  void poll();const timer=setInterval(poll,3000);return()=>{active=false;clearInterval(timer);};
 },[api,cid]);
 async function open(r:MediaRoom,mode:RoomMode){if(!live.current||AppState.currentState!=='active'){if(mode!=='WATCH')await api(roomPath(r.id)+'/end','POST',{reason:'screen_left'}).catch(()=>{});return;}onOpen(r,mode);}
 async function start(){
  if(!title.trim()||!consent)throw Error('Confirme os direitos e o consentimento antes de iniciar.');
  const signature=JSON.stringify([title.trim(),level]);if(request.current?.signature!==signature)request.current={id:randomUUID(),signature};
  const result=await api<{room:MediaRoom}>('/v1/realtime/channels/'+cid+'/live','POST',{title:title.trim(),minimumLevel:Number(level),rightsConfirmed:true,requestId:request.current.id});
  request.current=null;
  if(result.room.status!=='ACTIVE')throw Error('A sessão já foi encerrada. Atualize e tente novamente.');
  await open(result.room,'HOST');
 }
 function accept(r:MediaRoom){
  Alert.alert('Aceitar chamada?','Você poderá escolher se deseja ativar câmera e microfone dentro da sala. A chamada é voluntária e gratuita neste teste.',[{text:'Voltar',style:'cancel'},{text:'Aceitar',onPress:()=>void a.run(async()=>{const d=await api<{room:MediaRoom}>(roomPath(r.id)+'/accept','POST',{consentConfirmed:true});await open(d.room,'CALL');})}]);
 }
 function end(r:MediaRoom){Alert.alert('Encerrar sessão?','O servidor solicitará a remoção da sala.',[{text:'Voltar',style:'cancel'},{text:'Encerrar',style:'destructive',onPress:()=>void a.run(async()=>{await api(roomPath(r.id)+'/end','POST',{reason:'studio_end'});d.reload();N('Encerramento solicitado.');})}]);}
 return <Screen><H>Lives e chamadas</H><T muted>TESTE · câmera e microfone começam desligados. Sem cobrança, gravação ou chamadas em segundo plano.</T><Feedback busy={d.busy} error={d.error}/>{d.data&&<><Card><H>Nova transmissão</H><Field label="Título" value={title} onChangeText={Tl} maxLength={120}/><Choice label="Acesso" value={level} options={[{value:'0',label:'Gratuito'},...d.data.plans.map(x=>({value:String(x.level),label:x.name}))]} onChange={L}/><Toggle label="Confirmo direitos e consentimento" value={consent} onChange={C}/><Button label="Abrir sala de transmissão" disabled={a.busy||!consent} onPress={()=>void a.run(start)}/></Card><Preferences key={JSON.stringify(d.data.pref)} api={api} channel={channel} pref={d.data.pref} plans={d.data.plans} onDone={d.reload}/><H>Convites pendentes</H>{!!pollError&&<T muted>{pollError}</T>}{calls.length===0&&<T muted>Nenhum convite pendente neste canal.</T>}{calls.map(r=><Card key={r.id}><H>{r.kind==='AUDIO'?'Chamada de voz':'Videochamada'}</H><Button label="Aceitar" disabled={a.busy} onPress={()=>accept(r)}/><Button secondary label="Recusar" disabled={a.busy} onPress={()=>void a.run(async()=>{await api(roomPath(r.id)+'/decline','POST',{});Calls(x=>x.filter(y=>y.id!==r.id));d.reload();})}/>{r.guestId&&<Button secondary label="Bloquear solicitante" disabled={a.busy} onPress={()=>Alert.alert('Bloquear conta?','Impede novas chamadas entre vocês.',[{text:'Voltar'},{text:'Bloquear',onPress:()=>void a.run(async()=>{await api('/v1/realtime/blocks/'+uuid(r.guestId!),'POST',{});Calls(x=>x.filter(y=>y.id!==r.id));d.reload();})}])}/>}</Card>)}<H>Sessões recentes</H>{d.data.rooms.map(r=><Card key={r.id}><H>{r.title}</H><T>{r.kind} · {r.status}</T>{r.status==='ACTIVE'&&<Button label="Entrar na sala" disabled={a.busy} onPress={()=>void a.run(()=>open(r,r.kind==='LIVE'?'HOST':'CALL'))}/>}{['ACTIVE','INVITED'].includes(r.status)&&<Button secondary label="Encerrar sessão" disabled={a.busy} onPress={()=>end(r)}/>}</Card>)}</>}<Feedback {...a}/>{!!notice&&<T>{notice}</T>}<Button secondary label="Atualizar sessões" onPress={d.reload}/><T muted>Convites consultados a cada 3 segundos enquanto esta tela está aberta. A disponibilidade é manual; desative antes de sair. Histórico: primeira página.</T></Screen>;
}
function Preferences({api,channel,pref,plans,onDone}:{api:Api;channel:Channel;pref:Availability;plans:Plan[];onDone:()=>void}){
 const [available,Av]=useState(pref.available),[audio,A]=useState(pref.allowAudio),[video,V]=useState(pref.allowVideo),[level,L]=useState(String(pref.minimumLevel)),a=useAction();
 return <Card><H>Preferências de chamadas</H><T muted>{pref.busy?'Ocupado':'Disponibilidade manual'}</T><Toggle label="Disponível para chamadas" value={available} onChange={Av}/><Toggle label="Permitir áudio" value={audio} onChange={A}/><Toggle label="Permitir vídeo" value={video} onChange={V}/><Choice label="Acesso mínimo" value={level} options={[{value:'0',label:'Gratuito'},...plans.map(x=>({value:String(x.level),label:x.name}))]} onChange={L}/><Feedback {...a}/><Button label="Salvar disponibilidade" disabled={a.busy} onPress={()=>void a.run(async()=>{if(available&&!audio&&!video)throw Error('Escolha ao menos um tipo de chamada.');await api('/v1/realtime/channels/'+uuid(channel.id)+'/availability','PATCH',{available,allowAudio:audio,allowVideo:video,minimumLevel:Number(level)});onDone();})}/></Card>;
}
