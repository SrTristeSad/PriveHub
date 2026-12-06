// Run with node tests/site-settings.test.js
const fs=require('node:fs');const path=require('node:path');const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
function testSiteSettings(clientCode,adminCode,clientHtml,adminHtml){
  const tests=[];function ok(name,condition){if(!condition)throw new Error(name);tests.push(name);}
  const owner={getEmail:()=> 'owner@example.test'};let currentUser=owner,locked=false,serial=0,body='',writes=0;
  const files=new Map(),props={PRIVEHUB_CLIENTS_JSON_ID_V1:'database',ADMIN_MANAGER_PASSWORD_V1:'password'},cache=new Map();
  const initial={schemaVersion:2,revision:0,nextId:2,clients:[{id:1,nome:'Cliente teste',email:null,credentials:null,authVersion:null,plano:'VIP',dataCriacao:'2026-01-01',dataValidade:'2099-01-01',status:'ATIVO',observacoes:''}]};body=JSON.stringify(initial);
  function privateFile(id,mime,bytes){return {getId:()=>id,getName:()=>id,getOwner:()=>owner,isTrashed:()=>false,getSharingAccess:()=> 'PRIVATE',getEditors:()=>[],getViewers:()=>[],getMimeType:()=>mime,getSize:()=>bytes?.length||0,getBlob:()=>({getBytes:()=>bytes,getDataAsString:()=>body}),setContent:s=>{if(!locked)throw Error('unlocked');body=s;writes++;}};}
  files.set('database',privateFile('database','application/json'));
  const DriveApp={Access:{PRIVATE:'PRIVATE'},getFileById:id=>{if(!files.has(id))throw Error('missing');return files.get(id);},createFile:blob=>{const id='asset-'+(++serial);files.set(id,privateFile(id,blob.mime,blob.bytes));return files.get(id);}};
  const Session={getEffectiveUser:()=>owner,getActiveUser:()=>currentUser};
  const PropertiesService={getScriptProperties:()=>({getProperty:k=>props[k],setProperty:(k,v)=>props[k]=v,deleteProperty:k=>delete props[k]})};
  const CacheService={getScriptCache:()=>({get:k=>cache.get(k),put:(k,v)=>cache.set(k,v),remove:k=>cache.delete(k)})};
  const LockService={getScriptLock:()=>({tryLock:()=>{if(locked)return false;locked=true;return true;},waitLock:()=>{if(locked)throw Error('busy');locked=true;},releaseLock:()=>{locked=false;}})};
  const bytes=[137,80,78,71,13,10,26,10];
  const Utilities={getUuid:()=> '00000000-0000-4000-8000-'+String(++serial).padStart(12,'0'),base64Decode:v=>v==='iVBORw0KGgo='?bytes:[1,2,3],base64Encode:v=>v===bytes?'iVBORw0KGgo=':'AQID',newBlob:(bytes,mime,name)=>({bytes,mime,name})};
  const args=['DriveApp','Session','PropertiesService','CacheService','LockService','Utilities'],vals=[DriveApp,Session,PropertiesService,CacheService,LockService,Utilities];
  const admin=new Function(...args,adminCode.replace('const PASSWORD_ITERATIONS_ = 600000;','const PASSWORD_ITERATIONS_ = 2;')+'\nreturn {writeAdminAccount_,adminLogin,adminGetSiteSettings,adminSaveSiteSettings,adminGetSiteBrandImage};')(...vals);
  const client=new Function(...args,clientCode+'\nreturn {getPublicConfig,getSiteBrandImage};')(...vals);
  admin.writeAdminAccount_('owner@example.test','Test-password-123');
  const token=admin.adminLogin('owner@example.test','Test-password-123').token;ok('owner token',!!token);
  const initialSettings=admin.adminGetSiteSettings(token);ok('legacy schema 2 defaults without migration',initialSettings.success&&initialSettings.revision===0&&!initialSettings.hasAvatar);
  ok('public config whitelist',client.getPublicConfig().success&&!JSON.stringify(client.getPublicConfig()).includes('Cliente teste'));
  const draft={...initialSettings.settings,brandName:'Minha marca',profileName:'Meu perfil',theme:'light',accent:'#a81c50',background:'#ffffff',surface:'#f5f5f7',supportEmail:'Contato@Example.test',whatsapp:'5571999999999',contactUrl:'https://example.test/support'};
  const save=(settings,revision=0,extra={})=>admin.adminSaveSiteSettings(token,{settings,...extra},revision);
  ok('unauthorized save rejected',!admin.adminSaveSiteSettings('bad',{settings:draft},0).success&&writes===0);
  currentUser={getEmail:()=> 'other@example.test'};ok('non-owner cannot read settings',!admin.adminGetSiteSettings(token).success);currentUser=owner;
  ok('unsafe scheme rejected',!save({...draft,contactUrl:'javascript:alert(1)'}).success);
  ok('credentials in URL rejected',!save({...draft,contactUrl:'https://user:pass@example.test'}).success);
  ok('bad contrast rejected',!save({...draft,accent:'#ffffff'}).success);
  ok('bad color rejected',!save({...draft,accent:'red;display:none'}).success);
  ok('invalid whatsapp rejected',!save({...draft,whatsapp:'+55 71'}).success);
  ok('bad image signature rejected',!save(draft,0,{avatar:{action:'upload',mime:'image/png',base64:'AQID'}}).success&&writes===0);
  const upload={action:'upload',mime:'image/png',base64:'iVBORw0KGgo='};
  const saved=save({...draft,avatarId:'database'},0,{avatar:upload});ok('save and image upload',saved.success&&saved.revision===1&&saved.hasAvatar);
  const after=JSON.parse(body);ok('client records preserved',JSON.stringify(after.clients)===JSON.stringify(initial.clients)&&after.revision===1);
  ok('arbitrary supplied asset id ignored',after.siteSettings.avatarId!=='database');
  const pub=client.getPublicConfig();ok('public fields normalized',pub.success&&pub.config.brandName==='Minha marca'&&pub.config.supportEmail==='contato@example.test'&&pub.config.contactUrl==='https://example.test/support');
  ok('private ids omitted',!JSON.stringify(pub).includes(after.siteSettings.avatarId)&&!('avatarId'in pub.config));
  ok('public selected branding only',client.getSiteBrandImage('avatar').dataUrl==='data:image/png;base64,iVBORw0KGgo='&&!client.getSiteBrandImage('database').success);
  ok('admin preview authorized',admin.adminGetSiteBrandImage(token,'avatar').success&&!admin.adminGetSiteBrandImage('bad','avatar').success);
  ok('stale revision rejected',!save(draft,0).success&&writes===1);
  ok('remove image and contact fallback',save({...draft,contactUrl:''},1,{avatar:{action:'remove'}}).success&&client.getPublicConfig().config.contactUrl==='https://wa.me/5571999999999'&&!client.getPublicConfig().config.hasAvatar);
  ok('removed slot inaccessible',client.getSiteBrandImage('avatar').dataUrl==='');
  ok('email contact fallback',save({...draft,contactUrl:'',whatsapp:''},2).success&&client.getPublicConfig().config.contactUrl==='mailto:contato@example.test');
  ok('assistance and renewal links',save({...draft,helpUrl:'https://example.test/help',renewalUrl:'https://example.test/renew',supportHours:'Segunda a sexta'},3).success&&client.getPublicConfig().config.helpUrl==='https://example.test/help'&&client.getPublicConfig().config.renewalUrl==='https://example.test/renew'&&client.getPublicConfig().config.supportHours==='Segunda a sexta');
  ok('invalid assistance link rejected',!save({...draft,helpUrl:'javascript:alert(1)'},4).success);
  ok('invalid renewal link rejected',!save({...draft,renewalUrl:'http://example.test/renew'},4).success);
  ok('locks released',!locked);
  for(const html of [clientHtml,adminHtml]){
    const js=html.match(/<script>([\s\S]*?)<\/script>/)[1];new Function(js);
    const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);if(ids.length!==new Set(ids).size)throw Error('duplicate ids');
    const missing=[...js.matchAll(/(?:getElementById|mediaEl|isOpen|el)\('([^']+)'\)/g)].map(x=>x[1]).filter(x=>!ids.includes(x));
    if(missing.length)throw Error('missing ids: '+missing);
  }
  ok('editor and client markup connected',adminHtml.includes('adminSaveSiteSettings(token,payload,siteRevision)')&&clientHtml.includes('getSiteBrandImage(kind)')&&clientHtml.includes('applyTheme(cfg)'));
  return tests;
}
for(const name of testSiteSettings(read('gscript/01_Cliente_Plataforma/Code.gs'),read('gscript/02_Administracao_JSON/Code.gs'),read('gscript/01_Cliente_Plataforma/Index.html'),read('gscript/02_Administracao_JSON/Index.html')))console.log('PASS',name);
