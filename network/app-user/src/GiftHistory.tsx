import React,{useState} from 'react';
import type {Api} from './api';
import {Button,Card,Feedback,H,T,useLoad} from './ui';
export type Receipt={id:string;requestId:string;roomId:string;giftId:string;name:string;symbol:string;credits:number;status:'PENDING'|'SETTLED'|'DECLINED'|'EXPIRED';fee:number|null;creatorNet:number|null;reason:string|null;createdAt:string;mode:'TEST'};
export type ReceiptPage={mode:'TEST';pending:Receipt|null;items:Receipt[];nextOffset:number|null};
export type GiftEvent={id:string;sender:string;name:string;symbol:string;credits:number;createdAt:string};
export function receiptLabel(r:Receipt){
 switch(r.status){case 'SETTLED':return 'Enviado';case 'PENDING':return 'Aguardando confirmação';case 'DECLINED':return r.reason==='insufficient_credits'?'Saldo insuficiente · sem débito':'Recusado · sem débito';case 'EXPIRED':return 'Expirado · sem débito';default:return 'Estado desconhecido';}
}
export function GiftHistory({api}:{api:Api}){
 const [offset,O]=useState(0),d=useLoad(()=>api<ReceiptPage>('/v1/realtime/gifts/mine?offset='+offset),String(offset));
 return <Card><H>Presentes enviados</H><T muted>Créditos de teste, sem valor monetário.</T><Feedback busy={d.busy} error={d.error}/>{d.data?.pending&&<T>Existe uma compra pendente: {d.data.pending.name}. Aguarde a confirmação antes de enviar outro presente.</T>}{d.data?.items.map(r=><React.Fragment key={r.id}><T>{r.symbol} {r.name} · {r.credits} créditos</T><T muted>{receiptLabel(r)} · {r.createdAt} UTC</T></React.Fragment>)}{d.data?.items.length===0&&<T muted>Nenhum presente enviado.</T>}<Button secondary label="Atualizar recibos" onPress={d.reload}/><Button secondary label="Anterior" disabled={offset===0} onPress={()=>O(Math.max(0,offset-30))}/><Button secondary label="Próxima" disabled={d.data?.nextOffset==null} onPress={()=>{if(d.data?.nextOffset!=null)O(d.data.nextOffset);}}/></Card>;
}
