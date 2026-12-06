import React,{ReactNode,useRef,useState,useEffect,useCallback} from 'react';
import {ActivityIndicator,Pressable,StyleSheet,Text,TextInput,View,Switch,ScrollView,TextInputProps} from 'react-native';
import {errorText} from './api';
export const colors={bg:'#111218',panel:'#1b1d26',line:'#333544',text:'#f5eff5',muted:'#a9aab8',accent:'#e3a6cf',danger:'#ffb2b8',green:'#a5dcbf'};
export const styles=StyleSheet.create({
 root:{flex:1,backgroundColor:colors.bg},scroll:{padding:18,gap:14,paddingBottom:32},row:{flexDirection:'row',alignItems:'center',gap:10,flexWrap:'wrap'},card:{backgroundColor:colors.panel,borderWidth:1,borderColor:colors.line,padding:16,borderRadius:15,gap:10},title:{fontSize:26,fontWeight:'800',color:colors.text},h2:{fontSize:18,fontWeight:'700',color:colors.text},text:{fontSize:15,color:colors.text},muted:{fontSize:13,color:colors.muted},error:{color:colors.danger,fontSize:14},button:{paddingVertical:12,paddingHorizontal:15,borderRadius:9,backgroundColor:colors.accent,alignItems:'center'},secondary:{backgroundColor:colors.panel,borderWidth:1,borderColor:colors.line},buttonText:{fontWeight:'700',color:'#211322'},secondaryText:{color:colors.text},input:{backgroundColor:colors.bg,borderColor:colors.line,borderWidth:1,borderRadius:9,padding:12,color:colors.text,fontSize:15},field:{gap:6},nav:{flexDirection:'row',padding:8,gap:4,backgroundColor:colors.panel,borderTopWidth:1,borderColor:colors.line},tab:{flex:1,paddingVertical:12,alignItems:'center'},tabText:{fontSize:12,color:colors.muted,fontWeight:'600'},selected:{color:colors.accent},header:{paddingHorizontal:18,paddingVertical:12,borderBottomWidth:1,borderColor:colors.line,gap:6}
});
export function Screen({children}:{children:ReactNode}){return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll}>{children}</ScrollView>;}
export function Card({children}:{children:ReactNode}){return <View style={styles.card}>{children}</View>;}
export function T({children,muted=false}:{children:ReactNode;muted?:boolean}){return <Text style={muted?styles.muted:styles.text}>{children}</Text>;}
export function H({children}:{children:ReactNode}){return <Text style={styles.h2}>{children}</Text>;}
export function Button({label,onPress,secondary=false,disabled=false}:{label:string;onPress:()=>void;secondary?:boolean;disabled?:boolean}){return <Pressable accessibilityRole="button" accessibilityState={{disabled}} disabled={disabled} onPress={onPress} style={[styles.button,secondary&&styles.secondary,disabled&&{opacity:.45}]}><Text style={[styles.buttonText,secondary&&styles.secondaryText]}>{label}</Text></Pressable>;}
export function Field({label,...props}:TextInputProps&{label:string}){return <View style={styles.field}><T muted>{label}</T><TextInput accessibilityLabel={label} placeholderTextColor={colors.muted} style={[styles.input,props.multiline&&{minHeight:100,textAlignVertical:'top'}]} {...props}/></View>;}
export function Toggle({label,value,onChange}:{label:string;value:boolean;onChange:(v:boolean)=>void}){return <View style={[styles.row,{justifyContent:'space-between'}]}><T>{label}</T><Switch accessibilityLabel={label} value={value} onValueChange={onChange}/></View>;}
export function Choice<T extends string>({label,value,options,onChange}:{label:string;value:T;options:{value:T;label:string}[];onChange:(v:T)=>void}){return <View style={styles.field}><T muted>{label}</T><View style={styles.row}>{options.map(o=><Button key={o.value} label={o.label} secondary={value!==o.value} onPress={()=>onChange(o.value)}/>)}</View></View>;}
export function useAction(){
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),lock=useRef(false),mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 const run=async(fn:()=>Promise<void>)=>{if(lock.current)return;lock.current=true;setBusy(true);setError('');try{await fn();}catch(e){if(mounted.current)setError(errorText(e));}finally{lock.current=false;if(mounted.current)setBusy(false);}};
 return {busy,error,run};
}
export function Feedback({busy,error}:{busy:boolean;error:string}){return <>{busy&&<ActivityIndicator color={colors.accent}/>}{!!error&&<Text accessibilityRole="alert" style={styles.error}>{error}</Text>}</>;}
export function useLoad<T>(load:()=>Promise<T>,key:string){
 const [data,setData]=useState<T|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(true),[revision,setRevision]=useState(0);
 const ref=useRef(load);ref.current=load;
 useEffect(()=>{let active=true;setBusy(true);setError('');setData(null);ref.current().then(x=>{if(active)setData(x);}).catch(e=>{if(active)setError(errorText(e));}).finally(()=>{if(active)setBusy(false);});return()=>{active=false;};},[key,revision]);
 const reload=useCallback(()=>setRevision(n=>n+1),[]);
 return {data,busy,error,reload};
}
