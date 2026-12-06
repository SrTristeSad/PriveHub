// node tests/publications.test.js
const fs=require('node:fs');const path=require('node:path');const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
function testPublications(clientCode,adminCode){
 const tests=[];const ok=(n,v)=>{if(!v)throw Error(n);tests.push(n)};
 const owner={getEmail:()=> 'owner@example.test'};let active=owner,serial=0,locked=false;
 const props={PRIVEHUB_CLIENTS_JSON_ID_V1:'db'},cache=new Map(),files=new Map(),folders=new Map();
 let body=JSON.stringify({schemaVersion:2,revision:0,nextId:1,clients:[]});
 const iter=items=>{let i=0;return {hasNext:()=>i<items.length,next:()=>items[i++]};};
 function entity(id,name,parent,mime,bytes){
  let trash=false,sharing='PRIVATE';const children=[];
  const x={getId:()=>id,getName:()=>name,getOwner:()=>owner,isTrashed:()=>trash,setTrashed:v=>trash=v,getSharingAccess:()=>sharing,setSharing:v=>sharing=v,getEditors:()=>[],getViewers:()=>[],getParents:()=>iter(parent?[parent]:[]),getLastUpdated:()=>new Date(1000),getMimeType:()=>mime,getSize:()=>bytes?.length||0,getBlob:()=>({getDataAsString:()=>body,getBytes:()=>bytes,getContentType:()=>mime}),setContent:s=>{if(!locked)throw Error('unlocked');body=s;},getFiles:()=>iter(children.filter(y=>files.has(y.getId()))),getFolders:()=>iter(children.filter(y=>folders.has(y.getId()))),createFolder:n=>{const f=entity('folder-'+(++serial),n,x);folders.set(f.getId(),f);children.push(f);return f;},createFile:b=>{const f=entity('file-'+(++serial),b.name,x,b.mime,b.bytes);files.set(f.getId(),f);children.push(f);return f;}};
  return x;
 }
 const root=entity('root','Drive'),db=entity('db','db',root,'application/json');
 files.set('db',db);
 const DriveApp={Access:{PRIVATE:'PRIVATE'},getFileById:id=>{if(!files.has(id))throw Error('missing file');return files.get(id);},getFolderById:id=>{if(!folders.has(id))throw Error('missing folder');return folders.get(id);},createFolder:n=>root.createFolder(n)};
 const PropertiesService={getScriptProperties:()=>({getProperty:k=>props[k],setProperty:(k,v)=>props[k]=v,deleteProperty:k=>delete props[k]})};
 const CacheService={getScriptCache:()=>({get:k=>cache.get(k),put:(k,v)=>cache.set(k,v),remove:k=>cache.delete(k)})};
 const LockService={getScriptLock:()=>({tryLock:()=>{if(locked)return false;locked=true;return true;},waitLock:()=>{if(locked)throw Error('locked');locked=true;},releaseLock:()=>locked=false})};
 const Session={getActiveUser:()=>active,getEffectiveUser:()=>owner};
 const png=[137,80,78,71,13,10,26,10],mp4=[0,0,0,12,102,116,121,112,0,0,0,0];
 const Utilities={getUuid:()=> '00000000-0000-4000-8000-'+String(++serial).padStart(12,'0'),newBlob:(bytes,mime,name)=>({bytes,mime,name}),base64Decode:s=>s==='iVBORw0KGgo='?png:s==='AAAADGZ0eXAAAAAA'?mp4:[1,2,3],base64Encode:()=> 'encoded'};
 const args=['DriveApp','PropertiesService','CacheService','LockService','Session','Utilities'],vals=[DriveApp,PropertiesService,CacheService,LockService,Session,Utilities];
 const admin=new Function(...args,adminCode.replace('const PASSWORD_ITERATIONS_ = 600000;','const PASSWORD_ITERATIONS_ = 2;')+'\nreturn {writeAdminAccount_,adminLogin,adminListPublications,adminCreatePublication,adminGetPublication,adminUploadPublicationMedia,adminUpdatePublication,adminRemovePublicationMedia};')(...vals);
 const legacy={levels:{}};for(const level of ['BASICO','PREMIUM','VIP']){const f=root.createFolder(level);legacy.levels[level]={fotosId:f.createFolder('FOTOS').getId(),videosId:f.createFolder('VIDEOS').getId()};}
 let plan='BASICO';
 const client=new Function(...args,'getDb','getPlan','structure',clientCode+'\nvalidateSession_=()=>({plan:getPlan(),publications:publicationList_(getDb())});getStructureIds_=()=>structure;return {getLibraryCatalog,getCollectionDetails,getImageData,getNativeVideoData,mediaAccess_,validateDatabase_};')(...vals,()=>JSON.parse(body),()=>plan,legacy);
 admin.writeAdminAccount_('owner@example.test','Test-password-123');
 const token=admin.adminLogin('owner@example.test','Test-password-123').token;
 const draft={title:'Ensaio',caption:'Legenda',type:'FOTOS',level:'VIP',status:'DRAFT'};
 ok('unauthorized create denied',!admin.adminCreatePublication('bad',draft).success);
 const created=admin.adminCreatePublication(token,draft);ok('draft creation',created.success&&created.post.status==='DRAFT');
 let post=created.post;const id=post.folderId,pid='POST_'+id;
 const upload={name:'test.png',mime:'image/png',base64:'iVBORw0KGgo='};
 const update=(status,level='VIP')=>{const r=admin.adminUpdatePublication(token,id,post.revision,{...draft,status,level});if(r.success)post=r.post;return r;};
 ok('empty publication cannot publish',!update('PUBLISHED').success);
 ok('bad signature rejected',!admin.adminUploadPublicationMedia(token,id,post.revision,{...upload,base64:'AQID'}).success);
 const uploaded=admin.adminUploadPublicationMedia(token,id,post.revision,upload);ok('private image upload',uploaded.success);post=uploaded.post;
 const item=admin.adminGetPublication(token,id).items[0],fid=item.id;
 plan='VIP';ok('draft hidden from VIP',!client.getLibraryCatalog('t').photos.length&&!client.getCollectionDetails('t','FOTOS',pid).success&&!client.getImageData('t',fid,'full').success);
 ok('stale revision rejected',!admin.adminUpdatePublication(token,id,1,{...draft,status:'PUBLISHED'}).success);
 ok('publish succeeds',update('PUBLISHED').success);
 plan='BASICO';ok('basic cannot see VIP post',!client.getLibraryCatalog('t').photos.length&&!client.getImageData('t',fid,'full').success&&!client.getCollectionDetails('t','FOTOS',pid).success);
 plan='VIP';const cat=client.getLibraryCatalog('t');
 ok('VIP sees caption and private image',cat.success&&cat.photos[0].caption==='Legenda'&&client.getImageData('t',fid,'full').success&&client.getCollectionDetails('t','FOTOS',pid).items.length===1);
 ok('raw folder ID cannot bypass post check',!client.getCollectionDetails('t','FOTOS',id).success);
 ok('upload blocked while published',!admin.adminUploadPublicationMedia(token,id,post.revision,upload).success);
 ok('remove blocked while published',!admin.adminRemovePublicationMedia(token,id,post.revision,fid).success);
 ok('archive revokes all media access',update('ARCHIVED').success&&!client.getImageData('t',fid,'full').success&&!client.getLibraryCatalog('t').photos.length);
 ok('return to draft',update('DRAFT','BASICO').success);
 ok('wrong file cannot be removed',!admin.adminRemovePublicationMedia(token,id,post.revision,'db').success);
 ok('publish with lower plan',update('PUBLISHED','BASICO').success);
 plan='BASICO';ok('basic now sees post',client.getLibraryCatalog('t').photos.length===1);
 files.get(fid).setSharing('ANYONE');ok('managed public file omitted and denied',!client.getImageData('t',fid,'full').success&&!client.getLibraryCatalog('t').photos.length);files.get(fid).setSharing('PRIVATE');
 ok('draft for removal',update('DRAFT','BASICO').success);
 const removed=admin.adminRemovePublicationMedia(token,id,post.revision,fid);ok('remove moves file to trash',removed.success&&files.get(fid).isTrashed());
 const vd={title:'Clip',caption:'Vídeo',type:'VIDEOS',level:'PREMIUM',status:'DRAFT'};
 let vp=admin.adminCreatePublication(token,vd).post;
 vp=admin.adminUploadPublicationMedia(token,vp.folderId,vp.revision,{name:'clip.mp4',mime:'video/mp4',base64:'AAAADGZ0eXAAAAAA'}).post;
 const vid=admin.adminGetPublication(token,vp.folderId).items[0].id;
 ok('draft video denied',!client.getNativeVideoData('t',vid).success);
 vp=admin.adminUpdatePublication(token,vp.folderId,vp.revision,{...vd,status:'PUBLISHED'}).post;
 ok('basic cannot stream premium',!client.getNativeVideoData('t',vid).success);
 plan='PREMIUM';ok('premium can stream managed video',client.getNativeVideoData('t',vid).success&&client.getLibraryCatalog('t').videos.length===1);
 ok('invalid type rejected',!client.getCollectionDetails('t','FOTOS','POST_'+vp.folderId).success);
 ok('locks released',!locked);
 return tests;
}
for(const name of testPublications(read('gscript/01_Cliente_Plataforma/Code.gs'),read('gscript/02_Administracao_JSON/Code.gs')))console.log('PASS',name);
