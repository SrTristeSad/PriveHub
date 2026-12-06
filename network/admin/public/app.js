const $=id=>document.getElementById(id);
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(cls)n.className=cls;return n;};
const idPattern=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
function id(v){if(!idPattern.test(v??''))throw Error('Identificador inválido.');return v;}
let csrf='',account=null,section='overview',offset=0,generation=0,filters={},dialogGeneration=0;
const navs=[['overview','Visão geral'],['accounts','Usuários e criadores'],['reviews','Verificação de contas'],['channels','Canais'],['posts','Publicações'],['pending','Fila de revisão'],['reports','Denúncias de posts'],['subscriptions','Assinaturas'],['wallet','Carteira de teste'],['holds','Reservas'],['gifts','Presentes e comissões'],['rooms','Lives e chamadas'],['roomReports','Denúncias de salas'],['messageReports','Denúncias de mensagens'],['liveChatReports','Denúncias de chat ao vivo'],['notifications','Notificações']];
const names=Object.fromEntries(navs);
function showLogin(message=''){
 account=null;csrf='';generation++;dialogGeneration++;if($('dialog').open)$('dialog').close();$('screen').replaceChildren();$('dialog-body').replaceChildren();$('account').textContent='';$('shell').hidden=true;$('login').hidden=false;$('login-error').textContent=message;$('login-form').reset();
}
async function api(path,method='GET',data){
 const options={method,credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}};
 if(method==='POST'){options.headers['Content-Type']='application/json';options.headers['X-PH-Request']='1';if(csrf)options.headers['X-PH-CSRF']=csrf;if(data!==undefined)options.body=JSON.stringify(data);}
 let r;try{r=await fetch(path,options);}catch{throw Error('Falha de conexão com o painel.');}
 let d;try{d=await r.json();}catch{throw Error('Resposta inválida do servidor.');}
 if(r.status===401&&path!=='/session/login'){showLogin('Sessão encerrada. Entre novamente.');throw Error('Sessão encerrada.');}
 if(!r.ok)throw Error(d.message??'Operação não concluída.');
 return d;
}
function enter(d){account=d.account;csrf=d.csrf;$('login').hidden=true;$('shell').hidden=false;$('account').textContent=account.name;section='overview';offset=0;filters={};void render();}
$('login-form').addEventListener('submit',async e=>{
 e.preventDefault();const f=e.currentTarget,b=f.querySelector('button');b.disabled=true;$('login-error').textContent='';
 try{const d=new FormData(f);enter(await api('/session/login','POST',{email:d.get('email'),password:d.get('password')}));f.reset();}
 catch(e){$('login-error').textContent=e.message;}finally{b.disabled=false;}
});
$('logout').addEventListener('click',async()=>{
 try{const d=await api('/session/logout','POST',{});showLogin(d.revoked?'':'Sessão local encerrada; a revogação remota não foi confirmada.');}
 catch(e){if(account)$('notice').textContent=e.message;}
});
function button(label,fn,cls='secondary'){const b=el('button',label,cls);b.type='button';b.addEventListener('click',async()=>{b.disabled=true;try{await fn();}catch(e){if(account)$('notice').textContent=e.message;}finally{b.disabled=false;}});return b;}
function openDialog(title){dialogGeneration++;$('dialog-title').textContent=title;$('dialog-body').replaceChildren();if(!$('dialog').open)$('dialog').showModal();return {body:$('dialog-body'),generation:dialogGeneration};}
$('close-dialog').addEventListener('click',()=>$('dialog').close());
$('dialog').addEventListener('close',()=>{dialogGeneration++;$('dialog-body').replaceChildren();});
function printable(v){return v===null||v===undefined?'—':typeof v==='boolean'?(v?'Sim':'Não'):typeof v==='object'?JSON.stringify(v,null,2):String(v);}
function detail(obj){const dl=el('dl',undefined,'detail');for(const [k,v] of Object.entries(obj)){dl.append(el('dt',k),el('dd',printable(v)));}return dl;}
function showDetail(title,obj){const d=openDialog(title);d.body.append(detail(obj));}
function form(title,fields,onSubmit,warning=''){
 const d=openDialog(title),f=el('form'),inputs={};
 if(warning)f.append(el('p',warning,'warning'));
 for(const field of fields){
  const l=el('label',field.label),input=field.options?el('select'):el('input');
  if(field.options)for(const value of field.options){const o=el('option',typeof value==='string'?value:value.label);o.value=typeof value==='string'?value:value.value;input.append(o);}
  else{input.type=field.type??'text';if(field.min!==undefined)input.min=String(field.min);if(field.max!==undefined)input.max=String(field.max);if(input.type==='number')input.step='1';else input.maxLength=field.maxLength??120;}
  if(field.value!==undefined)input.value=String(field.value);input.required=true;inputs[field.key]=input;l.append(input);f.append(l);
 }
 const err=el('p','','form-error'),submit=el('button','Confirmar');submit.type='submit';f.append(err,submit);
 f.addEventListener('submit',async e=>{
  e.preventDefault();submit.disabled=true;err.textContent='';
  try{const values=Object.fromEntries(fields.map(x=>[x.key,x.type==='number'?Number(inputs[x.key].value):inputs[x.key].value]));await onSubmit(values);if(d.generation===dialogGeneration)$('dialog').close();if(account){await render();$('notice').textContent='Operação confirmada pela API.';}}
  catch(e){err.textContent=e.message;}finally{submit.disabled=false;}
 });
 d.body.append(f);
}
const reason={key:'reason',label:'Motivo / referência da decisão'};
const request=()=>crypto.randomUUID();
function review(a){
 const rid=id(a.id);
 form('Revisar conta '+a.name,[{key:'decision',label:'Decisão',options:['age:VERIFIED','age:REJECTED','age:PENDING','creator:VERIFIED','creator:REJECTED','creator:PENDING','creator:NONE','account:ACTIVE','account:SUSPENDED']},{key:'reference',label:'Referência opaca da verificação'}],v=>{
  const [field,value]=v.decision.split(':');return api('/api/identity/admin/accounts/'+rid+'/review','POST',{field,value,reference:v.reference});
 },'Aprovação exige verificação real e documentada fora deste painel. Não inclua documentos ou informações íntimas.');
}
function moderateChannel(c){form('Moderar canal',[{key:'status',label:'Situação',options:['SUSPENDED','ACTIVE'],value:c.status==='ACTIVE'?'SUSPENDED':'ACTIVE'},reason],v=>api('/api/channels/'+id(c.id)+'/moderation','POST',v),'A alteração afeta novas solicitações de acesso ao canal.');}
async function inspectPost(pid){
 const d=openDialog('Detalhes da publicação');d.body.append(el('p','Consultando…','muted'));
 const result=await api('/api/content/posts/'+id(pid));if(d.generation!==dialogGeneration)return;
 d.body.replaceChildren(detail(result.post));const media=el('div',undefined,'media-links');
 for(const m of result.media??[]){const a=el('a','Abrir anexo '+(media.children.length+1));a.href='/preview/'+id(m.id);a.target='_blank';a.rel='noopener noreferrer';media.append(a);}
 if(media.children.length){d.body.append(el('p','Anexos privados — abra somente quando necessário para revisão.','muted'),media);}
 if(result.post.status!=='REMOVED')d.body.append(button('Moderar',()=>moderatePost(result.post)));
}
function moderatePost(p){const opts=p.status==='PENDING'?['APPROVE','REJECT','REMOVE']:p.status==='REMOVED'?[]:['REMOVE'];if(!opts.length)throw Error('Publicação já removida.');form('Moderar publicação',[{key:'decision',label:'Decisão',options:opts},reason],v=>api('/api/content/posts/'+id(p.id)+'/moderation','POST',{...v,revision:Number(p.revision)}),'Verifique os anexos, idade, identidade, consentimento e direitos antes de aprovar.');}
function grant(){const requestId=request();form('Conceder cortesia',[{key:'accountId',label:'UUID da conta'},{key:'channelId',label:'UUID do canal'},{key:'planId',label:'UUID do plano'},{key:'days',label:'Dias',type:'number',min:1,max:365,value:30},reason],v=>api('/api/subscriptions/admin/grant','POST',{...v,requestId}),'Cortesia administrativa, sem pagamento ou repasse.');}
function revoke(s){const requestId=request();form('Revogar assinatura',[reason],v=>api('/api/subscriptions/admin/'+id(s.id)+'/revoke','POST',{...v,requestId,revision:Number(s.revision)}),'Revoga novos acessos exclusivos desta assinatura.');}
function adjust(kind){const requestId=request();form(kind==='issue'?'Emitir créditos fictícios':'Retirar créditos fictícios',[{key:'accountId',label:'UUID da conta'},{key:'amount',label:'Créditos inteiros',type:'number',min:1,max:10000000,value:100},reason],v=>api('/api/wallet/admin/'+kind,'POST',{...v,requestId}),'Ambiente TEST: sem valor monetário.');}
function endRoom(r){form('Encerrar sala',[reason],v=>api('/api/realtime/rooms/'+id(r.id)+'/end','POST',v),'Encerra a sessão e solicita remoção no LiveKit. A limpeza pode ficar pendente.');}
function table(items,columns,actions){
 const wrap=el('div',undefined,'table-wrap');
 if(!items.length){wrap.append(el('div','Nenhum registro nesta página.','empty'));return wrap;}
 const t=el('table'),thead=el('thead'),tr=el('tr');
 for(const [,label] of columns)tr.append(el('th',label));if(actions)tr.append(el('th','Ações'));
 thead.append(tr);t.append(thead);const tbody=el('tbody');
 for(const item of items){const row=el('tr');for(const [key] of columns){const td=el('td',printable(item[key]));if(['status','ageStatus','creatorStatus'].includes(key)&&/^[A-Z_]+$/.test(item[key]??''))td.className='state '+item[key];row.append(td);}
 if(actions){const td=el('td'),a=el('div',undefined,'actions');for(const b of actions(item))a.append(b);td.append(a);row.append(td);}tbody.append(row);}
 t.append(tbody);wrap.append(t);return wrap;
}
const specs={
 accounts:{path:'/api/identity/admin/accounts',key:'accounts',columns:[['name','Nome'],['email','E-mail'],['role','Perfil'],['ageStatus','Maioridade'],['creatorStatus','Criador'],['status','Situação']],actions:a=>[button('Detalhes',()=>showDetail('Conta',a)),...(a.role==='USER'?[button('Revisar',()=>review(a))]:[])]},
 reviews:{path:'/api/identity/admin/reviews',key:'accounts',columns:[['name','Nome'],['email','E-mail'],['ageStatus','Maioridade'],['creatorStatus','Criador']],actions:a=>[button('Revisar',()=>review(a))]},
 channels:{path:'/api/channels/admin',key:'channels',columns:[['name','Canal'],['handle','Identificador'],['status','Situação'],['ownerId','Proprietário']],actions:c=>[button('Planos',async()=>{const d=openDialog('Canal e planos');const r=await api('/api/channels/'+id(c.id));if(d.generation!==dialogGeneration)return;d.body.append(detail(r.channel),table(r.plans??[],[['id','UUID'],['name','Plano'],['level','Nível'],['priceCents','Centavos'],['status','Situação']]));}),button('Moderar',()=>moderateChannel(c))]},
 posts:{path:'/api/content/admin/posts',key:'items',columns:[['title','Título'],['visibility','Acesso'],['status','Situação'],['channelId','Canal'],['createdAt','Criado (UTC)']],actions:p=>[button('Inspecionar',()=>inspectPost(p.id)),...(p.status!=='REMOVED'?[button('Moderar',()=>moderatePost(p))]:[])]},
 pending:{path:'/api/content/admin/review',key:'items',columns:[['title','Título'],['visibility','Acesso'],['createdAt','Criado (UTC)']],actions:p=>[button('Inspecionar',()=>inspectPost(p.id)),button('Moderar',()=>moderatePost(p))]},
 reports:{path:'/api/content/admin/reports',key:'items',columns:[['category','Categoria'],['postId','Publicação'],['detail','Descrição'],['createdAt','Criado (UTC)']],actions:r=>[button('Inspecionar',()=>inspectPost(r.postId)),button('Resolver',()=>form('Resolver denúncia',[reason],v=>api('/api/content/admin/reports/'+id(r.id)+'/resolve','POST',v),'Resolver não remove automaticamente a publicação.'))]},
 subscriptions:{path:'/api/subscriptions/admin',key:'items',columns:[['accountId','Conta'],['channelId','Canal'],['planName','Plano'],['status','Situação'],['expiresAt','Validade (UTC)']],actions:s=>[button('Detalhes',()=>showDetail('Assinatura',s)),...(s.status==='ACTIVE'?[button('Revogar',()=>revoke(s),'danger')]:[])]},
 wallet:{path:'/api/wallet/admin/operations',key:'items',columns:[['kind','Operação'],['scope','Origem'],['reason','Motivo'],['createdAt','Criado (UTC)']],actions:o=>[button('Lançamentos',async()=>{const d=openDialog('Operação contábil');const r=await api('/api/wallet/admin/operations/'+id(o.id));if(d.generation!==dialogGeneration)return;d.body.append(detail(r.operation),table(r.entries??[],[['accountKey','Conta contábil'],['delta','Créditos']]));})]},
 gifts:{path:'/api/wallet/admin/gifts',key:'items',columns:[['status','Situação'],['amount','Créditos'],['fee','Comissão'],['creatorNet','Criador'],['createdAt','Criado (UTC)']],actions:g=>[button('Detalhes',()=>showDetail('Presente de teste',g))]},
 holds:{path:'/api/wallet/admin/holds',key:'items',columns:[['service','Serviço'],['status','Situação'],['amount','Créditos'],['fee','Comissão'],['creatorNet','Criador']],actions:h=>[button('Detalhes',()=>showDetail('Reserva',h))]},
 rooms:{path:'/api/realtime/admin/rooms',key:'items',columns:[['kind','Tipo'],['title','Título'],['status','Situação'],['channelId','Canal'],['expiresAt','Validade (UTC)'],['cleanupPending','Limpeza pendente']],actions:r=>[button('Detalhes',()=>showDetail('Sala',r)),...(['ACTIVE','INVITED'].includes(r.status)?[button('Encerrar',()=>endRoom(r),'danger')]:[])]},
 liveChatReports:{path:'/api/realtime/admin/chat-reports',key:'items',columns:[['category','Categoria'],['roomId','Sala'],['createdAt','Criado (UTC)']],actions:r=>[button('Inspecionar',()=>showDetail('Comentário denunciado',r)),button('Resolver',()=>form('Resolver denúncia do chat',[{key:'decision',label:'Decisão',options:[{value:'keep',label:'Manter comentário'},{value:'remove',label:'Remover comentário'}]},reason],v=>api('/api/realtime/admin/chat-reports/'+id(r.id)+'/resolve','POST',{reason:v.reason,remove:v.decision==='remove'}),'A resolução não encerra a transmissão nem suspende automaticamente a conta.'))]},
 messageReports:{path:'/api/messaging/admin/reports',key:'items',columns:[['category','Categoria'],['messageId','Mensagem'],['createdAt','Criado (UTC)']],actions:r=>[button('Inspecionar denúncia',()=>showDetail('Mensagem denunciada',r)),button('Resolver',()=>form('Resolver denúncia de mensagem',[reason],v=>api('/api/messaging/admin/reports/'+id(r.id)+'/resolve','POST',v),'A resolução registra a decisão; não exclui a mensagem nem suspende contas.'))]},
 roomReports:{path:'/api/realtime/admin/reports',key:'items',columns:[['category','Categoria'],['room_id','Sala'],['detail','Descrição'],['created_at','Criado (UTC)']],actions:r=>[button('Detalhes',()=>showDetail('Denúncia',r)),button('Consultar sala',async()=>{const d=openDialog('Sala denunciada');const x=await api('/api/realtime/rooms/'+id(r.room_id));if(d.generation!==dialogGeneration)return;d.body.append(detail(x.room));if(['ACTIVE','INVITED'].includes(x.room.status))d.body.append(button('Encerrar',()=>endRoom(x.room),'danger'));})]}
};
function toolbar(){
 const bar=el('div',undefined,'toolbar');
 if(section==='accounts'||section==='posts'||section==='gifts'){
  const f=el('form',undefined,'toolbar'),q=el('input');q.value=filters.q??'';q.placeholder='Nome ou e-mail';q.maxLength=120;
  if(section==='accounts'){const l=el('label','Busca');l.append(q);f.append(l);}
  const status=el('select'),options=section==='gifts'?['','PENDING','SETTLED','DECLINED','EXPIRED']:section==='accounts'?['','ACTIVE','SUSPENDED']:['','DRAFT','PENDING','PUBLISHED','REJECTED','ARCHIVED','REMOVED'];
  for(const v of options){const o=el('option',v||'Todos');o.value=v;status.append(o);}status.value=filters.status??'';
  const l=el('label','Situação');l.append(status);f.append(l);
  const search=el('button','Filtrar');search.type='submit';f.append(search);
  f.addEventListener('submit',e=>{e.preventDefault();filters={status:status.value,...(section==='accounts'?{q:q.value}:{})};offset=0;void render();});bar.append(f);
 }
 if(section==='subscriptions')bar.append(button('Conceder cortesia',grant));
 if(section==='wallet')bar.append(button('Emitir créditos',()=>adjust('issue')),button('Retirar créditos',()=>adjust('burn'),'danger'));
 bar.append(button('Atualizar',render));return bar;
}
async function render(){
 if(!account)return;const g=++generation,s=section;const root=$('screen');$('heading').textContent=names[s];$('notice').textContent='';root.setAttribute('aria-busy','true');root.replaceChildren(el('p','Consultando…','muted'));
 for(const b of $('nav').children)b.classList.toggle('active',b.dataset.section===s);
 try{
  if(s==='overview'){
   const [status,queue]=await Promise.allSettled([api('/system/status'),api('/api/notifications/admin/queue')]);if(g!==generation)return;root.replaceChildren();
   const grid=el('div',undefined,'grid');
   if(status.status==='fulfilled'){const list=status.value.services;const summary=el('div',undefined,'card');summary.append(el('small','Serviços respondendo'),el('strong',list.filter(x=>x.ok).length+' / '+list.length));grid.append(summary);}
   const queueCard=el('div',undefined,'card');queueCard.append(el('small','Eventos de notificação pendentes'),el('strong',queue.status==='fulfilled'?queue.value.pendingEvents:'Indisponível'));grid.append(queueCard);
   const mode=el('div',undefined,'card');mode.append(el('small','Operação financeira'),el('strong','TEST','warning'));grid.append(mode);root.append(grid);
   if(status.status==='fulfilled'){const health=el('div',undefined,'grid');for(const item of status.value.services){const c=el('div',undefined,'card');c.append(el('h3',item.service),el('small','Porta '+item.port),el('p',item.ok?'Respondendo':'Sem resposta',item.ok?'ok':'off'));health.append(c);}root.append(health);}else root.append(el('p','Não foi possível consultar os serviços.','error'));
   root.append(el('p','Health HTTP não garante integração completa. Use o Manager para diagnóstico do MySQL e LiveKit.','muted'),button('Atualizar',render));return;
  }
  if(s==='notifications'){
   const d=await api('/api/notifications/admin/queue');if(g!==generation)return;root.replaceChildren();const c=el('div',undefined,'card');c.append(el('small','Eventos aguardando entrega'),el('strong',d.pendingEvents));root.append(c,el('p','Não há acesso a caixas individuais ou mensagens privadas. Push ainda não foi implementado.','muted'),button('Atualizar',render));return;
  }
  const spec=specs[s],query=new URLSearchParams({offset:String(offset)});for(const [k,v] of Object.entries(filters))if(v)query.set(k,v);
  const d=await api(spec.path+'?'+query);if(g!==generation)return;
  root.replaceChildren(toolbar(),table(d[spec.key]??[],spec.columns,spec.actions));
  if(s==='gifts'){
   const [wallet,monitor]=await Promise.allSettled([api('/api/wallet/admin/gifts/summary'),api('/api/realtime/admin/gifts/monitor')]);if(g!==generation)return;
   const grid=el('div',undefined,'grid');const metric=(label,value)=>{const c=el('div',undefined,'card');c.append(el('small',label),el('strong',String(value??'Indisponível')));grid.append(c);};
   const w=wallet.status==='fulfilled'?wallet.value:null,m=monitor.status==='fulfilled'?monitor.value:null;
   metric('Créditos brutos liquidados',w?.gross);metric('Comissão total',w?.commission);metric('Ganhos líquidos dos criadores',w?.creatorNet);metric('Presentes liquidados',w?.settled);metric('Pendentes na Wallet',w?.pending);metric('Recusados',w?.declined);metric('Expirados',w?.expired);metric('Pendentes na Realtime',m?.pending);metric('Realtime: prazo vencido, resultado desconhecido',m?.pastDeadline);metric('Pendente mais antigo (UTC)',m?m.oldestCreatedAt??'Nenhum':null);
   root.prepend(el('p','Totais históricos · TEST · não afetados pelo filtro da lista. Wallet e Realtime têm momentos de consulta independentes; pendências não são somáveis.','muted'),grid);
  }
  const pager=el('div',undefined,'pager');const prev=button('Anterior',()=>{offset=Math.max(0,offset-30);return render();});prev.disabled=offset===0;const next=button('Próxima',()=>{offset=d.nextOffset;return render();});next.disabled=d.nextOffset==null;pager.append(prev,el('small','Página '+(Math.floor(offset/30)+1)),next);if(s!=='reviews')root.append(pager);else root.append(el('p','Até 100 pendências retornadas pela API.','muted'));
 }catch(e){if(g===generation)root.replaceChildren(el('p',e.message,'error'),button('Tentar novamente',render));}
 finally{if(g===generation)root.setAttribute('aria-busy','false');}
}
for(const [key,label] of navs){const b=button(label,()=>{section=key;offset=0;filters={};return render();});b.dataset.section=key;$('nav').append(b);}
try{enter(await api('/session/me'));}catch(e){showLogin();}
