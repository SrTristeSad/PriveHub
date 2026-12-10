import React,{useEffect,useState} from 'react';
import {AppState,KeyboardAvoidingView,Platform,Pressable,ScrollView,StyleSheet,Text,View} from 'react-native';
import {VideoTrack,useTracks,isTrackReference} from '@livekit/react-native';
import {Room,Track,ConnectionState,RoomEvent} from 'livekit-client';
import type {Api} from './api';
import {uuid} from './api';
import type {MediaRoom,RoomMode} from './RoomScreen';
import {LiveChat} from './LiveChat';
import {allowFollow} from './live-model';
import {Button,Choice,Field,Feedback,H,T,useAction,useLoad,styles} from './ui';
export function LiveStage({room,api,token,info,mode,onClose}:{room:Room;api:Api;token:string;info:MediaRoom;mode:RoomMode;onClose:()=>void}){
 const cid=uuid(info.channelId),rid=uuid(info.id),[connected,C]=useState(room.state===ConnectionState.Connected),[count,Count]=useState(0),[mic,M]=useState(false),[cam,V]=useState(false);
 const [following,F]=useState<boolean|null>(null),[report,R]=useState(false),[category,Ct]=useState('CONSENT'),[detail,D]=useState(''),[sent,S]=useState(false);
 const a=useAction(),channel=useLoad(()=>api<{channel:{name:string;handle:string;status:string};following:boolean}>('/v1/channels/'+cid),cid);
 const name=channel.data?.channel.name??info.title;
 useEffect(()=>{if(typeof channel.data?.following==='boolean')F(channel.data.following);},[channel.data]);
 useEffect(()=>{
  const sync=()=>{const active=room.state===ConnectionState.Connected;C(active);Count(active?room.remoteParticipants.size+1:0);M(room.localParticipant.isMicrophoneEnabled);V(room.localParticipant.isCameraEnabled);};
  const events=[RoomEvent.ConnectionStateChanged,RoomEvent.ParticipantConnected,RoomEvent.ParticipantDisconnected,RoomEvent.LocalTrackPublished,RoomEvent.LocalTrackUnpublished,RoomEvent.TrackMuted,RoomEvent.TrackUnmuted];
  events.forEach(e=>room.on(e,sync));sync();return()=>{events.forEach(e=>room.off(e,sync));};
 },[room]);
 const tracks=useTracks([Track.Source.Camera]).filter(isTrackReference);
 const camera=tracks.find(t=>!t.publication.isMuted&&(mode==='HOST'?t.participant.identity===room.localParticipant.identity:t.participant.identity!==room.localParticipant.identity));
 const follow=allowFollow(mode,info.minimumLevel)&&connected&&channel.data?.channel.status==='ACTIVE'&&following===false;
 return <KeyboardAvoidingView style={s.root} behavior={Platform.OS==='ios'?'padding':undefined}>
  <View style={s.video} pointerEvents="none">{camera?<VideoTrack trackRef={camera} style={s.video} objectFit="cover" zOrder={0} mirror={mode==='HOST'}/>:<View style={s.placeholder}><Text style={s.small}>{connected?'Aguardando câmera do criador':'Conectando à transmissão…'}</Text></View>}</View>
  <View style={s.header} pointerEvents="box-none">
   <View style={s.profile}><View style={s.avatar}><Text style={s.avatarLetter}>{name.slice(0,1).toUpperCase()}</Text></View><View style={{flexShrink:1,gap:3}}><Text style={s.name} numberOfLines={1}>{name}</Text><Text style={s.small}>{info.minimumLevel===0?'LIVE ABERTA':'LIVE EXCLUSIVA'}</Text>{follow&&<Pressable accessibilityRole="button" accessibilityLabel="Seguir canal" disabled={a.busy} onPress={()=>void a.run(async()=>{if(!allowFollow(mode,info.minimumLevel)||AppState.currentState!=='active')return;const d=await api<{following:boolean}>('/v1/channels/'+cid+'/follow','POST',{});if(d.following===true)F(true);})} style={s.follow}><Text style={s.followText}>+ Seguir</Text></Pressable>}</View></View>
   <View style={s.topRight}><View style={s.pill}><Text accessibilityLabel={connected?count+' pessoas conectadas':'Reconectando'} style={s.small}>{connected?'● '+count:'Conectando'}</Text></View><Pressable accessibilityRole="button" accessibilityLabel={mode==='HOST'?'Encerrar transmissão':'Sair da live'} onPress={onClose} style={s.close}><Text style={s.closeText}>×</Text></Pressable></View>
  </View>
  <View style={s.tools} pointerEvents="box-none">{mode==='HOST'&&<><Pressable accessibilityRole="button" disabled={!connected||a.busy} onPress={()=>void a.run(async()=>{await room.localParticipant.setMicrophoneEnabled(!mic);M(room.localParticipant.isMicrophoneEnabled);})} style={s.pill}><Text style={s.small}>{mic?'Mic ligado':'Ligar mic'}</Text></Pressable><Pressable accessibilityRole="button" disabled={!connected||a.busy} onPress={()=>void a.run(async()=>{await room.localParticipant.setCameraEnabled(!cam);V(room.localParticipant.isCameraEnabled);})} style={s.pill}><Text style={s.small}>{cam?'Câmera ligada':'Ligar câmera'}</Text></Pressable></>}<Pressable accessibilityRole="button" onPress={()=>R(!report)} style={s.pill}><Text style={s.small}>{report?'Fechar denúncia':'Denunciar sala'}</Text></Pressable>{!!a.error&&<Text style={s.error}>{a.error}</Text>}</View>
  {report?<View style={s.report}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{gap:10}}><H>Denunciar transmissão</H><Choice label="Categoria" value={category} options={['AGE','CONSENT','ABUSE','PRIVACY','OTHER'].map((v,i)=>({value:v,label:['Idade','Consentimento','Abuso','Privacidade','Outro'][i]}))} onChange={Ct}/><Field label="Descrição opcional" value={detail} onChangeText={D} maxLength={1000}/><Button label="Enviar denúncia" disabled={a.busy||sent} onPress={()=>void a.run(async()=>{await api('/v1/realtime/rooms/'+rid+'/report','POST',{category,detail});S(true);D('');})}/>{sent&&<T>Denúncia registrada.</T>}<Feedback {...a}/><Button secondary label="Voltar à live" onPress={()=>R(false)}/></ScrollView></View>:connected?<LiveChat api={api} token={token} roomId={rid}/>:null}
 </KeyboardAvoidingView>;
}
const s=StyleSheet.create({
 root:{flex:1,backgroundColor:'#08090d'},video:{position:'absolute',left:0,top:0,right:0,bottom:0},placeholder:{flex:1,alignItems:'center',justifyContent:'center'},
 header:{position:'absolute',top:12,left:12,right:12,flexDirection:'row',justifyContent:'space-between',alignItems:'flex-start',gap:8},
 profile:{flexShrink:1,flexDirection:'row',alignItems:'center',gap:9,backgroundColor:'#15161cc4',borderRadius:26,padding:7,paddingRight:14,maxWidth:'68%'},
 avatar:{width:38,height:38,borderRadius:19,backgroundColor:'#573b50',alignItems:'center',justifyContent:'center'},avatarLetter:{color:'#f6bbdf',fontWeight:'800',fontSize:18},name:{color:'#fff',fontSize:15,fontWeight:'700'},small:{color:'#fff',fontSize:12},follow:{backgroundColor:'#e3a6cf',borderRadius:16,paddingHorizontal:11,paddingVertical:5,alignSelf:'flex-start'},followText:{color:'#211322',fontWeight:'700',fontSize:12},
 topRight:{flexDirection:'row',alignItems:'center',gap:6},pill:{backgroundColor:'#15161cc4',borderRadius:20,paddingHorizontal:11,paddingVertical:9},close:{backgroundColor:'#15161cc4',width:40,height:40,borderRadius:20,alignItems:'center',justifyContent:'center'},closeText:{color:'#fff',fontSize:30,lineHeight:34},
 tools:{position:'absolute',right:12,top:126,alignItems:'flex-end',gap:8,maxWidth:'48%'},error:{color:'#ffb2b8',backgroundColor:'#15161cdd',padding:6,fontSize:12},
 report:{position:'absolute',bottom:12,left:12,right:12,maxHeight:'65%',backgroundColor:'#14151df5',borderRadius:16,padding:14}
});
