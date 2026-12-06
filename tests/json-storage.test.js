// node tests/json-storage.test.js
const fs=require('node:fs');const path=require('node:path');const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
function runAuthTests(c,a,adminHtml){
  // Speed up integration mocks only. Production remains at 600,000 iterations.
  const fast=s=>s.replace('const PASSWORD_ITERATIONS_ = 600000;','const PASSWORD_ITERATIONS_ = 2;');
  const tests=[];function ok(label,b){if(!b)throw Error(label);tests.push(label);}
  let body='',writes=0,createdFiles=0,backup=null,locked=false,share='PRIVATE',props={},cache=new Map(),counter=0,active='owner@example.test';
  const user={getEmail:()=> 'owner@example.test'};
  const file={getId:()=> 'file-id',getOwner:()=>user,isTrashed:()=>false,getSharingAccess:()=>share,getEditors:()=>[],getViewers:()=>[],getBlob:()=>({getDataAsString:()=>body}),setContent:s=>{if(!locked)throw Error('unlocked write');body=s;writes++;},getName:()=> 'privehub-clientes.json'};
  const DriveApp={Access:{PRIVATE:'PRIVATE'},getFileById:id=>{if(id!=='file-id')throw Error('bad id');return file;},createFile:(n,s)=>{if(n.includes('backup')){backup=s;return file;}createdFiles++;body=s;return file;}};
  const PropertiesService={getScriptProperties:()=>({getProperty:k=>props[k],setProperty:(k,v)=>props[k]=v,deleteProperty:k=>delete props[k]})};
  const Session={getEffectiveUser:()=>user,getActiveUser:()=>({getEmail:()=>active}),getScriptTimeZone:()=> 'UTC'};
  const Utilities={getUuid:()=> '00000000-0000-4000-8000-'+String(++counter).padStart(12,'0'),formatDate:(d,t,f)=>{const s=d.toISOString().slice(0,10);return f==='yyyy-MM-dd'?s:f==='dd'?s.slice(8):f==='MM'?s.slice(5,7):s.slice(0,4);}};
  const LockService={getScriptLock:()=>({waitLock:()=>{if(locked)throw Error('already locked');locked=true;},tryLock:()=>{if(locked)return false;locked=true;return true;},releaseLock:()=>{locked=false;}})};
  const CacheService={getScriptCache:()=>({get:k=>cache.get(k),put:(k,v)=>cache.set(k,v),remove:k=>cache.delete(k)})};
  const Logger={log:()=>{}},console={error:()=>{}};
  const args=['DriveApp','PropertiesService','Session','Utilities','LockService','CacheService','Logger','console'],vals=[DriveApp,PropertiesService,Session,Utilities,LockService,CacheService,Logger,console];
  const admin=new Function(...args,fast(a)+'\nreturn {adminLogin,adminGetData,adminCreateClient,adminSetAccess,adminRenewClient,adminUpdateClient,adminDeleteClient,configurarGerenciador};')(...vals);
  const client=new Function(...args,fast(c)+'\nreturn {loginWithEmail,validateExistingSession,getAllowedLevels_,passwordDigest_};')(...vals);
  const cfg=admin.configurarGerenciador();admin.configurarGerenciador();
  ok('schema 2 and idempotent install',JSON.parse(body).schemaVersion===2&&createdFiles===1);
  const token=admin.adminLogin(cfg.emailAdmin,cfg.senhaAdmin).token;ok('owner login',!!token);
  active='other@example.test';ok('non-owner denied',!admin.adminGetData(token).success);active='owner@example.test';
  const password='Test-password-123',other='Other-password-456';
  const create=(email,senha=password)=>admin.adminCreateClient(token,{nome:'Teste',plano:'PREMIUM',dias:30,email,senha});
  ok('invalid token rejected',!admin.adminCreateClient('bad',{}).success);
  ok('short password rejected',!create('short@example.test','short').success);
  const first=create(' Member@Example.test ');ok('email normalized',first.success&&first.cliente.email==='member@example.test');
  const id=first.cliente.id,record=JSON.parse(body).clients[0];
  ok('password is not plaintext',!body.includes(password)&&record.credentials.algorithm==='PBKDF2-HMAC-SHA256'&&record.credentials.hash.length===64&&!('codigo'in record));
  ok('no secret in create/list response',!JSON.stringify(first).includes('credentials')&&!JSON.stringify(admin.adminGetData(token)).includes('credentials'));
  ok('duplicate email denied',!create('MEMBER@example.test').success);
  ok('wrong password denied',!client.loginWithEmail('member@example.test',other,true).success);
  ok('age confirmation required',!client.loginWithEmail('member@example.test',password,false).success);
  const login=client.loginWithEmail('MEMBER@example.test',password,true);ok('login success',login.success&&login.session.email==='member@example.test');
  ok('allowed levels only',JSON.stringify(client.getAllowedLevels_('PREMIUM'))==='["BASICO","PREMIUM"]');
  const edit=(email,senha,status='ATIVO')=>admin.adminUpdateClient(token,id,'member@example.test',{email,senha,nome:'Teste',plano:'BASICO',dataValidade:'2099-01-01',status});
  ok('password update and session revocation',edit('member@example.test',other).success&&!client.validateExistingSession(login.session.token).success);
  ok('old password rejected',!client.loginWithEmail('member@example.test',password,true).success);
  const current=client.loginWithEmail('member@example.test',other,true);ok('new password works',current.success&&current.session.plan==='BASICO');
  ok('block revokes existing session',admin.adminSetAccess(token,id,'member@example.test',false).success&&!client.validateExistingSession(current.session.token).success);
  ok('renew preserves account',admin.adminRenewClient(token,id,'member@example.test',30).success);
  ok('delete account',admin.adminDeleteClient(token,id,'member@example.test').success);
  // Independent legacy migration, with backup and pending credentials.
  body=JSON.stringify({schemaVersion:1,revision:7,nextId:3,clients:[{id:2,codigo:'LEGACY',nome:'Antigo',plano:'VIP',dataCriacao:'2025-01-01',dataValidade:'2099-01-01',status:'ATIVO',observacoes:'ok'}]});
  admin.configurarGerenciador();const migrated=JSON.parse(body).clients[0];
  ok('migration preserves entitlement and removes code',migrated.id===2&&migrated.plano==='VIP'&&migrated.email===null&&!('codigo'in migrated)&&JSON.parse(backup).schemaVersion===1);
  ok('pending account cannot login or be enabled',!admin.adminSetAccess(token,2,'',true).success&&admin.adminGetData(token).clientes[0].pendingCredentials);
  ok('legacy account activation',admin.adminUpdateClient(token,2,'',{email:'legacy@example.test',senha:password,nome:'Antigo',plano:'VIP',dataValidade:'2099-01-01',status:'ATIVO'}).success&&client.loginWithEmail('legacy@example.test',password,true).success);
  for(let i=0;i<5;i++)client.loginWithEmail('limited@example.test',password,true);
  ok('rate limit',client.loginWithEmail('limited@example.test',password,true).error.includes('Muitas tentativas'));
  share='ANYONE';ok('public database rejected',!admin.adminGetData(token).success);share='PRIVATE';
  ok('locks released',!locked);
  ok('admin login forms use email and password',adminHtml.includes('id="cPassword"')&&adminHtml.includes('id="ePassword"'));
  return tests;
}
for(const t of runAuthTests(read('gscript/01_Cliente_Plataforma/Code.gs'),read('gscript/02_Administracao_JSON/Code.gs'),read('gscript/02_Administracao_JSON/Index.html')))console.log('PASS',t);
