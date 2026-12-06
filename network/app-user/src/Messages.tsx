import React,{useCallback,useEffect,useRef,useState} from 'react';
import {Alert,AppState,KeyboardAvoidingView,Platform,ScrollView,Text,View} from 'react-native';
import {randomUUID} from 'expo-crypto';
import type {Api} from './api';
import {uuid,errorText} from './api';
import {Button,Card,Choice,Feedback,Field,H,Screen,T,Toggle,useAction,styles,colors} from './ui';
import {compareSeq,unread,textBody,intentFor,nextBefore} from './message-model';
import type {Conversation,ConversationPage,Message,MessagePage,Intent} from './message-model';

function path(id:string){return '/v1/messaging/conversations/'+uuid(id);}
// Poll only while the screen is mounted and the app is active. Clear private data on failures.
function usePolling<T>(load:()=>Promise<T>,key:string,interval=5000){
 const [data,D]=useState<T|null>(null),[busy,B]=useState(true),[error,E]=useState(''),[tick,K]=useState(0);
 const ref=useRef(load);ref.current=load;
 useEffect(()=>{
  let alive=true,running=false,epoch=0;
  const clear=()=>{epoch++;D(null);E('');B(true);};
  async function poll(){
   if(!alive||running||AppState.currentState!==null&&AppState.currentState!=='active')return;
   running=true;const current=epoch;
   try{const result=await ref.current();if(alive&&epoch===current){D(result);E('');}}
   catch(e){if(alive&&epoch===current){D(null);E(errorText(e));}}
   finally{running=false;if(alive&&epoch===current)B(false);}
  }
  D(null);B(true);E('');void poll();
  const timer=setInterval(poll,interval);
  const sub=AppState.addEventListener('change',state=>{if(state!=='active')clear();else void poll();});
  return()=>{alive=false;clearInterval(timer);sub.remove();};
 },[key,tick,interval]);
 const reload=useCallback(()=>K(v=>v+1),[]);
 return {data,busy,error,reload};
}
export function MessageEntry({api,channelId,onOpen}:{api:Api;channelId:string;onOpen:(id:string)=>void}){
 const cid=uuid(channelId),a=useAction();
 const d=usePolling(()=>api<{enabled:boolean}>('/v1/messaging/channels/'+cid+'/preferences'),cid,10000);
 const alive=useRef(true);useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 return <Card><H>Mensagens privadas</H><T muted>{d.data?.enabled?'Este canal aceita novos contatos.':'Novos contatos indisponíveis. Conversas existentes podem continuar.'}</T><Button label={d.data?.enabled?'Enviar mensagem':'Abrir conversa existente'} disabled={a.busy||d.busy||!d.data} onPress={()=>void a.run(async()=>{const x=await api<{conversation:Conversation}>('/v1/messaging/channels/'+cid+'/conversation','POST',{});if(alive.current&&AppState.currentState==='active')onOpen(x.conversation.id);})}/><Feedback busy={a.busy||d.busy} error={a.error||d.error}/></Card>;
}
function Preferences({api,channelId}:{api:Api;channelId:string}){
 const cid=uuid(channelId),d=usePolling(()=>api<{enabled:boolean}>('/v1/messaging/channels/'+cid+'/preferences'),cid,10000),a=useAction();
 return <Card><H>Novas conversas</H><Toggle label="Receber novos contatos" value={d.data?.enabled??false} onChange={v=>{if(!d.data||a.busy)return;void a.run(async()=>{await api('/v1/messaging/channels/'+cid+'/preferences','PATCH',{enabled:v});d.reload();});}}/><T muted>Desativar novos contatos não encerra conversas existentes. Bloqueie um participante para impedir novos envios.</T><Feedback busy={d.busy||a.busy} error={d.error||a.error}/></Card>;
}
export function Inbox({api,channelId,onOpen}:{api:Api;channelId?:string;onOpen:(id:string)=>void}){
 const [offset,O]=useState(0),filter=channelId?'&role=owner&channelId='+uuid(channelId):'&role=member';
 const d=usePolling(()=>api<ConversationPage>('/v1/messaging/conversations?offset='+offset+filter),filter+offset,5000);
 return <Screen><H>Conversas</H>{channelId&&<Preferences api={api} channelId={channelId}/>}<T muted>Mensagens de texto · atualização automática enquanto esta tela estiver aberta.</T><Feedback busy={d.busy} error={d.error}/>{d.data?.items.map(c=><Card key={c.id}><H>{channelId?'Conta '+c.peerId.slice(0,8):c.channelName||'Canal '+c.channelId.slice(0,8)}</H><T muted>{c.blocked?'Envio bloqueado':unread(c)?'Atividade não lida':'Sem atividade não lida'} · {c.updatedAt} UTC</T><Button label="Abrir conversa" onPress={()=>onOpen(c.id)}/></Card>)}{d.data?.items.length===0&&<T muted>Nenhuma conversa nesta página.</T>}<View style={styles.row}><Button secondary label="Anterior" disabled={offset===0} onPress={()=>O(Math.max(0,offset-30))}/><Button secondary label="Próxima" disabled={d.data?.nextOffset==null} onPress={()=>{if(d.data?.nextOffset!=null)O(d.data.nextOffset);}}/></View><Button secondary label="Atualizar conversas" onPress={d.reload}/></Screen>;
}
export function Chat({api,id,accountId,expectedRole,onClose}:{api:Api;id:string;accountId:string;expectedRole:'owner'|'member';onClose:()=>void}){
 const base=path(id),[before,Bf]=useState<string|null>(null),[draft,D]=useState(''),[notice,N]=useState(''),[report,R]=useState<Message|null>(null),[category,C]=useState('ABUSE'),[detail,Dt]=useState('');
 const a=useAction(),intent=useRef<Intent|null>(null);
 const d=usePolling(async()=>{
  const c=await api<{conversation:Conversation}>(base);
  if(c.conversation.role!==expectedRole)throw Error('Esta conversa pertence ao outro aplicativo.');
  const m=await api<MessagePage>(base+'/messages'+(before?'?before='+encodeURIComponent(before):''));
  return {conversation:c.conversation,page:m};
 },base+':'+expectedRole+':'+(before??'latest'),3000);
 const alive=useRef(true),closeRef=useRef(onClose);closeRef.current=onClose;
 useEffect(()=>{alive.current=true;const sub=AppState.addEventListener('change',s=>{if(s!=='active')closeRef.current();});return()=>{alive.current=false;sub.remove();};},[]);
 const list=useRef<ScrollView>(null),lastSeen=useRef('');
 const c=d.data?.conversation,items=d.data?.page.items??[],last=items.at(-1);
 useEffect(()=>{if(d.error){R(null);Dt('');}},[d.error]);
 useEffect(()=>{if(!before&&last&&last.seq!==lastSeen.current){lastSeen.current=last.seq;list.current?.scrollToEnd({animated:false});}},[before,last?.seq]);
 async function send(){
  if(!c||c.blocked||AppState.currentState!=='active')throw Error('Envio indisponível.');
  const body=textBody(draft);intent.current=intentFor(intent.current,body,randomUUID);
  await api<{message:Message}>(base+'/messages','POST',intent.current);
  intent.current=null;if(!alive.current)return;D('');N('Mensagem registrada pelo servidor.');Bf(null);d.reload();
 }
 function block(method:'POST'|'DELETE'){
  if(!c)return;const peer=uuid(c.peerId);
  Alert.alert(method==='POST'?'Bloquear mensagens?':'Remover seu bloqueio?','O bloqueio de mensagens é separado do bloqueio de chamadas.',[{text:'Voltar',style:'cancel'},{text:'Confirmar',onPress:()=>void a.run(async()=>{await api('/v1/messaging/blocks/'+peer,method,method==='POST'?{}:undefined);if(alive.current){N(method==='POST'?'Bloqueio registrado.':'Seu bloqueio foi removido. O outro participante ainda pode ter bloqueado o envio.');d.reload();}})}]);
 }
 async function mark(){if(!last)return;await api(base+'/read','POST',{seq:last.seq});if(alive.current){N('Leitura registrada até esta mensagem.');d.reload();}}
 async function submitReport(){if(!report)return;await api(base+'/report','POST',{messageId:uuid(report.id),category,detail});if(alive.current){R(null);Dt('');N('Denúncia registrada.');}}
 return <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined}><View style={styles.header}><H>{c?.channelName||'Conversa privada'}</H><T muted>{c?.blocked?'Envio bloqueado':'Mensagens privadas · teste'}</T><View style={styles.row}><Button secondary label="Voltar" onPress={onClose}/><Button secondary label="Atualizar" onPress={d.reload}/>{c&&<><Button secondary label="Bloquear" disabled={a.busy} onPress={()=>block('POST')}/><Button secondary label="Desbloquear" disabled={a.busy} onPress={()=>block('DELETE')}/></>}</View><Feedback busy={d.busy} error={d.error}/></View>
 <ScrollView ref={list} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll}>
 {d.data&&<><View style={styles.row}><Button secondary label="Mensagens anteriores" disabled={!d.data.page.hasMore||!items.length} onPress={()=>{const x=nextBefore(items);if(x)Bf(x);}}/><Button secondary label="Mais recentes" disabled={!before} onPress={()=>Bf(null)}/></View>{before&&<T muted>Histórico anterior. Volte às mais recentes para acompanhar novos envios.</T>}{items.map(m=><View key={m.id} style={{alignSelf:m.senderId===accountId?'flex-end':'flex-start',maxWidth:'88%',backgroundColor:m.senderId===accountId?'#55384e':colors.panel,borderRadius:12,padding:12,gap:6}}><T>{m.body}</T><T muted>{m.createdAt} UTC</T>{m.senderId!==accountId&&<Button secondary label="Denunciar" disabled={a.busy} onPress={()=>{R(m);C('ABUSE');Dt('');}}/>}</View>)}{!items.length&&<T muted>Nenhuma mensagem nesta página.</T>}{last&&c&&compareSeq(last.seq,c.readSeq)>0&&<Button secondary label="Marcar como lida até aqui" disabled={a.busy} onPress={()=>void a.run(mark)}/>}</>}
 {report&&<Card><H>Denunciar mensagem recebida</H><Choice label="Categoria" value={category} options={['AGE','CONSENT','ABUSE','PRIVACY','SPAM','OTHER'].map((v,i)=>({value:v,label:['Idade','Consentimento','Abuso','Privacidade','Spam','Outro'][i]}))} onChange={C}/><Field label="Descrição opcional" value={detail} onChangeText={Dt} multiline maxLength={1000}/><T muted>A mensagem denunciada ficará disponível à moderação.</T><Button label="Enviar denúncia" disabled={a.busy} onPress={()=>void a.run(submitReport)}/><Button secondary label="Cancelar" onPress={()=>R(null)}/></Card>}
 </ScrollView><View style={[styles.card,{borderRadius:0}]}>{!!notice&&<T muted>{notice}</T>}<Feedback {...a}/><Field label="Mensagem" value={draft} onChangeText={D} multiline maxLength={2000} editable={!a.busy&&!!c&&!c.blocked}/><T muted>{draft.length}/2000</T><Button label="Enviar" disabled={a.busy||!c||c.blocked||!draft.trim()} onPress={()=>void a.run(send)}/><T muted>Sem anexos ou recibo de leitura do destinatário. Se o envio falhar, tente novamente sem alterar o texto.</T></View></KeyboardAvoidingView>;
}
