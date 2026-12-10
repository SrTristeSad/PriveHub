import type {GiftEvent} from './GiftHistory';
import {LiveEngagement} from './LiveEngagement';
import {useLiveSignal} from './live-signal';
import React,{useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {AppState,PanResponder,Pressable,ScrollView,StyleSheet,Text,TextInput,View,useWindowDimensions} from 'react-native';
import {randomUUID} from 'expo-crypto';
import type {Api} from './api';
import {uuid,errorText} from './api';
import {Button,Choice,Field,Feedback,H,T,useAction,styles,colors} from './ui';
import {overlay,opacity} from './live-model';
import type {LiveComment,OverlayComment} from './live-model';
type ChatState={gifts:GiftEvent[];hearts:number;canReact:boolean;enabled:boolean;muted:boolean;canSend:boolean;host:boolean;items:LiveComment[];mutes:{messageId:string;sender:string}[];serverTime:string;hasMore:boolean};
type Action='REMOVE'|'MUTE'|'UNMUTE';
export function LiveChat({api,token,roomId}:{api:Api;token:string;roomId:string}){
 const path='/v1/realtime/rooms/'+uuid(roomId)+'/chat';
 const [data,D]=useState<ChatState|null>(null),[older,Older]=useState<ChatState|null>(null),[error,E]=useState(''),[draft,F]=useState(''),[notice,N]=useState('');
 const [history,Hs]=useState(false),[pages,Pages]=useState<string[]>([]),[selected,Sel]=useState<LiveComment|null>(null),[report,R]=useState(false),[category,C]=useState('ABUSE'),[detail,Dt]=useState(''),[moderate,M]=useState(false);
 const [visible,V]=useState<OverlayComment[]>([]),[now,Now]=useState(Date.now());
 const a=useAction(),intent=useRef<{body:string;requestId:string}|null>(null),alive=useRef(false),epoch=useRef(0),running=useRef(false),queued=useRef(false);
 const high=useRef<string|null>(null),buffer=useRef<OverlayComment[]>([]),cursor=pages.at(-1)??null,cursorRef=useRef(cursor);cursorRef.current=cursor;
 const {height}=useWindowDimensions();
 const poll=useCallback(async function update(){
  if(!alive.current||AppState.currentState!=='active')return;
  if(running.current){queued.current=true;return;}
  running.current=true;const current=epoch.current,before=cursorRef.current;
  try{
   const latest=await api<ChatState>(path);
   const old=before?await api<ChatState>(path+'?before='+encodeURIComponent(before)):null;
   if(alive.current&&current===epoch.current){
    const timestamp=Date.now(),next=overlay(buffer.current,latest.items,high.current,latest.serverTime,timestamp);
    high.current=next.high;buffer.current=next.items;V(next.items);Now(timestamp);
    D(latest);Older(old);E('');
    Sel(s=>s&&[...latest.items,...(old?.items??[])].some(m=>m.id===s.id)?s:null);
   }
  }catch(e){if(alive.current&&current===epoch.current){D(null);Older(null);buffer.current=[];V([]);Sel(null);R(false);Dt('');E(errorText(e));}}
  finally{running.current=false;if(queued.current){queued.current=false;if(alive.current)void update();}}
 },[api,path]);
 useEffect(()=>{
  alive.current=true;void poll();const fade=setInterval(()=>Now(Date.now()),250);
  const sub=AppState.addEventListener('change',s=>{if(s!=='active'){epoch.current++;D(null);Older(null);buffer.current=[];V([]);F('');Sel(null);R(false);Dt('');intent.current=null;}else void poll();});
  return()=>{alive.current=false;epoch.current++;queued.current=false;clearInterval(fade);sub.remove();};
 },[poll]);
 useEffect(()=>{epoch.current++;Older(null);Sel(null);R(false);void poll();},[cursor,poll]);
 const socketConnected=useLiveSignal(roomId,token,poll);
 useEffect(()=>{const timer=setInterval(poll,socketConnected?15000:5000);return()=>clearInterval(timer);},[poll,socketConnected]);
 const refresh=()=>{epoch.current++;void poll();};
 const openHistory=useCallback(()=>{Hs(true);Sel(null);R(false);},[]);
 const closeHistory=useCallback(()=>{Hs(false);Pages([]);Sel(null);R(false);M(false);},[]);
 const swipe=useMemo(()=>PanResponder.create({
  onMoveShouldSetPanResponder:(_,g)=>Math.abs(g.dy)>12&&Math.abs(g.dy)>Math.abs(g.dx)*1.5,
  onPanResponderRelease:(_,g)=>{if(g.dy< -30)openHistory();}
 }),[openHistory]);
 const down=useMemo(()=>PanResponder.create({onMoveShouldSetPanResponder:(_,g)=>g.dy>12&&g.dy>Math.abs(g.dx)*1.5,onPanResponderRelease:(_,g)=>{if(g.dy>30)closeHistory();}}),[closeHistory]);
 async function send(){
  if(!data?.canSend||AppState.currentState!=='active')throw Error('Envio indisponível.');
  const body=draft.trim();if(!body||body.length>500||/[\u0000-\u001f\u007f]/.test(body))throw Error('Escreva até 500 caracteres, sem quebras de linha.');
  if(intent.current?.body!==body)intent.current={body,requestId:randomUUID()};
  await api(path,'POST',intent.current);intent.current=null;if(alive.current){F('');N('');refresh();}
 }
 async function action(mid:string,kind:Action){await api(path+'/moderation','POST',{messageId:uuid(mid),action:kind});if(alive.current){Sel(null);N('Moderação registrada.');refresh();}}
 const page=cursor?older:data;
 const active=visible.filter(x=>x.until>now);
 const choose=(m:LiveComment)=>{Hs(true);Sel(m);R(false);Dt('');};
 return <View style={s.layer} pointerEvents="box-none">
 {history?<View style={[s.history,{maxHeight:height*.57}]}>
  <View {...down.panHandlers} style={s.historyHeader}><H>Comentários</H><Pressable accessibilityRole="button" accessibilityLabel="Fechar comentários anteriores" onPress={closeHistory}><Text style={s.link}>Fechar</Text></Pressable></View>
  {data?.host&&<View style={styles.row}><Button secondary label={data.enabled?'Pausar comentários':'Reabrir comentários'} disabled={a.busy} onPress={()=>void a.run(async()=>{await api(path+'/settings','PATCH',{enabled:!data.enabled});refresh();})}/><Button secondary label={moderate?'Ocultar silenciados':'Silenciados'} onPress={()=>M(!moderate)}/></View>}
  <ScrollView keyboardShouldPersistTaps="handled" style={{flexGrow:0}} contentContainerStyle={{gap:8}}>
   {moderate&&data?.host&&data.mutes.map(x=><View key={x.messageId} style={styles.row}><T>{x.sender}</T><Button secondary label="Reativar" disabled={a.busy} onPress={()=>void a.run(()=>action(x.messageId,'UNMUTE'))}/></View>)}
   {!page&&!error&&<T muted>Consultando comentários…</T>}
   {page?.items.map(m=><Pressable key={m.id} accessibilityRole="button" accessibilityLabel={m.sender+': '+m.body+'. Opções'} onPress={()=>choose(m)} style={s.historyItem}><Text style={s.sender}>{m.sender}{m.own?' · você':''}</Text><T>{m.body}</T></Pressable>)}
   {page?.items.length===0&&<T muted>Nenhum comentário nesta página.</T>}
   {selected&&<View style={s.options}><T>{selected.sender}: {selected.body}</T>{!selected.own&&<Button secondary label="Denunciar" disabled={a.busy} onPress={()=>{R(true);C('ABUSE');Dt('');}}/>}{data?.host&&<><Button secondary label="Remover comentário" disabled={a.busy} onPress={()=>void a.run(()=>action(selected.id,'REMOVE'))}/>{!selected.host&&<Button secondary label="Silenciar participante" disabled={a.busy} onPress={()=>void a.run(()=>action(selected.id,'MUTE'))}/>}</>}
   {report&&<><Choice label="Motivo" value={category} options={['AGE','CONSENT','ABUSE','PRIVACY','SPAM','OTHER'].map((v,i)=>({value:v,label:['Idade','Consentimento','Abuso','Privacidade','Spam','Outro'][i]}))} onChange={C}/><Field label="Descrição opcional" value={detail} onChangeText={Dt} maxLength={1000}/><Button label="Enviar denúncia" disabled={a.busy} onPress={()=>void a.run(async()=>{await api(path+'/report','POST',{messageId:uuid(selected.id),category,detail});if(alive.current){R(false);Sel(null);Dt('');N('Denúncia registrada.');}})}/></>}<Button secondary label="Cancelar opções" onPress={()=>{Sel(null);R(false);}}/></View>}
  </ScrollView>
  <View style={styles.row}><Button secondary label="Mais antigos" disabled={!page?.hasMore||!page.items.length} onPress={()=>{if(page?.items[0])Pages(x=>[...x,page.items[0].seq]);}}/><Button secondary label="Mais recentes" disabled={!pages.length} onPress={()=>Pages(x=>x.slice(0,-1))}/></View>
 </View>:<View {...swipe.panHandlers} accessibilityLabel="Área de comentários. Deslize para cima para consultar anteriores." accessibilityActions={[{name:'showHistory',label:'Consultar comentários anteriores'}]} onAccessibilityAction={e=>{if(e.nativeEvent.actionName==='showHistory')openHistory();}} accessible={active.length===0} style={s.floating}>
  {active.map(x=><Pressable key={x.comment.id} onLongPress={()=>choose(x.comment)} style={{opacity:opacity(x.until,now)}}><Text numberOfLines={3} style={s.comment}><Text style={s.sender}>{x.comment.sender}: </Text>{x.comment.body}</Text></Pressable>)}
  <View style={s.grab} accessibilityElementsHidden importantForAccessibility="no"/>
 </View>}
 {!socketConnected&&data&&<Text style={s.notice}>Reconectando chat · atualização periódica</Text>}
 {data&&<LiveEngagement api={api} roomId={roomId} hearts={data.hearts} canReact={data.canReact} host={data.host} gifts={data.gifts??[]} onChanged={refresh}/>}
 {!!error&&<Text accessibilityRole="alert" style={s.notice}>{error}</Text>}{!!a.error&&<Text accessibilityRole="alert" style={s.notice}>{a.error}</Text>}{!!notice&&<Text style={s.notice}>{notice}</Text>}
 {data&&!data.canSend&&<Text style={s.notice}>{data.muted?'Você está silenciado.':'Comentários pausados.'}</Text>}
 <View style={s.composer}><TextInput accessibilityLabel="Comentar" placeholder="Comentar..." placeholderTextColor="#ccc" style={s.input} value={draft} onChangeText={F} maxLength={500} editable={!!data?.canSend&&!a.busy} returnKeyType="send" onSubmitEditing={()=>{if(draft.trim()&&data?.canSend&&!a.busy)void a.run(send);}}/><Pressable accessibilityRole="button" accessibilityLabel="Enviar comentário" disabled={!data?.canSend||a.busy||!draft.trim()} onPress={()=>void a.run(send)} style={[s.send,(!data?.canSend||a.busy||!draft.trim())&&{opacity:.45}]}><Text style={s.sendText}>➤</Text></Pressable></View>
 </View>;
}
const s=StyleSheet.create({
 layer:{position:'absolute',left:0,right:0,bottom:0,paddingHorizontal:12,paddingBottom:12,gap:8},
 floating:{minHeight:76,maxWidth:'88%',justifyContent:'flex-end',gap:6,paddingVertical:8},
 comment:{color:'#fff',fontSize:14,lineHeight:20,textShadowColor:'#000',textShadowOffset:{width:0,height:1},textShadowRadius:4},
 sender:{color:'#f6bbdf',fontWeight:'700',fontSize:14},
 grab:{width:28,height:3,borderRadius:2,backgroundColor:'#ffffff70',alignSelf:'flex-start'},
 history:{backgroundColor:'#14151deF',borderRadius:14,padding:12,gap:10},
 historyHeader:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',paddingVertical:8},
 historyItem:{paddingVertical:6,borderBottomWidth:1,borderColor:'#ffffff22',gap:3},
 link:{color:'#f6bbdf',fontWeight:'700',padding:8},options:{backgroundColor:'#292a35',padding:12,borderRadius:10,gap:8},
 composer:{flexDirection:'row',alignItems:'center',gap:8},
 input:{flex:1,color:'#fff',backgroundColor:'#171821bb',paddingHorizontal:16,paddingVertical:10,borderRadius:24,minHeight:44,fontSize:15},
 send:{backgroundColor:'#e3a6cf',borderRadius:24,width:44,height:44,alignItems:'center',justifyContent:'center'},sendText:{fontSize:22,color:'#211322',fontWeight:'bold'},
 notice:{backgroundColor:'#171821cc',color:'#fff',padding:7,borderRadius:6,fontSize:12}
});
