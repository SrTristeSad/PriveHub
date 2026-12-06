// node tests/backups-performance.test.js
const fs=require('node:fs');const path=require('node:path');const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
function testBackups(code){
 const results=[];const ok=(n,v)=>{if(!v)throw Error(n);results.push(n)};
 const owner={getEmail:()=> 'owner@example.test'};let active=owner,effective=owner,serial=0,locked=false,fail=false;
 const props={PRIVEHUB_CLIENTS_JSON_ID_V1:'db'},cache=new Map(),folders=new Map(),files=new Map(),triggers=[];
 let snapshots=[];const original=JSON.stringify({schemaVersion:2,revision:4,nextId:1,clients:[]});
 function item(id,content){let sharing='PRIVATE';return{getId:()=>id,getOwner:()=>owner,isTrashed:()=>false,getSharingAccess:()=>sharing,setSharing:s=>sharing=s,getEditors:()=>[],getViewers:()=>[],getBlob:()=>({getDataAsString:()=>content})};}
 files.set('db',item('db',original));
 const DriveApp={Access:{PRIVATE:'PRIVATE'},getFileById:id=>files.get(id),getFolderById:id=>folders.get(id),createFolder:n=>{const folder=item('folder-'+(++serial),'');folder.createFile=(name,body,mime)=>{if(fail)throw Error('drive failure');if(!locked)throw Error('unlocked backup');const f=item('backup-'+(++serial),body);files.set(f.getId(),f);snapshots.push({name,body,mime});return f;};folders.set(folder.getId(),folder);return folder;}};
 const PropertiesService={getScriptProperties:()=>({getProperty:k=>props[k],setProperty:(k,v)=>props[k]=v,deleteProperty:k=>delete props[k]})};
 const CacheService={getScriptCache:()=>({get:k=>cache.get(k),put:(k,v)=>cache.set(k,v),remove:k=>cache.delete(k)})};
 const LockService={getScriptLock:()=>({tryLock:()=>{if(locked)return false;locked=true;return true;},waitLock:()=>{if(locked)throw Error('locked');locked=true;},releaseLock:()=>locked=false})};
 const Session={getActiveUser:()=>active,getEffectiveUser:()=>effective,getScriptTimeZone:()=> 'UTC'};
 const Utilities={getUuid:()=> '00000000-0000-4000-8000-'+String(++serial).padStart(12,'0'),formatDate:d=>d.toISOString().slice(0,10)};
 const ScriptApp={getProjectTriggers:()=>triggers.slice(),newTrigger:name=>({timeBased(){return this},everyDays(n){if(n!==1)throw Error('not daily');return this},create(){const t={getHandlerFunction:()=>name};triggers.push(t);return t}}),deleteTrigger:t=>triggers.splice(triggers.indexOf(t),1)};
 const args=['DriveApp','PropertiesService','CacheService','LockService','Session','Utilities','ScriptApp'],vals=[DriveApp,PropertiesService,CacheService,LockService,Session,Utilities,ScriptApp];
 const api=new Function(...args,code.replace('const PASSWORD_ITERATIONS_ = 600000;','const PASSWORD_ITERATIONS_ = 2;')+'\nreturn {writeAdminAccount_,adminLogin,adminBackupStatus,adminBackupNow,adminSetAutomaticBackup,backupDiarioPriveHub_};')(...vals);
 api.writeAdminAccount_('owner@example.test','Test-password-123');const token=api.adminLogin('owner@example.test','Test-password-123').token;
 ok('disabled by default',api.adminBackupStatus(token).enabled===false);
 ok('unauthenticated backup rejected',!api.adminBackupNow('bad').success&&!snapshots.length);
 ok('manual backup private snapshot',api.adminBackupNow(token).success&&snapshots.length===1&&JSON.stringify(JSON.parse(snapshots[0].body))===original);
 ok('credentials excluded',!snapshots[0].body.includes('ADMIN_ACCOUNT')&&!snapshots[0].body.includes('Test-password'));
 ok('enabling daily trigger',api.adminSetAutomaticBackup(token,true).enabled&&triggers.length===1);
 ok('idempotent enabling',api.adminSetAutomaticBackup(token,true).success&&triggers.length===1);
 ok('trigger effective account guard',(()=>{effective={getEmail:()=> 'other@example.test'};api.backupDiarioPriveHub_();effective=owner;return snapshots.length===1})());
 active={getEmail:()=> ''};ok('scheduled backup without active user',api.backupDiarioPriveHub_().success&&snapshots.length===2);active=owner;
 ok('daily deduplication',api.backupDiarioPriveHub_().skipped&&snapshots.length===2);
 ok('manual backup independent of daily',api.adminBackupNow(token).success&&snapshots.length===3);
 ok('private backup folder required',(()=>{const folder=folders.get(props.PRIVEHUB_BACKUP_FOLDER_V1);folder.setSharing('ANYONE');const denied=!api.adminBackupNow(token).success;folder.setSharing('PRIVATE');return denied&&snapshots.length===3})());
 const saved=JSON.parse(props.PRIVEHUB_BACKUP_STATE_V1);delete saved.lastAutoDay;props.PRIVEHUB_BACKUP_STATE_V1=JSON.stringify(saved);fail=true;let threw=false;try{api.backupDiarioPriveHub_()}catch(e){threw=true}fail=false;
 ok('scheduled failure visible',threw&&!!api.adminBackupStatus(token).lastError);
 ok('successful retry clears error',api.backupDiarioPriveHub_().success&&!api.adminBackupStatus(token).lastError);
 ok('disable removes only backup trigger',api.adminSetAutomaticBackup(token,false).success&&!triggers.length);
 api.backupDiarioPriveHub_();ok('disabled trigger no action',snapshots.length===4);
 ok('locks released',!locked);
 return results;
}
function testCache(html){
 const js=html.match(/<script>([\s\S]*?)<\/script>/)[1];const start=js.indexOf('const IMAGE_CACHE = new Map();'),end=js.indexOf('function pumpImageQueue()',start);
 const api=new Function(js.slice(start,end)+'\nreturn {rememberImage,cachedImage,IMAGE_CACHE,MAX_IMAGE_CACHE_CHARS};')();
 const tests=[];function ok(n,v){if(!v)throw Error(n);tests.push(n)}
 for(let i=0;i<60;i++)api.rememberImage('k'+i,'a');
 api.cachedImage('k0');api.rememberImage('new','b');
 ok('LRU preserves recently used image',api.IMAGE_CACHE.has('k0')&&!api.IMAGE_CACHE.has('k1'));
 api.rememberImage('large','x'.repeat(api.MAX_IMAGE_CACHE_CHARS+1));
 ok('oversized cache entry skipped',!api.IMAGE_CACHE.has('large'));
 api.IMAGE_CACHE.clear();api.rememberImage('big1','x'.repeat(15*1024*1024));api.rememberImage('big2','x'.repeat(15*1024*1024));
 ok('total cache limit enforced',!api.IMAGE_CACHE.has('big1')&&api.IMAGE_CACHE.has('big2'));
 ok('full images prioritized',js.includes("if(mode==='full')IMAGE_QUEUE.unshift(task)"));
 ok('refresh invalidates pending media',js.includes("sessionGeneration++;\n  IMAGE_INFLIGHT.clear();"));
 return tests;
}
for(const name of [...testBackups(read('gscript/02_Administracao_JSON/Code.gs')),...testCache(read('gscript/01_Cliente_Plataforma/Index.html'))])console.log('PASS',name);
