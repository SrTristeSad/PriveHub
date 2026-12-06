import {GiftHistory} from './GiftHistory';
import type {MediaRoom} from './RoomScreen';
import React,{useState} from 'react';
import type {Api} from './api';
import {uuid} from './api';
import type {Account,Notice,Page,Room} from './types';
import {Button,Card,Feedback,H,Screen,T,Toggle,useAction,useLoad} from './ui';
import {Pages} from './Content';
type Pref={posts:boolean;lives:boolean;calls:boolean};
export function Lives({api,onChannel,onWatch,accountId}:{api:Api;onChannel:(id:string)=>void;onWatch:(r:MediaRoom)=>void;accountId:string}){
 const [offset,O]=useState(0),a=useAction();
 const d=useLoad(()=>api<Page<Room>>('/v1/realtime/lives?offset='+offset),String(offset));
 return <Screen><H>Transmissões ao vivo</H><T muted>Somente transmissões autorizadas pelo servidor. A reprodução utiliza LiveKit, sem ativar a câmera ou microfone do espectador.</T><Feedback busy={d.busy} error={d.error}/>{d.data?.items.map(r=><Card key={r.id}><H>{r.title}</H><T>{r.minimumLevel===0?'Gratuita':'Restrita a assinantes autorizados'}</T><Button secondary label="Visitar canal" onPress={()=>onChannel(r.channelId)}/><Button label="Assistir ao vivo" disabled={a.busy} onPress={()=>void a.run(async()=>{const d=await api<{room:MediaRoom}>('/v1/realtime/rooms/'+uuid(r.id));if(d.room.hostId===accountId)throw Error('Use o Studio para sua própria transmissão.');if(d.room.kind!=='LIVE'||d.room.status!=='ACTIVE')throw Error('Live indisponível.');onWatch(d.room);})}/></Card>)}{d.data?.items.length===0&&<T muted>Nenhuma live acessível nesta página.</T>}<Feedback {...a}/><Pages offset={offset} next={d.data?.nextOffset} onChange={O} step={10}/><Button secondary label="Atualizar lives" onPress={d.reload}/></Screen>;
}
export function AccountPage({api,account,onRefresh,onLogout,onChannel,onPost,onChat}:{api:Api;account:Account;onRefresh:()=>Promise<void>;onLogout:()=>void;onChannel:(id:string)=>void;onPost:(id:string)=>void;onChat:(id:string)=>void}){
 const [offset,O]=useState(0),a=useAction();
 const d=useLoad(async()=>{const [wallet,notices,prefs]=await Promise.allSettled([api<{availableCredits:number;heldCredits:number;mode:string}>('/v1/wallet/me'),api<Page<Notice>>('/v1/notifications?offset='+offset),api<{preferences:Pref}>('/v1/notifications/preferences')]);return {wallet:wallet.status==='fulfilled'?wallet.value:null,notices:notices.status==='fulfilled'?notices.value:null,prefs:prefs.status==='fulfilled'?prefs.value.preferences:null};},account.id+offset);
 async function openNotice(n:Notice){
  await api('/v1/notifications/'+uuid(n.id)+'/read','POST',{});
  if(n.type==='MESSAGE_RECEIVED')onChat(n.resourceId);
  else if(n.type==='POST_PUBLISHED')onPost(n.resourceId);
  else if(n.type==='LIVE_STARTED'||n.type.startsWith('SUBSCRIPTION_'))onChannel(n.channelId);
  else d.reload();
 }
 return <Screen><H>Minha conta</H><Card><H>{account.name}</H><T>{account.email}</T><T muted>Maioridade: {account.ageStatus}</T><Button secondary label="Atualizar conta" disabled={a.busy} onPress={()=>void a.run(onRefresh)}/><Button secondary label="Sair" onPress={onLogout}/></Card><Feedback busy={d.busy} error={d.error}/><Card><H>Carteira experimental</H>{d.data?.wallet?<><T>Disponíveis: {d.data.wallet.availableCredits} créditos</T><T>Reservados: {d.data.wallet.heldCredits}</T></>:<T muted>Saldo indisponível.</T>}<T muted>Créditos fictícios sem valor monetário; recargas reais desativadas.</T></Card><GiftHistory api={api}/><H>Notificações</H>{d.data?.notices?.items.map(n=><Card key={n.id}><T>{n.label}</T><T muted>{n.createdAt} UTC · {n.readAt?'Lida':'Não lida'}</T><Button secondary label={n.type==='MESSAGE_RECEIVED'||n.type==='POST_PUBLISHED'||n.type==='LIVE_STARTED'||n.type.startsWith('SUBSCRIPTION_')?'Abrir aviso':'Marcar como lida'} disabled={a.busy} onPress={()=>void a.run(()=>openNotice(n))}/></Card>)}{d.data?.notices?.items.length===0&&<T muted>Nenhum aviso nesta página.</T>}{d.data&&!d.data.notices&&<T muted>Notificações indisponíveis.</T>}<Pages offset={offset} next={d.data?.notices?.nextOffset} onChange={O}/><Button secondary label="Marcar todas como lidas" disabled={a.busy||!d.data?.notices} onPress={()=>void a.run(async()=>{await api('/v1/notifications/read-all','POST',{});d.reload();})}/>{d.data?.prefs&&<Prefs key={JSON.stringify(d.data.prefs)} api={api} initial={d.data.prefs} reload={d.reload}/>}<Feedback {...a}/><Button secondary label="Atualizar" onPress={d.reload}/></Screen>;
}
function Prefs({api,initial,reload}:{api:Api;initial:Pref;reload:()=>void}){
 const [p,P]=useState(initial),a=useAction();
 return <Card><H>Preferências de avisos</H><Toggle label="Publicações" value={p.posts} onChange={v=>P({...p,posts:v})}/><Toggle label="Lives" value={p.lives} onChange={v=>P({...p,lives:v})}/><Toggle label="Chamadas" value={p.calls} onChange={v=>P({...p,calls:v})}/><Feedback {...a}/><Button label="Salvar" disabled={a.busy} onPress={()=>void a.run(async()=>{await api('/v1/notifications/preferences','PATCH',p);reload();})}/></Card>;
}
