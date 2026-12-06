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
