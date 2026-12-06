import React,{useState} from 'react';
import {Alert,View,Text} from 'react-native';
import * as Picker from 'expo-document-picker';
import * as FS from 'expo-file-system/legacy';
import type {Api} from './api';
import {gatewayUrl,uuid} from './api';
import type {Album,Channel,Media,Page,Plan,Post,Visibility} from './types';
import {Button,Card,Choice,Feedback,Field,H,Screen,T,Toggle,useAction,useLoad,styles} from './ui';
const formats=['image/jpeg','image/png','image/webp','video/mp4','video/webm'];
const editable=(p:Post|null)=>!p||['DRAFT','REJECTED','ARCHIVED'].includes(p.status);
export function PostEditor({api,channel,token,initial,onBack,onUnauthorized,onTransfer}:{api:Api;channel:Channel;token:string;initial:Post|null;onBack:()=>void;onUnauthorized:()=>void;onTransfer:(v:boolean)=>void}){
 const [post,P]=useState(initial),[title,Tl]=useState(initial?.title??''),[body,B]=useState(initial?.body??''),[visibility,V]=useState<Visibility>(initial?.visibility??'FREE'),[level,L]=useState(String(initial?.minimumLevel??1)),[album,A]=useState(initial?.albumId??''),[confirmed,C]=useState(initial?.rightsConfirmed??false),[reference,R]=useState(initial?.consentReference??''),[progress,G]=useState(''),[offset,O]=useState(0),[mediaOffset,MO]=useState(0);
 const action=useAction(),cid=uuid(channel.id);
 const choices=useLoad(async()=>{const [plans,albums]=await Promise.all([api<{plans:Plan[]}>('/v1/channels/'+cid),api<Page<Album>>('/v1/content/channels/'+cid+'/albums?offset='+offset)]);return {plans:plans.plans.filter(p=>p.status==='ACTIVE'),albums};},cid+offset);
 const details=useLoad(async()=>post?api<{post:Post;media:{id:string;url:string}[]}>('/v1/content/posts/'+uuid(post.id)):null,post?.id??'new');
 const files=useLoad(async()=>post&&editable(post)?api<Page<Media>>('/v1/media/posts/'+uuid(post.id)+'/files?offset='+mediaOffset):null,(post?.id??'new')+':'+post?.status+':'+mediaOffset);
 const canEdit=editable(post),fresh=()=>{details.reload();files.reload();};
 function apply(p:Post){P(p);Tl(p.title);B(p.body);V(p.visibility);L(String(p.minimumLevel??1));A(p.albumId??'');C(p.rightsConfirmed);R(p.consentReference??'');fresh();}
 async function save(){
  if(!title.trim()||visibility==='EXCLUSIVE'&&!choices.data?.plans.some(p=>p.level===Number(level)))throw Error('Informe título e nível ativo do canal.');
  if(reference&&!/^[a-zA-Z0-9._:-]+$/.test(reference))throw Error('Use referência opaca, sem dados pessoais.');
  const data={title,body,visibility,minimumLevel:visibility==='EXCLUSIVE'?Number(level):null,albumId:album||null,rightsConfirmed:confirmed,consentReference:reference||null,...(post?{revision:post.revision}:{})};
  const d=await api<{post:Post}>(post?'/v1/content/posts/'+uuid(post.id):'/v1/content/channels/'+cid+'/posts',post?'PATCH':'POST',data);apply(d.post);
 }
 async function attach(mediaId:string,current:Post){const d=await api<{post:Post}>('/v1/content/posts/'+uuid(current.id)+'/media','POST',{mediaId:uuid(mediaId),revision:current.revision});P(d.post);fresh();return d.post;}
 async function upload(){
  if(!post||!canEdit)return;
  onTransfer(true);
  try{
  const result=await Picker.getDocumentAsync({type:formats,multiple:true,copyToCacheDirectory:true});
  if(result.canceled)return;
  let current=post;
  try{
   for(let i=0;i<result.assets.length;i++){
    const item=result.assets[i],mime=item.mimeType??'';
    if(!formats.includes(mime)||!item.uri.startsWith('file://'))throw Error('Formato não aceito ou arquivo local indisponível.');
    const info=await FS.getInfoAsync(item.uri);
    if(!info.exists||info.isDirectory||!Number.isSafeInteger(info.size)||info.size<=0)throw Error('Arquivo vazio ou indisponível.');
    G('Enviando '+(i+1)+' de '+result.assets.length);
    const task=FS.createUploadTask(gatewayUrl()+'/v1/media/posts/'+uuid(current.id)+'/files',item.uri,{httpMethod:'POST',uploadType:FS.FileSystemUploadType.BINARY_CONTENT,sessionType:FS.FileSystemSessionType.FOREGROUND,headers:{Authorization:'Bearer '+token,'Content-Type':mime,'Content-Length':String(info.size)}},p=>{const pct=p.totalBytesExpectedToSend>0?Math.floor(100*p.totalBytesSent/p.totalBytesExpectedToSend):0;G('Arquivo '+(i+1)+' de '+result.assets.length+' · '+pct+'%');});
    const res=await task.uploadAsync();if(!res)throw Error('Envio interrompido.');
    if(res.status===401){onUnauthorized();throw Error('Sessão encerrada.');}
    if(res.status<200||res.status>=300)throw Error('Upload recusado (HTTP '+res.status+').');
    const d=JSON.parse(res.body) as {file:Media};
    if(!d.file?.id)throw Error('Resposta inválida do upload.');
    current=await attach(d.file.id,current);
   }
   G('Arquivos enviados e vinculados.');
  }finally{
   // Delete picker-created cache copies, never the original file outside the cache.
   for(const item of result.assets)if(FS.cacheDirectory&&item.uri.startsWith(FS.cacheDirectory))await FS.deleteAsync(item.uri,{idempotent:true}).catch(()=>{});
   fresh();
  }
  }finally{onTransfer(false);}
 }
 async function transition(which:'submit'|'archive'){
  if(!post)return;const d=await api<{post:Post}>('/v1/content/posts/'+uuid(post.id)+'/'+which,'POST',{revision:post.revision});apply(d.post);
 }
 const attached=new Set(details.data?.media.map(m=>m.id)??[]);
 return <Screen><Button secondary label="Voltar às publicações" disabled={action.busy} onPress={onBack}/><H>{post?'Publicação · '+post.status:'Novo rascunho'}</H>{canEdit?<Card><Field label="Título" value={title} onChangeText={Tl} maxLength={120}/><Field label="Texto" value={body} onChangeText={B} maxLength={10000} multiline/><Choice label="Visibilidade" value={visibility} options={[{value:'FREE',label:'Gratuito'},{value:'PROMOTIONAL',label:'Promocional'},{value:'EXCLUSIVE',label:'Exclusivo'}]} onChange={V}/>{visibility==='EXCLUSIVE'&&<Choice label="Nível mínimo" value={level} options={(choices.data?.plans??[]).map(p=>({value:String(p.level),label:p.name+' · '+p.level}))} onChange={L}/>}<Choice label="Álbum" value={album} options={[{value:'',label:'Sem álbum'},...(choices.data?.albums.items??[]).map(x=>({value:x.id,label:x.title}))]} onChange={A}/>{album&&!(choices.data?.albums.items??[]).some(x=>x.id===album)&&<T muted>Álbum selecionado: {album}</T>}<View style={styles.row}><Button secondary label="Álbuns anteriores" disabled={offset===0} onPress={()=>O(Math.max(0,offset-30))}/><Button secondary label="Mais álbuns" disabled={choices.data?.albums.nextOffset==null} onPress={()=>O(choices.data!.albums.nextOffset!)}/></View><Toggle label="Confirmo direitos e consentimento" value={confirmed} onChange={C}/><Field label="Referência de verificação (opaca)" value={reference} onChangeText={R} maxLength={120}/><T muted>Não inclua documentos nem dados pessoais. A confirmação não substitui verificação real.</T><Feedback busy={choices.busy} error={choices.error}/><Button label="Salvar rascunho" disabled={action.busy} onPress={()=>void action.run(save)}/></Card>:<Card><H>{post?.title}</H><T>{post?.body}</T><T muted>{post?.visibility} · {post?.status}</T></Card>}
 {post&&<Card><H>Anexos privados</H><Feedback busy={details.busy||files.busy} error={details.error||files.error}/><T muted>{details.data?attached.size+' anexos vinculados':'Vínculos não consultados'}</T>{canEdit&&<><Button label="Selecionar e enviar fotos/vídeos" disabled={action.busy} onPress={()=>void action.run(upload)}/>{!!progress&&<T muted>{progress}</T>}{files.data?.items.map(m=><View key={m.id} style={styles.card}><T>{m.mime} · {Math.ceil(m.sizeBytes/1024)} KB</T><T muted>{m.id}</T><Button secondary label={attached.has(m.id)?'Desvincular':'Vincular upload existente'} disabled={action.busy||!details.data} onPress={()=>void action.run(async()=>{if(attached.has(m.id)){const d=await api<{post:Post}>('/v1/content/posts/'+uuid(post.id)+'/media/'+uuid(m.id),'DELETE',{revision:post.revision});P(d.post);fresh();}else await attach(m.id,post);})}/></View>)}<View style={styles.row}><Button secondary label="Arquivos anteriores" disabled={action.busy||mediaOffset===0} onPress={()=>MO(Math.max(0,mediaOffset-30))}/><Button secondary label="Mais arquivos" disabled={action.busy||files.data?.nextOffset==null} onPress={()=>{if(files.data?.nextOffset!=null)MO(files.data.nextOffset);}}/></View></>}<T muted>Visualização e reprodução de arquivos serão adicionadas após testes nativos.</T><Button secondary label="Recarregar estado do servidor" disabled={action.busy} onPress={()=>void action.run(async()=>{const d=await api<{post:Post}>('/v1/content/posts/'+uuid(post.id));apply(d.post);})}/></Card>}
 <Feedback {...action}/>{post&&canEdit&&<Button label="Enviar para análise" disabled={action.busy} onPress={()=>Alert.alert('Enviar para análise','Será enviada a versão salva no servidor. A publicação só fica disponível após aprovação.',[{text:'Cancelar'},{text:'Enviar',onPress:()=>void action.run(()=>transition('submit'))}])}/>}
 {post&&['DRAFT','PENDING','PUBLISHED','REJECTED'].includes(post.status)&&<Button secondary label="Arquivar publicação" disabled={action.busy} onPress={()=>Alert.alert('Arquivar?','A publicação ficará oculta.',[{text:'Cancelar'},{text:'Arquivar',onPress:()=>void action.run(()=>transition('archive'))}])}/>}</Screen>;
}
