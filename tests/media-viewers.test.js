// node tests/media-viewers.test.js
const fs=require('node:fs');
const path=require('node:path');
function testNativeMedia(code) {
  const sizes={ok:4,big:9*1024*1024,wrong:4,photo:4,restricted:4,trashed:4};
  let blobReads=0, allow=true;
  const folder=(id)=>({getId:()=>id,getParents:()=>iterator([])});
  function iterator(items){let i=0;return{hasNext:()=>i<items.length,next:()=>items[i++]};}
  const owner={getEmail:()=> 'owner@example.test'};
  const file=(id)=>({getOwner:()=>owner,getSharingAccess:()=> 'PRIVATE',getEditors:()=>[],getViewers:()=>[],getMimeType:()=>id==='wrong'?'video/quicktime':id==='photo'?'image/jpeg':'video/mp4',getName:()=>id+'.mp4',getSize:()=>sizes[id]||4,isTrashed:()=>id==='trashed',getParents:()=>iterator([folder(id==='restricted'?'vipVideo':id==='photo'?'basicPhoto':'basicVideo')]),getBlob:()=>({getBytes:()=>{blobReads++;return [1,2,3,4];}})});
  const DriveApp={Access:{PRIVATE:'PRIVATE'},getFileById:id=>file(id)};
  const Utilities={base64Encode:()=> 'AQIDBA=='};
  const api=new Function('DriveApp','Utilities',code+'\nvalidateSession_=()=>{if(!globalValid())throw Error("session");return {plan:"BASICO"}};getStructureIds_=()=>({levels:{BASICO:{fotosId:"basicPhoto",videosId:"basicVideo"},VIP:{fotosId:"vipPhoto",videosId:"vipVideo"}}});return getNativeVideoData;');
  // Use an explicit injected session predicate rather than real Google services.
  const get=new Function('DriveApp','Utilities','globalValid','Session',code+'\nvalidateSession_=()=>{if(!globalValid())throw Error("session");return {plan:"BASICO"}};getStructureIds_=()=>({levels:{BASICO:{fotosId:"basicPhoto",videosId:"basicVideo"},VIP:{fotosId:"vipPhoto",videosId:"vipVideo"}}});return getNativeVideoData;')(DriveApp,Utilities,()=>allow,{getEffectiveUser:()=>owner});
  const tests=[];function ok(label,value){if(!value)throw Error(label);tests.push(label);}
  ok('authorized native video',get('token','ok').base64==='AQIDBA=='&&blobReads===1);
  ok('size limit before blob read',get('token','big').reason==='UNSUPPORTED'&&blobReads===1);
  ok('unsupported MIME before blob read',get('token','wrong').reason==='UNSUPPORTED'&&blobReads===1);
  ok('wrong media folder rejected',!get('token','photo').success&&blobReads===1);
  ok('restricted plan rejected',!get('token','restricted').success&&blobReads===1);
  ok('trashed file rejected',!get('token','trashed').success&&blobReads===1);
  ok('malformed id rejected',!get('token','../ok').success&&blobReads===1);
  allow=false;ok('invalid session rejected before data read',!get('token','ok').success&&blobReads===1);
  return tests;
}
async function testMediaUI(html) {
  const source=html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);
  const elements=new Map(),pending=[],revoked=[];
  function node(){const classes=new Set(),attrs=new Map();return{children:[],dataset:{},style:{},value:'',textContent:'',isConnected:true,scrollTop:0,scrollLeft:0,duration:120,currentTime:30,playbackRate:1,classList:{add:(...a)=>a.forEach(x=>classes.add(x)),remove:(...a)=>a.forEach(x=>classes.delete(x)),contains:x=>classes.has(x),toggle:(x,on)=>on?classes.add(x):classes.delete(x)},setAttribute:(k,v)=>attrs.set(k,v),getAttribute:k=>attrs.get(k),removeAttribute(k){attrs.delete(k);if(k==='src')this.src='';},replaceChildren(...x){this.children=x;},appendChild(x){this.children.push(x);},querySelectorAll:()=>[],addEventListener(){},focus(){this.focused=true;},pause(){this.paused=true;},load(){},getClientRects:()=>[1]};}
  for(const id of ids)elements.set(id,node());
  const opener=node(),document={getElementById:id=>{if(!elements.has(id))throw Error(id);return elements.get(id);},createElement:()=>node(),addEventListener(){},body:node(),activeElement:opener};
  const google={script:{get run(){let success,failure;return{withSuccessHandler(fn){success=fn;return this;},withFailureHandler(fn){failure=fn;return this;},getNativeVideoData(token,id){pending.push({kind:'video',id,success,failure});},getCollectionDetails(token,type,id){pending.push({kind:'fallback',id,success,failure});},getImageData(token,id,mode){pending.push({kind:mode,id,success,failure});}};}}};
  const IntersectionObserver=class{observe(){} unobserve(){} disconnect(){}};
  const URL={createObjectURL:()=> 'blob:test',revokeObjectURL:url=>revoked.push(url)};
  const Blob=class{};
  const atob=()=>String.fromCharCode(1,2,3,4);
  const app=new Function('document','google','IntersectionObserver','URL','Blob','atob',source.replace(/\ninitApp\(\);\s*$/,'')+'\nreturn {setup(){SESSION={token:"test",plan:"VIP"};currentCollection={id:"collection",levelLabel:"VIP"};currentPhotos=Array.from({length:10},(_,i)=>({id:"p"+i,title:"Foto "+i}));currentVideos=[{id:"v1",title:"Video 1",nativeEligible:true},{id:"v2",title:"Video 2",nativeEligible:false}];},openPhoto,movePhoto,selectPhoto,togglePhotoZoom,closePhoto,openVideo,moveVideo,closeVideo,openDriveFallback,seekVideo,setVideoRate};')(document,google,IntersectionObserver,URL,Blob,atob);
  const tests=[];function ok(label,b){if(!b)throw Error(label);tests.push(label);}const e=id=>elements.get(id);
  app.setup();app.openPhoto(0);ok('photo counter and boundaries',e('galleryCounter').textContent==='1 de 10'&&e('galleryPrev').disabled&&e('galleryFilmstrip').children.length===7);
  app.movePhoto(1);ok('next photo',e('galleryCounter').textContent==='2 de 10');
  pending.find(x=>x.id==='p0').success({success:true,dataUrl:'data:old'});await Promise.resolve();ok('stale photo ignored',e('lightboxImage').src!=='data:old');
  pending.find(x=>x.id==='p1').success({success:true,dataUrl:'data:new'});await Promise.resolve();ok('current photo displayed',e('lightboxImage').src==='data:new');
  app.togglePhotoZoom();ok('zoom enabled',e('photoViewport').classList.contains('zoomed'));
  app.selectPhoto(9);ok('zoom reset and last boundary',!e('photoViewport').classList.contains('zoomed')&&e('galleryNext').disabled);
  app.closePhoto();ok('photo closed and focus restored',!e('photoModal').classList.contains('show')&&opener.focused&&e('lightboxImage').src==='');
  app.openVideo(0);const first=pending.find(x=>x.kind==='video');first.success({success:true,mimeType:'video/mp4',base64:'AQIDBA=='});ok('native video uses local Blob',e('nativeVideo').src==='blob:test'&&e('videoState').classList.contains('hidden'));
  app.seekVideo(10);ok('seek control',e('nativeVideo').currentTime===40);
  e('videoRate').value='1.5';app.setVideoRate();ok('speed control',e('nativeVideo').playbackRate===1.5);
  app.moveVideo(1);ok('release native source and explicit fallback',revoked.includes('blob:test')&&e('videoFallback').classList.contains('hidden')===false&&e('drivePlayerFrame').src==='about:blank');
  app.openDriveFallback();const fallback=pending.find(x=>x.kind==='fallback');fallback.success({success:true,items:[{id:'v2',previewUrl:'https://drive.google.com/file/d/v2/preview'}]});ok('fallback after renewed authorization',e('drivePlayerFrame').src==='https://drive.google.com/file/d/v2/preview');
  app.closeVideo();ok('video stops on close',e('drivePlayerFrame').src==='about:blank'&&!e('videoModal').classList.contains('show'));
  app.openVideo(0);const late=pending.filter(x=>x.kind==='video').pop();app.closeVideo();late.success({success:true,mimeType:'video/mp4',base64:'AQIDBA=='});ok('late video response ignored',e('nativeVideo').src===''&&!e('videoModal').classList.contains('show'));
  return tests;
}
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
(async()=>{for(const test of [...testNativeMedia(read('gscript/01_Cliente_Plataforma/Code.gs')),...await testMediaUI(read('gscript/01_Cliente_Plataforma/Index.html'))])console.log('PASS',test);})().catch(error=>{console.error(error);process.exitCode=1});
