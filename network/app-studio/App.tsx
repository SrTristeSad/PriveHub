import {Inbox,Chat} from './src/Messages';
import {registerGlobals} from '@livekit/react-native';
import {RoomScreen,MediaRoom,RoomMode} from './src/RoomScreen';
import React,{useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {Alert,AppState,BackHandler,Pressable,ScrollView,StatusBar,Text,View} from 'react-native';
import {SafeAreaProvider,SafeAreaView} from 'react-native-safe-area-context';
import {apiClient,eligible,errorText,gatewayUrl,login,uuid} from './src/api';
import type {Account,Channel} from './src/types';
import {Button,Card,Feedback,Field,H,Screen,T,Toggle,useAction,styles,colors} from './src/ui';
import {Channels,Overview,Plans,Posts,Subscribers} from './src/Studio';
import {Realtime} from './src/Realtime';
import {AccountPage} from './src/Account';
registerGlobals();
type Session={token:string;account:Account};
type Tab='home'|'posts'|'plans'|'subscribers'|'realtime'|'messages'|'account';
function Login({onLogin}:{onLogin:(s:Session)=>void}){
 const [email,E]=useState(''),[password,P]=useState(''),[name,N]=useState(''),[register,R]=useState(false),[adult,A]=useState(false),[notice,M]=useState('');const a=useAction();
 return <Screen><Text style={styles.title}>PriveHub Studio</Text><T muted>Espaço dos criadores · ambiente experimental</T><Card><H>{register?'Criar conta':'Entrar'}</H>{register&&<Field label="Nome" value={name} onChangeText={N} maxLength={120}/>}<Field label="E-mail" value={email} onChangeText={E} autoCapitalize="none" keyboardType="email-address" autoComplete="email"/><Field label="Senha" value={password} onChangeText={P} secureTextEntry autoCapitalize="none" autoComplete={register?'new-password':'current-password'}/>{register&&<Toggle label="Declaro ter 18 anos ou mais" value={adult} onChange={A}/>}<Feedback {...a}/>{!!notice&&<T>{notice}</T>}<Button label={register?'Cadastrar':'Entrar'} disabled={a.busy} onPress={()=>void a.run(async()=>{
  gatewayUrl();if(!email.trim()||!password)throw Error('Informe e-mail e senha.');
  if(register){if(!adult||!name.trim())throw Error('Nome e declaração de maioridade necessários.');await apiClient(null)('/v1/identity/register','POST',{name,email,password,adultDeclared:true});P('');R(false);M('Conta criada. Entre e aguarde verificação administrativa.');}
  else{const session=await login(email,password);P('');onLogin(session);}
 })}/><Button secondary label={register?'Já tenho conta':'Criar conta'} disabled={a.busy} onPress={()=>{R(!register);M('');P('');}}/></Card><T muted>Verificação de maioridade e aprovação de criador são obrigatórias. Use apenas dados fictícios no desenvolvimento.</T></Screen>;
}
function Main(){
 const [session,S]=useState<Session|null>(null),[channel,C]=useState<Channel|null>(null),[tab,Tb]=useState<Tab>('home'),[message,M]=useState(''),[transferring,setTransferring]=useState(false),[media,setMedia]=useState<{info:MediaRoom;mode:RoomMode}|null>(null),[chat,setChat]=useState<string|null>(null);
 const live=useRef<Session|null>(null);live.current=session;
 const clear=useCallback((msg='')=>{live.current=null;S(null);C(null);Tb('home');setTransferring(false);setMedia(null);setChat(null);M(msg);},[]);
 const token=session?.token??null;
 const onUnauthorized=useCallback(()=>{if(live.current?.token===token)clear('Sessão encerrada. Entre novamente.');},[token,clear]);
 const api=useMemo(()=>apiClient(token,onUnauthorized),[token,onUnauthorized]);
 const refresh=useCallback(async()=>{
  if(!token)return;
  const d=await api<{account:Account}>('/v1/identity/me');
  if(live.current?.token!==token)return;
  if(d.account.role!=='USER'||d.account.status!=='ACTIVE'){clear('Conta indisponível.');return;}
  S({token,account:d.account});if(!eligible(d.account)){C(null);setMedia(null);setChat(null);}
 },[token,api,clear]);
 useEffect(()=>{if(!token)return;const sub=AppState.addEventListener('change',state=>{if(state==='active')void refresh().catch(()=>{});else setChat(null);});return()=>sub.remove();},[token,refresh]);
 const closeChat=useCallback(()=>setChat(null),[]);
 useEffect(()=>{if(!chat)return;const sub=BackHandler.addEventListener('hardwareBackPress',()=>{closeChat();return true;});return()=>sub.remove();},[chat,closeChat]);
 const logout=()=>Alert.alert('Sair do Studio?','A sessão local será encerrada. Conclua uploads antes de sair.',[{text:'Cancelar'},{text:'Sair',onPress:()=>{const old=live.current;clear();if(old)void apiClient(old.token)('/v1/identity/logout','POST').catch(()=>{M('Sessão local encerrada; revogação remota não confirmada.');});}}]);
 if(!session)return <><Login onLogin={s=>{live.current=s;S(s);C(null);M('');}}/>{!!message&&<Text style={[styles.error,{padding:16}]}>{message}</Text>}</>;
 const account=session.account;
 if(!eligible(account))return <Pending api={api} account={account} refresh={refresh} logout={logout}/>;
 if(media)return <RoomScreen key={media.info.id} api={api} token={session.token} info={media.info} mode={media.mode} onClose={()=>setMedia(null)}/>;
 if(chat)return <Chat key={chat} api={api} id={chat} accountId={account.id} expectedRole="owner" onClose={closeChat}/>;
 const openChat=(id:string)=>{if(live.current?.token===token&&AppState.currentState==='active')setChat(uuid(id));};
 const tabs:{id:Tab;label:string}[]=[{id:'home',label:'Início'},{id:'posts',label:'Conteúdo'},{id:'plans',label:'Planos'},{id:'subscribers',label:'Assinantes'},{id:'realtime',label:'Lives'},{id:'messages',label:'Mensagens'},{id:'account',label:'Conta'}];
 if(!channel)return <><View style={styles.header}><T muted>PRIVEHUB STUDIO</T><View style={[styles.row,{justifyContent:'space-between'}]}><H>Olá, {account.name}</H><Button secondary label="Sair" onPress={logout}/></View></View><Channels api={api} onSelect={c=>{if(live.current?.token===token){C(c);Tb('home');}}}/></>;
 return <><View style={styles.header}><T muted>PRIVEHUB STUDIO · TESTE</T><View style={[styles.row,{justifyContent:'space-between'}]}><H>{channel.name}</H><Button secondary label="Trocar canal" disabled={transferring} onPress={()=>{C(null);Tb('home');}}/><Button secondary label="Sair" disabled={transferring} onPress={logout}/></View></View><View style={{flex:1}} key={channel.id+':'+tab}>
 {tab==='home'&&<Overview api={api} channel={channel} onUpdate={c=>{if(live.current?.token===token)C(c);}}/>}
 {tab==='posts'&&<Posts api={api} channel={channel} token={session.token} onUnauthorized={onUnauthorized} onTransfer={v=>{if(live.current?.token===token)setTransferring(v);}}/>}
 {tab==='plans'&&<Plans api={api} channel={channel}/>}
 {tab==='subscribers'&&<Subscribers api={api} channel={channel}/>}
 {tab==='realtime'&&<Realtime api={api} channel={channel} onOpen={(info,mode)=>{if(live.current?.token===token&&AppState.currentState==='active')setMedia({info,mode});}}/>}
 {tab==='messages'&&<Inbox api={api} channelId={channel.id} onOpen={openChat}/>}
 {tab==='account'&&<AccountPage api={api} account={account} onRefresh={refresh} onChat={openChat}/>}
 </View><ScrollView horizontal style={{flexGrow:0,backgroundColor:colors.panel}} contentContainerStyle={styles.nav} showsHorizontalScrollIndicator={false}>{tabs.map(x=><Pressable key={x.id} accessibilityRole="tab" disabled={transferring} accessibilityState={{selected:tab===x.id,disabled:transferring}} style={[styles.tab,{minWidth:84}]} onPress={()=>Tb(x.id)}><Text style={[styles.tabText,tab===x.id&&styles.selected]}>{x.label}</Text></Pressable>)}</ScrollView></>;
}
function Pending({api,account,refresh,logout}:{api:ReturnType<typeof apiClient>;account:Account;refresh:()=>Promise<void>;logout:()=>void}){
 const a=useAction();
 return <Screen><Text style={styles.title}>Sua verificação</Text><Card><H>{account.name}</H><T>Maioridade: {account.ageStatus}</T><T>Criador: {account.creatorStatus}</T><T muted>O administrador precisa validar sua maioridade e aprovação. Não envie documentos por campos de texto.</T>{account.ageStatus==='VERIFIED'&&['NONE','REJECTED'].includes(account.creatorStatus)&&<Button label="Solicitar aprovação de criador" disabled={a.busy} onPress={()=>void a.run(async()=>{await api('/v1/identity/creator/request','POST',{});await refresh();})}/>}<Feedback {...a}/><Button secondary label="Consultar situação" disabled={a.busy} onPress={()=>void a.run(refresh)}/><Button secondary label="Sair" onPress={logout}/></Card></Screen>;
}
export default function App(){return <SafeAreaProvider><SafeAreaView style={styles.root}><StatusBar barStyle="light-content" backgroundColor={colors.bg}/><Main/></SafeAreaView></SafeAreaProvider>;}
