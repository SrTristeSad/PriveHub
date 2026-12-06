import {Inbox,Chat} from './src/Messages';
import {registerGlobals} from '@livekit/react-native';
import {RoomScreen,MediaRoom,RoomMode} from './src/RoomScreen';
import {Calls} from './src/Calls';
import React,{useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {Alert,AppState,BackHandler,Pressable,ScrollView,StatusBar,Text,View} from 'react-native';
import {SafeAreaProvider,SafeAreaView} from 'react-native-safe-area-context';
import {apiClient,eligible,gatewayUrl,login,uuid} from './src/api';
import type {Account} from './src/types';
import {Button,Card,Feedback,Field,H,Screen,T,Toggle,useAction,styles,colors} from './src/ui';
import {Feed,Explore,ChannelPage,PostPage,Subscriptions} from './src/Content';
import {AccountPage,Lives} from './src/Account';
registerGlobals();
type Session={token:string;account:Account};
type Tab='feed'|'explore'|'lives'|'subscriptions'|'calls'|'messages'|'account';
type Route={kind:'channel'|'post'|'chat';id:string};
function Login({onLogin,message}:{onLogin:(s:Session)=>void;message:string}){
 const [email,E]=useState(''),[password,P]=useState(''),[name,N]=useState(''),[register,R]=useState(false),[adult,A]=useState(false),[notice,M]=useState('');const a=useAction();
 return <Screen><Text style={styles.title}>PriveHub</Text><T muted>Uma conta, vários canais · versão experimental</T><Card><H>{register?'Criar conta':'Entrar'}</H>{register&&<Field label="Nome" value={name} onChangeText={N} maxLength={120}/>}<Field label="E-mail" value={email} onChangeText={E} keyboardType="email-address" autoCapitalize="none" autoComplete="email"/><Field label="Senha" value={password} onChangeText={P} secureTextEntry autoCapitalize="none" autoComplete={register?'new-password':'current-password'}/>{register&&<Toggle label="Declaro ter 18 anos ou mais" value={adult} onChange={A}/>}<Feedback {...a}/>{!!notice&&<T>{notice}</T>}{!!message&&<Text style={styles.error}>{message}</Text>}<Button label={register?'Cadastrar':'Entrar'} disabled={a.busy} onPress={()=>void a.run(async()=>{
  gatewayUrl();if(!email.trim()||!password)throw Error('Informe e-mail e senha.');
  if(register){if(!adult||!name.trim())throw Error('Informe o nome e confirme a maioridade.');await apiClient(null)('/v1/identity/register','POST',{name,email,password,adultDeclared:true});P('');R(false);M('Conta criada. Entre para consultar a verificação.');}
  else{const s=await login(email,password);P('');onLogin(s);}
 })}/><Button secondary label={register?'Já tenho conta':'Criar conta'} disabled={a.busy} onPress={()=>{R(!register);P('');M('');}}/></Card><T muted>Uso restrito a adultos com maioridade verificada. Use dados fictícios nesta versão.</T></Screen>;
}
function Main(){
 const [session,S]=useState<Session|null>(null),[tab,Tb]=useState<Tab>('feed'),[stack,St]=useState<Route[]>([]),[message,M]=useState(''),[foreground,F]=useState(AppState.currentState==null||AppState.currentState==='active'),[checking,C]=useState(false),[checkError,CE]=useState(''),[media,setMedia]=useState<{info:MediaRoom;mode:RoomMode}|null>(null);
 const live=useRef<Session|null>(null);live.current=session;
 const clear=useCallback((msg='')=>{live.current=null;S(null);St([]);setMedia(null);Tb('feed');C(false);CE('');M(msg);},[]);
 const token=session?.token??null;
 const unauthorized=useCallback(()=>{if(live.current?.token===token)clear('Sessão encerrada. Entre novamente.');},[token,clear]);
 const api=useMemo(()=>apiClient(token,unauthorized),[token,unauthorized]);
 const refresh=useCallback(async()=>{
  if(!token)return;
  const d=await api<{account:Account}>('/v1/identity/me');
  if(live.current?.token!==token)return;
  if(d.account.status!=='ACTIVE'||d.account.role!=='USER'){clear('Conta indisponível.');return;}
  S({token,account:d.account});if(!eligible(d.account)){St([]);setMedia(null);}
 },[token,api,clear]);
 const recheck=useCallback(async()=>{
  if(!token)return;C(true);CE('');
  try{await refresh();}catch(e){if(live.current?.token===token)CE(e instanceof Error?e.message:'Não foi possível validar a sessão.');}
  finally{if(live.current?.token===token)C(false);}
 },[token,refresh]);
 useEffect(()=>{const sub=AppState.addEventListener('change',s=>{F(s==='active');if(s!=='active'){St([]);setMedia(null);C(true);}else void recheck();});return()=>sub.remove();},[recheck]);
 const back=useCallback(()=>St(s=>s.slice(0,-1)),[]);
 const closeChat=useCallback(()=>St(s=>s.at(-1)?.kind==='chat'?s.slice(0,-1):s),[]);
 useEffect(()=>{const sub=BackHandler.addEventListener('hardwareBackPress',()=>{if(!stack.length)return false;back();return true;});return()=>sub.remove();},[stack.length,back]);
 const open=(kind:Route['kind'],id:string)=>{if(live.current?.token!==token||AppState.currentState!=='active')return;const checked=uuid(id);St(s=>s.at(-1)?.kind===kind&&s.at(-1)?.id===checked?s:[...s.slice(-9),{kind,id:checked}]);};
 const onPost=(id:string)=>open('post',id),onChannel=(id:string)=>open('channel',id),onChat=(id:string)=>open('chat',id);
 const logout=()=>Alert.alert('Sair?','A sessão local será encerrada.',[{text:'Cancelar'},{text:'Sair',onPress:()=>{const old=live.current;clear();if(old)void apiClient(old.token)('/v1/identity/logout','POST').catch(()=>{if(!live.current)M('Sessão local encerrada; revogação remota não confirmada.');});}}]);
 if(!foreground)return <View style={styles.root}/>;
 if(!session)return <Login message={message} onLogin={s=>{live.current=s;S(s);St([]);C(false);CE('');M('');}}/>;
 if(checking||checkError)return <Screen><H>Validando sessão</H><Feedback busy={checking} error={checkError}/><Button secondary label="Tentar novamente" disabled={checking} onPress={()=>void recheck()}/><Button secondary label="Sair" onPress={logout}/></Screen>;
 if(!eligible(session.account))return <Pending account={session.account} refresh={refresh} logout={logout}/>;
 if(media)return <RoomScreen key={media.info.id} api={api} token={session.token} info={media.info} mode={media.mode} onClose={()=>setMedia(null)}/>;
 const openMedia=(info:MediaRoom,mode:RoomMode)=>{if(live.current?.token===token&&AppState.currentState==='active')setMedia({info,mode});};
 const route=stack.at(-1);
 if(route?.kind==='chat')return <Chat key={route.id} api={api} id={route.id} accountId={session.account.id} expectedRole="member" onClose={closeChat}/>;
 const tabs:{id:Tab;label:string}[]=[{id:'feed',label:'Início'},{id:'explore',label:'Explorar'},{id:'lives',label:'Lives'},{id:'subscriptions',label:'Assinaturas'},{id:'calls',label:'Chamadas'},{id:'messages',label:'Mensagens'},{id:'account',label:'Conta'}];
 return <><View style={styles.header}><Text style={styles.title}>PriveHub</Text><T muted>REDE MULTICANAL · TESTE</T></View><View style={{flex:1}} key={route?route.kind+':'+route.id:tab}>
 {route?.kind==='channel'?<ChannelPage api={api} id={route.id} accountId={session.account.id} onPost={onPost} onChannel={onChannel} onBack={back} onCall={r=>openMedia(r,'CALL')} onChat={onChat}/>:route?.kind==='post'?<PostPage api={api} id={route.id} token={session.token} onBack={back} onChannel={onChannel}/>:tab==='feed'?<Feed api={api} onPost={onPost} onChannel={onChannel}/>:tab==='explore'?<Explore api={api} onChannel={onChannel}/>:tab==='lives'?<Lives api={api} accountId={session.account.id} onChannel={onChannel} onWatch={r=>openMedia(r,'WATCH')}/>:tab==='subscriptions'?<Subscriptions api={api} onChannel={onChannel}/>:tab==='calls'?<Calls api={api} accountId={session.account.id} onOpen={r=>openMedia(r,'CALL')}/>:tab==='messages'?<Inbox api={api} onOpen={onChat}/>:<AccountPage api={api} account={session.account} onRefresh={refresh} onLogout={logout} onChannel={onChannel} onPost={onPost} onChat={onChat}/>}
 </View><ScrollView horizontal style={{flexGrow:0,backgroundColor:colors.panel}} contentContainerStyle={styles.nav} showsHorizontalScrollIndicator={false}>{tabs.map(t=><Pressable key={t.id} accessibilityRole="tab" accessibilityState={{selected:tab===t.id&&!route}} style={[styles.tab,{minWidth:84}]} onPress={()=>{St([]);Tb(t.id);}}><Text style={[styles.tabText,tab===t.id&&!route&&styles.selected]}>{t.label}</Text></Pressable>)}</ScrollView></>;
}
function Pending({account,refresh,logout}:{account:Account;refresh:()=>Promise<void>;logout:()=>void}){
 const a=useAction();
 return <Screen><H>Verificação de maioridade</H><Card><T>{account.name}</T><T>Estado: {account.ageStatus}</T><T muted>É necessário aguardar a verificação administrativa. Não envie documentos ou dados pessoais em campos de texto.</T><Feedback {...a}/><Button label="Consultar situação" disabled={a.busy} onPress={()=>void a.run(refresh)}/><Button secondary label="Sair" onPress={logout}/></Card></Screen>;
}
export default function App(){return <SafeAreaProvider><SafeAreaView style={styles.root}><StatusBar barStyle="light-content" backgroundColor={colors.bg}/><Main/></SafeAreaView></SafeAreaProvider>;}
