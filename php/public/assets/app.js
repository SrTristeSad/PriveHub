'use strict';
document.querySelectorAll('form[data-confirm]').forEach(form=>form.addEventListener('submit',e=>{if(!confirm(form.dataset.confirm))e.preventDefault();}));
const photos=[...document.querySelectorAll('a[data-photo]')],dialog=document.getElementById('photo-view');
if(dialog&&photos.length){
 let index=0;const image=dialog.querySelector('img');
 function select(i){index=(i+photos.length)%photos.length;image.classList.remove('zoom');image.src=photos[index].href;image.alt=photos[index].querySelector('img').alt;}
 photos.forEach((a,i)=>a.addEventListener('click',e=>{e.preventDefault();select(i);dialog.showModal();}));
 dialog.querySelector('[data-photo-prev]').onclick=()=>select(index-1);
 dialog.querySelector('[data-photo-next]').onclick=()=>select(index+1);
 dialog.querySelector('[data-photo-zoom]').onclick=()=>image.classList.toggle('zoom');
 dialog.querySelector('[data-photo-close]').onclick=()=>dialog.close();
 dialog.addEventListener('close',()=>{image.removeAttribute('src');image.classList.remove('zoom');});
 dialog.addEventListener('keydown',e=>{if(e.key==='ArrowLeft')select(index-1);if(e.key==='ArrowRight')select(index+1);});
 let x=0;image.addEventListener('touchstart',e=>x=e.changedTouches[0].clientX,{passive:true});image.addEventListener('touchend',e=>{const delta=e.changedTouches[0].clientX-x;if(Math.abs(delta)>50&&!image.classList.contains('zoom'))select(index+(delta>0?-1:1));},{passive:true});
}
const member=document.querySelector('[data-member]');
if(member){
 const nav=document.querySelector('[data-live-nav]');
 async function checkLive(){
  try{
   const r=await fetch('live-state.php',{cache:'no-store',credentials:'same-origin'});
   if(!r.ok)throw Error('session');
   const {live}=await r.json();nav.hidden=!live;nav.textContent=(live?.phase==='LIVE'?'● ':'')+'Ao vivo';
   if(member.dataset.page==='live'){
    if(!live){location.replace('index.php');return;}
    if(String(live.id)!==member.dataset.liveId||live.phase!==member.dataset.livePhase){location.reload();return;}
   }
  }catch(e){nav.hidden=true;if(member.dataset.page==='live'){location.replace('index.php');return;}}
  setTimeout(checkLive,member.dataset.page==='live'?10000:30000);
 }
 setTimeout(checkLive,5000);
}
document.querySelectorAll('[data-chat]').forEach(box=>{
 const id=box.dataset.live,admin=box.dataset.admin==='1',list=box.querySelector('[data-messages]'),notice=box.querySelector('[data-chat-status]'),form=box.querySelector('[data-chat-form]'),muted=box.querySelector('[data-muted]');
 let busy=false,stopped=false,timer;
 async function request(data){
  const body=new URLSearchParams({...data,csrf:box.dataset.csrf,live:id});
  const response=await fetch('chat.php?live='+encodeURIComponent(id),{method:'POST',body,credentials:'same-origin'});
  const result=await response.json();if(!response.ok||!result.success)throw Error(result.error||'Não foi possível concluir.');
 }
 function button(label,action,target){
  const b=document.createElement('button');b.type='button';b.className='outline';b.textContent=label;
  b.onclick=async()=>{if(busy)return;busy=true;try{await request({action,target:String(target)});await refresh();}catch(e){notice.textContent=e.message;}finally{busy=false;}};return b;
 }
 async function refresh(){
  if(stopped)return;
  try{
   const r=await fetch('chat.php?live='+encodeURIComponent(id),{cache:'no-store',credentials:'same-origin'});
   if(r.status===403){stopped=true;list.replaceChildren();form.querySelector('button').disabled=true;notice.textContent='Live encerrada ou acesso indisponível.';return;}
   const data=await r.json();if(!r.ok||!data.success)throw Error('Chat indisponível.');
   const bottom=list.scrollHeight-list.scrollTop-list.clientHeight<80;
   const fragment=document.createDocumentFragment();
   for(const m of data.messages){
    const row=document.createElement('div');row.className='chat-msg';
    const name=document.createElement('strong');name.textContent=m.display_name+(m.role==='ADMIN'?' · Criadora':'');if(m.role==='ADMIN')name.className='creator';
    const message=document.createElement('p');message.textContent=m.message;row.append(name,message);
    if(admin&&m.role==='MEMBER'){const actions=document.createElement('div');actions.className='actions';actions.append(button('Silenciar','mute',m.user_id),button('Excluir mensagem','delete',m.id));row.append(actions);}
    fragment.append(row);
   }
   list.replaceChildren(fragment);if(bottom||!list.scrollTop)list.scrollTop=list.scrollHeight;
   if(admin&&muted){muted.replaceChildren();for(const m of data.muted){muted.append(button('Liberar '+m.name,'unmute',m.user_id));}}
   if(!busy)notice.textContent='';
  }catch(e){notice.textContent='Chat indisponível. Tentando reconectar...';}
 }
 async function loop(){await refresh();if(!stopped)timer=setTimeout(loop,4000);}
 form.addEventListener('submit',async e=>{e.preventDefault();if(busy||stopped)return;const input=form.elements.message,text=input.value.trim();if(!text)return;busy=true;const b=form.querySelector('button');b.disabled=true;try{await request({action:'send',message:text});if(input.value.trim()===text)input.value='';await refresh();}catch(e){notice.textContent=e.message;}finally{busy=false;if(!stopped)b.disabled=false;}});
 window.addEventListener('pagehide',()=>{stopped=true;clearTimeout(timer);});
 loop();
});


