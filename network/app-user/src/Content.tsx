import {MessageEntry} from './Messages';
import {CallRequest} from './Calls';
import type {MediaRoom} from './RoomScreen';
import React,{useState} from 'react';
import {Alert,Text,View} from 'react-native';
import {randomUUID} from 'expo-crypto';
import type {Api} from './api';
import {uuid} from './api';
import type {Channel,Plan,Post,Page,Attachment,Subscription} from './types';
import {Button,Card,Choice,Feedback,Field,H,Screen,T,Toggle,useAction,useLoad,styles} from './ui';
import {MediaPreview} from './media';
type Open={onPost:(id:string)=>void;onChannel:(id:string)=>void};
export function Pages({offset,next,onChange,step=30}:{offset:number;next:number|null|undefined;onChange:(n:number)=>void;step?:number}){
 return <View style={styles.row}><Button secondary label="Anterior" disabled={offset===0} onPress={()=>onChange(Math.max(0,offset-step))}/><T muted>Página {Math.floor(offset/step)+1}</T><Button secondary label="Próxima" disabled={next==null} onPress={()=>{if(next!=null)onChange(next);}}/></View>;
}
export function PostCard({post,onPost,onChannel}:{post:Post}&Open){
 return <Card><T muted>{post.visibility==='FREE'?'Gratuito':post.visibility==='PROMOTIONAL'?'Promocional':'Exclusivo'}</T><H>{post.title}</H><T>{post.body.slice(0,300)}{post.body.length>300?'…':''}</T><T muted>{post.publishedAt} UTC</T><View style={styles.row}><Button label="Abrir publicação" onPress={()=>onPost(post.id)}/><Button secondary label="Ver canal" onPress={()=>onChannel(post.channelId)}/></View></Card>;
}
export function Feed({api,onPost,onChannel}:{api:Api}&Open){
 const [scope,S]=useState<'all'|'free'|'promo'>('all'),[offset,O]=useState(0);
 const d=useLoad(()=>api<Page<Post>>('/v1/content/feed?offset='+offset+(scope==='free'?'&scope=free':scope==='promo'?'&promotional=true':'')),scope+offset);
 return <Screen><Text style={styles.title}>Seu feed</Text><Choice label="Publicações" value={scope} options={[{value:'all',label:'Todas acessíveis'},{value:'free',label:'Gratuitas'},{value:'promo',label:'Promoções'}]} onChange={v=>{S(v);O(0);}}/><Feedback busy={d.busy} error={d.error}/>{d.data?.items.map(x=><PostCard key={x.id} post={x} onPost={onPost} onChannel={onChannel}/>)}{d.data?.items.length===0&&<T muted>Nenhuma publicação acessível nesta página. Continue se houver outra página.</T>}<Pages offset={offset} next={d.data?.nextOffset} onChange={O}/><Button secondary label="Atualizar" onPress={d.reload}/></Screen>;
}
export function Explore({api,onChannel}:{api:Api;onChannel:(id:string)=>void}){
 const [mode,M]=useState<'all'|'following'>('all'),[query,Q]=useState(''),[search,S]=useState(''),[offset,O]=useState(0);
 const d=useLoad(()=>api<{channels:Channel[];nextOffset:number|null}>('/v1/channels'+(mode==='following'?'/following':'')+'?offset='+offset+(mode==='all'?'&q='+encodeURIComponent(search):'')),mode+':'+search+':'+offset);
 return <Screen><Text style={styles.title}>Explorar</Text><Choice label="Canais" value={mode} options={[{value:'all',label:'Descobrir'},{value:'following',label:'Seguindo'}]} onChange={v=>{M(v);O(0);}}/>{mode==='all'&&<><Field label="Nome ou identificador" value={query} onChangeText={Q} maxLength={80}/><Button label="Pesquisar" onPress={()=>{S(query.trim());O(0);d.reload();}}/></>}<Feedback busy={d.busy} error={d.error}/>{d.data?.channels.map(c=><Card key={c.id}><H>{c.name}</H><T muted>@{c.handle}</T><T>{c.bio}</T><Button label="Abrir canal" onPress={()=>onChannel(c.id)}/></Card>)}{d.data?.channels.length===0&&<T muted>Nenhum canal nesta página.</T>}<Pages offset={offset} next={d.data?.nextOffset} onChange={O}/><Button secondary label="Atualizar" onPress={d.reload}/></Screen>;
}
export function ChannelPage({api,id,accountId,onPost,onBack,onChannel,onCall,onChat}:{api:Api;id:string;accountId:string;onBack:()=>void;onCall:(r:MediaRoom)=>void;onChat:(id:string)=>void}&Open){
 const cid=uuid(id),[offset,O]=useState(0),[follow,F]=useState<boolean|null>(null),[notice,N]=useState(''),a=useAction();
 const d=useLoad(()=>api<{channel:Channel;plans:Plan[]}>('/v1/channels/'+cid),cid);
 const feed=useLoad(()=>api<Page<Post>>('/v1/content/channels/'+cid+'/posts?offset='+offset),cid+offset);
 const c=d.data?.channel,active=c?.status==='ACTIVE';
 const [intents,setIntents]=useState<Record<string,string>>({});
 async function subscribe(p:Plan){
  if(p.priceCents!==0)throw Error('Pagamento ainda indisponível.');
  const rid=intents[p.id]??randomUUID();setIntents(x=>({...x,[p.id]:rid}));
  const result=await api<{subscription:Subscription}>('/v1/subscriptions/free','POST',{channelId:cid,planId:uuid(p.id),requestId:rid});
  setIntents(x=>{const next={...x};delete next[p.id];return next;});N('Assinatura registrada: '+result.subscription.status);feed.reload();
 }
 return <Screen><Button secondary label="Voltar" onPress={onBack}/><Feedback busy={d.busy} error={d.error}/>{c&&active&&<><Card><Text style={styles.title}>{c.name}</Text><T muted>@{c.handle}</T><T>{c.bio}</T>{c.ownerId!==accountId&&<><View style={styles.row}><Button label="Seguir" disabled={a.busy||follow===true} onPress={()=>void a.run(async()=>{await api('/v1/channels/'+cid+'/follow','POST',{});F(true);})}/><Button secondary label="Deixar de seguir" disabled={a.busy||follow===false} onPress={()=>void a.run(async()=>{await api('/v1/channels/'+cid+'/follow','DELETE');F(false);})}/></View>{follow!==null&&<T muted>{follow?'Canal seguido.':'Canal removido da lista.'}</T>}</>}</Card>{c.ownerId!==accountId&&<MessageEntry api={api} channelId={cid} onOpen={onChat}/>}{c.ownerId!==accountId&&<CallRequest api={api} channelId={cid} ownerId={c.ownerId} onOpen={onCall}/>}<H>Planos deste canal</H>{d.data?.plans.filter(p=>p.status==='ACTIVE').map(p=><Card key={p.id}><H>{p.name}</H><T>{p.description}</T><T>Nível {p.level} · {(p.priceCents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}</T>{c.ownerId!==accountId&&<Button label={p.priceCents===0?'Assinar gratuitamente':'Pagamento indisponível'} disabled={a.busy||p.priceCents!==0} onPress={()=>Alert.alert('Assinatura gratuita','Acesso por 30 dias, sem renovação automática.',[{text:'Cancelar'},{text:'Confirmar',onPress:()=>void a.run(()=>subscribe(p))}])}/>}</Card>)}<T muted>Os planos pagos ainda não podem ser comprados. Nenhum acesso é concedido pelo aplicativo.</T><Feedback {...a}/>{!!notice&&<T>{notice}</T>}<H>Publicações disponíveis</H><Feedback busy={feed.busy} error={feed.error}/>{feed.data?.items.map(p=><PostCard key={p.id} post={p} onPost={onPost} onChannel={onChannel}/>)}{feed.data?.items.length===0&&<T muted>Nenhuma publicação acessível nesta página.</T>}<Pages offset={offset} next={feed.data?.nextOffset} onChange={O}/></>}{c&&!active&&<T>Canal indisponível.</T>}<Button secondary label="Atualizar" onPress={()=>{d.reload();feed.reload();}}/></Screen>;
}
export function PostPage({api,id,token,onBack,onChannel}:{api:Api;id:string;token:string;onBack:()=>void;onChannel:(id:string)=>void}){
 const pid=uuid(id),d=useLoad(()=>api<{post:Post;media:Attachment[]}>('/v1/content/posts/'+pid),pid);
 const [selected,S]=useState<string|null>(null),[liked,L]=useState<boolean|null>(null),[report,R]=useState(false),[category,C]=useState('CONSENT'),[detail,D]=useState(''),[notice,N]=useState(''),a=useAction();
 const p=d.data?.post;
 return <Screen><Button secondary label="Voltar" onPress={onBack}/><Feedback busy={d.busy} error={d.error}/>{p&&<><Card><H>{p.title}</H><T muted>{p.visibility} · {p.publishedAt??'—'} UTC</T><T>{p.body}</T><Button secondary label="Visitar canal" onPress={()=>onChannel(p.channelId)}/></Card>{selected&&d.data?.media.some(m=>m.id===selected)?<MediaPreview key={selected} id={selected} token={token} onClose={()=>S(null)}/>:<>{d.data?.media.map((m,i)=><Button key={m.id} secondary label={'Abrir anexo '+(i+1)} onPress={()=>S(uuid(m.id))}/>)}</>}<Card><View style={styles.row}><Button label="Curtir" disabled={a.busy||liked===true} onPress={()=>void a.run(async()=>{await api('/v1/content/posts/'+pid+'/like','POST',{});L(true);})}/><Button secondary label="Retirar curtida" disabled={a.busy||liked===false} onPress={()=>void a.run(async()=>{await api('/v1/content/posts/'+pid+'/like','DELETE');L(false);})}/><Button secondary label="Denunciar" onPress={()=>R(!report)}/></View>{liked!==null&&<T muted>{liked?'Curtida registrada.':'Curtida removida.'}</T>}{report&&<><Choice label="Motivo da denúncia" value={category} options={[{value:'CONSENT',label:'Consentimento'},{value:'AGE',label:'Idade'},{value:'ABUSE',label:'Abuso'},{value:'PRIVACY',label:'Privacidade'},{value:'OTHER',label:'Outro'}]} onChange={C}/><Field label="Descrição (opcional)" value={detail} onChangeText={D} maxLength={1000} multiline/><T muted>Não envie documentos ou informações íntimas.</T><Button label="Enviar denúncia" disabled={a.busy} onPress={()=>void a.run(async()=>{await api('/v1/content/posts/'+pid+'/report','POST',{category,detail});R(false);D('');N('Denúncia registrada para análise.');})}/></>}<Feedback {...a}/>{!!notice&&<T>{notice}</T>}</Card></>}<Button secondary label="Atualizar publicação" onPress={()=>{S(null);d.reload();}}/></Screen>;
}
export function Subscriptions({api,onChannel}:{api:Api;onChannel:(id:string)=>void}){
 const [offset,O]=useState(0),[notice,N]=useState(''),a=useAction();
 const d=useLoad(()=>api<Page<Subscription>>('/v1/subscriptions/mine?offset='+offset),String(offset));
 const [intents,I]=useState<Record<string,string>>({});
 function cancel(s:Subscription){
  Alert.alert('Cancelar assinatura?','O acesso permanece até a validade registrada. Não há renovação automática.',[{text:'Voltar'},{text:'Cancelar assinatura',onPress:()=>void a.run(async()=>{const key=s.id+':'+s.revision,rid=intents[key]??randomUUID();I(x=>({...x,[key]:rid}));await api('/v1/subscriptions/'+uuid(s.id)+'/cancel','POST',{revision:s.revision,requestId:rid});N('Cancelamento registrado.');d.reload();})}]);
 }
 return <Screen><Text style={styles.title}>Minhas assinaturas</Text><Feedback busy={d.busy} error={d.error}/>{d.data?.items.map(s=><Card key={s.id}><H>{s.planName}</H><T>{s.status} · nível {s.level}</T><T muted>Validade: {s.expiresAt} UTC</T>{s.cancelledAt&&<T muted>Cancelamento registrado.</T>}<Button secondary label="Abrir canal" onPress={()=>onChannel(s.channelId)}/>{s.status==='ACTIVE'&&!s.cancelledAt&&<Button secondary label="Cancelar assinatura" disabled={a.busy} onPress={()=>cancel(s)}/>}</Card>)}{d.data?.items.length===0&&<T muted>Você ainda não tem assinaturas nesta página.</T>}<Feedback {...a}/>{!!notice&&<T>{notice}</T>}<Pages offset={offset} next={d.data?.nextOffset} onChange={O}/><Button secondary label="Atualizar" onPress={d.reload}/></Screen>;
}
