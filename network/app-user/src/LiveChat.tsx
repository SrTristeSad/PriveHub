import React,{useCallback,useEffect,useRef,useState} from 'react';
import {Alert,AppState,View} from 'react-native';
import {randomUUID} from 'expo-crypto';
import type {Api} from './api';
import {uuid,errorText} from './api';
import {Button,Card,Choice,Feedback,Field,H,T,useAction,styles,colors} from './ui';
type Comment={id:string;seq:string;sender:string;own:boolean;host:boolean;body:string|null;removed:boolean;createdAt:string};
type ChatState={enabled:boolean;muted:boolean;canSend:boolean;host:boolean;items:Comment[];mutes:{messageId:string;sender:string}[]};
export function LiveChat({api,roomId}:{api:Api;roomId:string}){
 const path='/v1/realtime/rooms/'+uuid(roomId)+'/chat';
 const [data,D]=useState<ChatState|null>(null),[error,E]=useState(''),[draft,F]=useState(''),[notice,N]=useState(''),[report,R]=useState<string|null>(null),[category,C]=useState('ABUSE'),[detail,Dt]=useState(''),[moderate,M]=useState(false);
 const a=useAction(),intent=useRef<{body:string;requestId:string}|null>(null),alive=useRef(false),epoch=useRef(0),running=useRef(false);
 const poll=useCallback(async()=>{
  if(!alive.current||running.current||AppState.currentState!=='active')return;
  running.current=true;const current=epoch.current;
  try{const x=await api<ChatState>(path);if(alive.current&&current===epoch.current){D(x);E('');}}
  catch(e){if(alive.current&&current===epoch.current){D(null);R(null);E(errorText(e));}}
  finally{running.current=false;}
 },[api,path]);
 useEffect(()=>{
  alive.current=true;void poll();const timer=setInterval(poll,5000);
  const sub=AppState.addEventListener('change',s=>{if(s!=='active'){epoch.current++;D(null);F('');R(null);Dt('');intent.current=null;}else void poll();});
  return()=>{alive.current=false;epoch.current++;clearInterval(timer);sub.remove();};
 },[poll]);
 function refresh(){epoch.current++;D(null);void poll();}
 async function send(){
  if(!data?.canSend||AppState.currentState!=='active')throw Error('Envio indisponível.');
  const body=draft.trim();if(!body||body.length>500||/[\u0000-\u001f\u007f]/.test(body))throw Error('Escreva até 500 caracteres, sem quebras de linha.');
  if(intent.current?.body!==body)intent.current={body,requestId:randomUUID()};
  await api(path,'POST',intent.current);intent.current=null;if(alive.current){F('');N('Comentário registrado.');refresh();}
 }
 function action(mid:string,kind:'REMOVE'|'MUTE'|'UNMUTE'){
  Alert.alert(kind==='REMOVE'?'Remover comentário?':kind==='MUTE'?'Silenciar participante?':'Reativar comentários?','A alteração vale nesta transmissão.',[{text:'Cancelar',style:'cancel'},{text:'Confirmar',onPress:()=>void a.run(async()=>{await api(path+'/moderation','POST',{messageId:uuid(mid),action:kind});if(alive.current){N('Moderação registrada.');refresh();}})}]);
 }
 return <Card><H>Chat ao vivo</H><T muted>Comentários de texto · últimos 50 registros · atualização a cada 5 s.</T><Feedback busy={!data&&!error} error={error}/>{data&&<><T muted>{data.muted?'Você está silenciado.':data.enabled?'Comentários abertos.':'Comentários de espectadores pausados.'}</T>{data.host&&<><Button secondary label={data.enabled?'Pausar comentários':'Reabrir comentários'} disabled={a.busy} onPress={()=>void a.run(async()=>{await api(path+'/settings','PATCH',{enabled:!data.enabled});refresh();})}/><Button secondary label={moderate?'Ocultar moderação':'Moderar comentários'} onPress={()=>M(!moderate)}/>{moderate&&data.mutes.map(x=><View key={x.messageId} style={styles.row}><T muted>{x.sender}</T><Button secondary label="Reativar" disabled={a.busy} onPress={()=>action(x.messageId,'UNMUTE')}/></View>)}</>}
 {data.items.length===0&&<T muted>Nenhum comentário.</T>}{data.items.map(m=><View key={m.id} style={{padding:10,borderRadius:8,backgroundColor:colors.bg,gap:5}}><T muted>{m.sender}{m.own?' · você':''}</T><T>{m.removed?'Comentário removido.':m.body}</T>{!m.own&&!m.removed&&<Button secondary label="Denunciar" disabled={a.busy} onPress={()=>{R(m.id);C('ABUSE');Dt('');}}/>}{data.host&&moderate&&<View style={styles.row}>{!m.removed&&<Button secondary label="Remover" disabled={a.busy} onPress={()=>action(m.id,'REMOVE')}/>}{!m.host&&<Button secondary label="Silenciar" disabled={a.busy} onPress={()=>action(m.id,'MUTE')}/>}</View>}</View>)}
 {report&&<Card><H>Denunciar comentário</H><Choice label="Motivo" value={category} options={['AGE','CONSENT','ABUSE','PRIVACY','SPAM','OTHER'].map((v,i)=>({value:v,label:['Idade','Consentimento','Abuso','Privacidade','Spam','Outro'][i]}))} onChange={C}/><Field label="Descrição opcional" value={detail} onChangeText={Dt} maxLength={1000}/><Button label="Enviar denúncia" disabled={a.busy} onPress={()=>void a.run(async()=>{await api(path+'/report','POST',{messageId:uuid(report),category,detail});if(alive.current){R(null);Dt('');N('Denúncia registrada.');}})}/><Button secondary label="Cancelar" onPress={()=>R(null)}/></Card>}
 <Field label="Comentário" value={draft} onChangeText={F} maxLength={500} editable={data.canSend&&!a.busy}/><Button label="Comentar" disabled={!data.canSend||a.busy||!draft.trim()} onPress={()=>void a.run(send)}/></>}<Feedback {...a}/>{!!notice&&<T muted>{notice}</T>}<Button secondary label="Atualizar chat" onPress={refresh}/></Card>;
}