// Sequential multipart uploads: no base64 conversion or whole-file buffering in JavaScript.
document.querySelectorAll('[data-album-upload]').forEach(form=>{
 const input=form.querySelector('[data-upload-input]'),drop=form.querySelector('[data-drop]'),queue=form.querySelector('[data-queue]'),send=form.querySelector('[data-upload-button]'),clear=form.querySelector('[data-clear-upload]'),refresh=form.querySelector('[data-refresh-album]'),status=form.querySelector('[data-upload-status]');
 const settings=document.querySelector('[data-album-settings]');
 let files=[],busy=false,finished=false,dirty=false,revision=Number(form.dataset.revision);
 input.multiple=true;input.required=false;send.disabled=true;
 if(settings)settings.addEventListener('input',()=>dirty=true);
 function select(items){
  if(busy||finished)return;
  for(const f of items)if(f instanceof File&&!files.some(x=>x.name===f.name&&x.size===f.size&&x.lastModified===f.lastModified))files.push(f);
  queue.replaceChildren();queue.hidden=!files.length;
  for(const f of files){
   const row=document.createElement('div');row.className='upload-item';
   const name=document.createElement('strong');name.textContent=f.name;
   const meta=document.createElement('span');meta.textContent=(f.size/1048576).toFixed(2)+' MiB · aguardando';
   const progress=document.createElement('progress');progress.max=100;progress.value=0;
   row.append(name,meta,progress);queue.append(row);
  }
  clear.hidden=!files.length;send.disabled=!files.length;status.textContent=files.length+' arquivo(s) selecionado(s).';
 }
 input.addEventListener('change',()=>{select(input.files);input.value='';});
 for(const event of ['dragenter','dragover'])drop.addEventListener(event,e=>{e.preventDefault();if(!busy&&!finished)drop.classList.add('dragging');});
 for(const event of ['dragleave','drop'])drop.addEventListener(event,e=>{e.preventDefault();drop.classList.remove('dragging');if(event==='drop'&&e.dataTransfer)select(e.dataTransfer.files);});
 clear.addEventListener('click',()=>{if(!busy&&!finished){files=[];select([]);}});
 function upload(file,row){
  return new Promise((resolve,reject)=>{
   const data=new FormData();data.append('csrf',form.dataset.csrf);data.append('id',form.dataset.album);data.append('revision',String(revision));data.append('file',file,file.name);
   const xhr=new XMLHttpRequest();xhr.open('POST','upload.php');xhr.responseType='json';
   const bar=row.querySelector('progress'),meta=row.querySelector('span');
   xhr.upload.onprogress=e=>{if(e.lengthComputable){bar.value=Math.floor(e.loaded/e.total*100);meta.textContent=bar.value+'% enviado';}else meta.textContent='Enviando...';};
   xhr.upload.onload=()=>{meta.textContent='Validando e salvando...';};
   xhr.onload=()=>{
    const r=xhr.response;
    if(xhr.status===200&&r?.success===true&&Number.isSafeInteger(r.revision)&&r.revision===revision+1){bar.value=100;resolve(r);}
    else reject(new Error(xhr.status===413?'A hospedagem recusou o tamanho do envio.':r?.error||'Envio não confirmado. Verifique o álbum antes de repetir.'));
   };
   xhr.onerror=()=>reject(new Error('Conexão interrompida. Verifique se o arquivo foi salvo antes de repetir.'));
   xhr.onabort=()=>reject(new Error('Envio interrompido. Confira o álbum.'));
   xhr.send(data);
  });
 }
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(busy||finished||!files.length)return;
  if(dirty){status.textContent='Salve primeiro as alterações do álbum e selecione os arquivos novamente.';return;}
  busy=true;finished=true;send.disabled=true;clear.disabled=true;input.disabled=true;
  const otherControls=[...document.querySelectorAll('main form:not([data-album-upload]) button, main form:not([data-album-upload]) input, main form:not([data-album-upload]) select, main form:not([data-album-upload]) textarea')];
  const disabled=otherControls.map(el=>el.disabled);otherControls.forEach(el=>el.disabled=true);
  let count=0;
  try{
   for(let i=0;i<files.length;i++){
    const row=queue.children[i],meta=row.querySelector('span');status.textContent='Enviando '+(i+1)+' de '+files.length+'...';
    try{const result=await upload(files[i],row);revision=result.revision;count++;meta.textContent='Salvo';row.classList.add('uploaded');}
    catch(err){meta.textContent=err.message;row.classList.add('upload-error');for(let j=i+1;j<files.length;j++)queue.children[j].querySelector('span').textContent='Não enviado';throw err;}
   }
   status.textContent=count+' arquivo(s) salvos. Atualize o álbum para ver as mídias e publicar.';
  }catch(err){status.textContent=count+' de '+files.length+' confirmados. '+err.message+' Atualize o álbum antes de tentar novamente.';}
  finally{busy=false;refresh.hidden=false;otherControls.forEach((el,i)=>el.disabled=disabled[i]);/* Revision-bearing forms must be refreshed before more mutations. */document.querySelectorAll('#album-editor form button').forEach(b=>b.disabled=true);}
 });
 window.addEventListener('beforeunload',e=>{if(busy){e.preventDefault();e.returnValue='';}});
});
