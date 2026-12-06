import React,{useEffect,useMemo,useState} from 'react';
import {AppState,Text} from 'react-native';
import {Image} from 'expo-image';
import {useVideoPlayer,VideoView} from 'expo-video';
import {gatewayUrl,uuid} from './api';
import {Button,Card,Feedback,H,T,useLoad,styles} from './ui';
const images=['image/jpeg','image/png','image/webp'],videos=['video/mp4','video/webm'];
export function mediaUrl(id:string){return gatewayUrl()+'/v1/media/files/'+uuid(id);}
async function inspect(id:string,token:string){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
 try{
  const r=await fetch(mediaUrl(id),{method:'HEAD',redirect:'error',signal:controller.signal,headers:{Authorization:'Bearer '+token,'Cache-Control':'no-store'}});
  if(!r.ok)throw Error('Anexo indisponível (HTTP '+r.status+').');
  const mime=r.headers.get('content-type')??'';
  if(!images.includes(mime)&&!videos.includes(mime))throw Error('Formato não suportado.');
  return mime;
 }finally{clearTimeout(timer);}
}
function Player({uri,token}:{uri:string;token:string}){
 const source=useMemo(()=>({uri,headers:{Authorization:'Bearer '+token},contentType:'progressive' as const,useCaching:false}),[uri,token]);
 const player=useVideoPlayer(source,p=>{p.loop=false;});
 const [error,E]=useState('');
 useEffect(()=>{const sub=player.addListener('statusChange',e=>{if(e.status==='error')E('Não foi possível reproduzir este vídeo. Verifique a autorização e o codec.');});return()=>sub.remove();},[player]);
 return <><VideoView player={player} style={{width:'100%',height:240}} nativeControls contentFit="contain" allowsPictureInPicture={false}/>{!!error&&<Text style={styles.error}>{error}</Text>}</>;
}
export function MediaPreview({id,token,onClose}:{id:string;token:string;onClose:()=>void}){
 const d=useLoad(()=>inspect(id,token),id),[error,E]=useState('');
 const uri=mediaUrl(id);
 useEffect(()=>{const sub=AppState.addEventListener('change',s=>{if(s!=='active')onClose();});return()=>sub.remove();},[onClose]);
 return <Card><H>Anexo privado</H><Button secondary label="Fechar anexo" onPress={onClose}/><Feedback busy={d.busy} error={d.error||error}/>{d.data&&images.includes(d.data)&&<Image source={{uri,headers:{Authorization:'Bearer '+token}}} cachePolicy="none" contentFit="contain" style={{width:'100%',height:300}} onError={()=>E('Imagem indisponível.')}/>}{d.data&&videos.includes(d.data)&&<Player uri={uri} token={token}/>}<T muted>Visualização autorizada pelo servidor. Sem download offline ou cache de mídia intencional.</T></Card>;
}
