import React,{useEffect,useRef,useState} from 'react';
import {AccessibilityInfo,Animated,AppState,Pressable,StyleSheet,Text,View} from 'react-native';
import {randomUUID} from 'expo-crypto';
import type {Api} from './api';
import {uuid,errorText} from './api';
import {Button,H,T} from './ui';
import {heartBurst,giftPrice} from './engagement-model';

type Gift={id:string;name:string;symbol:string;credits:number};
type Catalog={mode:'TEST';purchaseEnabled:false;items:Gift[]};
type Particle={id:number;progress:Animated.Value;animation:Animated.CompositeAnimation;offset:number};
export function LiveEngagement({api,roomId,hearts,canReact,host,onChanged}:{api:Api;roomId:string;hearts:number;canReact:boolean;host:boolean;onChanged:()=>void}){
 const path='/v1/realtime/rooms/'+uuid(roomId)+'/chat';
 const [particles,P]=useState<Particle[]>([]),[reduced,R]=useState(true),[busy,B]=useState(false),[error,E]=useState(''),[cooldown,C]=useState(false);
 const [open,O]=useState(false),[catalog,G]=useState<Catalog|null>(null),[balance,V]=useState<number|null>(null),[loading,L]=useState(false),[catalogError,CE]=useState('');
 const high=useRef<number|null>(null),sequence=useRef(0),running=useRef<Particle[]>([]),alive=useRef(false),pending=useRef<string|null>(null),sending=useRef(false),timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined),epoch=useRef(0);
 useEffect(()=>{
  alive.current=true;void AccessibilityInfo.isReduceMotionEnabled().then(x=>{if(alive.current)R(x);}).catch(()=>{});
  const sub=AccessibilityInfo.addEventListener('reduceMotionChanged',R);
  const state=AppState.addEventListener('change',x=>{if(x!=='active'){epoch.current++;O(false);G(null);V(null);pending.current=null;for(const p of running.current)p.animation.stop();running.current=[];P([]);}});
  return()=>{alive.current=false;epoch.current++;clearTimeout(timer.current);sub.remove();state.remove();for(const p of running.current)p.animation.stop();running.current=[];};
 },[]);
 useEffect(()=>{
  const next=heartBurst(high.current,hearts);high.current=next.high;
  if(reduced||AppState.currentState!=='active'||!next.count)return;
  const fresh:Particle[]=[];
  for(let i=0;i<Math.min(next.count,Math.max(0,12-running.current.length));i++){
   const progress=new Animated.Value(0),id=++sequence.current;
   const animation=Animated.timing(progress,{toValue:1,duration:1400+i*100,useNativeDriver:true});
   fresh.push({id,progress,animation,offset:(id%5-2)*11});
  }
  running.current=[...running.current,...fresh];P(running.current);
  for(const p of fresh)p.animation.start(()=>{running.current=running.current.filter(x=>x.id!==p.id);if(alive.current)P(running.current);});
 },[hearts,reduced]);
 useEffect(()=>{
  if(!open)return;
  let active=true;L(true);CE('');G(null);V(null);
  void Promise.allSettled([api<Catalog>(path+'/gifts'),api<{mode:string;availableCredits:number}>('/v1/wallet/me')]).then(([g,w])=>{
   if(!active)return;
   if(g.status==='fulfilled'&&g.value.mode==='TEST'&&g.value.purchaseEnabled===false&&Array.isArray(g.value.items)&&g.value.items.every(x=>typeof x.id==='string'&&typeof x.name==='string'&&typeof x.symbol==='string'&&giftPrice(x.credits)))G(g.value);
   else CE('Catálogo indisponível.');
   if(w.status==='fulfilled'&&w.value.mode==='TEST'&&Number.isSafeInteger(w.value.availableCredits)&&w.value.availableCredits>=0)V(w.value.availableCredits);
   L(false);
  });
  return()=>{active=false;};
 },[open,api,path]);
 async function react(){
  if(!canReact||host||sending.current||cooldown||AppState.currentState!=='active')return;
  const current=epoch.current;sending.current=true;B(true);E('');
  pending.current??=randomUUID();
  try{
   await api<{accepted:true}>(path+'/reaction','POST',{kind:'HEART',requestId:pending.current});
   if(alive.current&&current===epoch.current){pending.current=null;onChanged();}
  }catch(e){if(alive.current&&current===epoch.current)E(errorText(e));}
  finally{sending.current=false;if(alive.current){B(false);C(true);clearTimeout(timer.current);timer.current=setTimeout(()=>{if(alive.current)C(false);},1000);}}
 }
 return <View pointerEvents="box-none" style={s.root}>
  <View pointerEvents="none" style={s.animation}>{particles.map(p=><Animated.Text key={p.id} style={[s.particle,{opacity:p.progress.interpolate({inputRange:[0,.65,1],outputRange:[1,.85,0]}),transform:[{translateY:p.progress.interpolate({inputRange:[0,1],outputRange:[0,-160]})},{translateX:p.progress.interpolate({inputRange:[0,1],outputRange:[0,p.offset]})},{scale:p.progress.interpolate({inputRange:[0,.25,1],outputRange:[.6,1.2,.8]})}]}]}>♥</Animated.Text>)}</View>
  {open&&<View style={s.catalog}><H>Presentes virtuais</H><T muted>Catálogo de teste · envio indisponível</T><T>{balance===null?'Saldo indisponível':'Saldo fictício: '+balance+' créditos'}</T>{loading&&<T muted>Consultando…</T>}{!!catalogError&&<T>{catalogError}</T>}<View style={s.grid}>{catalog?.items.map(g=><View key={g.id} style={s.gift}><Text style={s.symbol}>{g.symbol}</Text><T>{g.name}</T><T muted>{g.credits} créditos</T></View>)}</View><T muted>Nenhum crédito será debitado. A compra será habilitada após integração com a carteira.</T><Button secondary label="Fechar presentes" onPress={()=>O(false)}/></View>}
  <View style={s.actions}><View style={s.control}><Pressable accessibilityRole={host?'text':'button'} accessibilityLabel={host?'Total de corações':'Enviar coração gratuito'} disabled={host||!canReact||busy||cooldown} onPress={()=>void react()} style={[s.circle,!host&&(!canReact||busy||cooldown)&&{opacity:.55}]}><Text style={s.heart}>♥</Text></Pressable><Text style={s.count}>{Number.isSafeInteger(hearts)?hearts.toLocaleString('pt-BR'):'—'}</Text></View>{!host&&<Pressable accessibilityRole="button" accessibilityLabel="Consultar catálogo de presentes" onPress={()=>O(x=>!x)} style={s.circle}><Text style={s.giftIcon}>🎁</Text></Pressable>}</View>
  {!!error&&<Text accessibilityRole="alert" style={s.error}>{error} · Toque novamente no coração para repetir a tentativa.</Text>}
 </View>;
}
const s=StyleSheet.create({
 root:{alignSelf:'stretch',gap:5},actions:{flexDirection:'row',justifyContent:'flex-end',alignItems:'flex-start',gap:10},
 control:{alignItems:'center',gap:2},circle:{width:44,height:44,borderRadius:22,backgroundColor:'#171821bb',alignItems:'center',justifyContent:'center'},heart:{color:'#ff648f',fontSize:32,lineHeight:36},giftIcon:{fontSize:23},count:{color:'#fff',fontSize:11,backgroundColor:'#171821bb',borderRadius:8,paddingHorizontal:5},
 animation:{position:'absolute',right:48,bottom:45,width:50,height:1,zIndex:2},particle:{position:'absolute',color:'#ff648f',fontSize:30,textShadowColor:'#000',textShadowRadius:3,textShadowOffset:{width:0,height:1}},
 catalog:{backgroundColor:'#14151df5',padding:12,borderRadius:14,gap:8},grid:{flexDirection:'row',flexWrap:'wrap',gap:8},gift:{width:'46%',alignItems:'center',backgroundColor:'#292a35',borderRadius:10,padding:8,gap:4},symbol:{fontSize:27},error:{color:'#ffb2b8',fontSize:12,backgroundColor:'#171821dd',padding:6,borderRadius:6}
});
