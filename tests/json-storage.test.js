// Execute: node tests/json-storage.test.js
const fs = require('node:fs');
const path = require('node:path');
const read = p => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
function runTests(c,a,h) {
  new Function(c);new Function(a);new Function(h.match(/<script>([\s\S]*?)<\/script>/)[1]);
  let body="", writes=0, createdFiles=0, locked=false, share="PRIVATE", props={}, cache=new Map(), counter=0, active="owner@example.test";
  const user={getEmail:()=>"owner@example.test"};
  const file={getId:()=>"file-id",getOwner:()=>user,isTrashed:()=>false,getSharingAccess:()=>share,getEditors:()=>[],getViewers:()=>[],getBlob:()=>({getDataAsString:()=>body}),setContent:s=>{if(!locked)throw Error("unlocked write");body=s;writes++;},getName:()=>"privehub-clientes.json"};
  const DriveApp={Access:{PRIVATE:"PRIVATE"},getFileById:id=>{if(id!=="file-id")throw Error("bad id");return file;},createFile:(n,s)=>{createdFiles++;body=s;return file;}};
  const PropertiesService={getScriptProperties:()=>({getProperty:k=>props[k],setProperty:(k,v)=>props[k]=v})};
  const Session={getEffectiveUser:()=>user,getActiveUser:()=>({getEmail:()=>active}),getScriptTimeZone:()=>"UTC"};
  const Utilities={getUuid:()=>String(++counter).padStart(32,"0"),formatDate:(d,t,f)=>{const s=d.toISOString().slice(0,10);return f==="yyyy-MM-dd"?s:f==="dd"?s.slice(8):f==="MM"?s.slice(5,7):s.slice(0,4)}};
  const LockService={getScriptLock:()=>({waitLock:()=>{if(locked)throw Error("already locked");locked=true;},releaseLock:()=>{locked=false;}})};
  const CacheService={getScriptCache:()=>({get:k=>cache.get(k),put:(k,v)=>cache.set(k,v),remove:k=>cache.delete(k)})};
  const Logger={log:()=>{}}, console={error:()=>{}};
  const args=["DriveApp","PropertiesService","Session","Utilities","LockService","CacheService","Logger","console"],vals=[DriveApp,PropertiesService,Session,Utilities,LockService,CacheService,Logger,console];
  const admin=new Function(...args,a+"\nreturn {adminLogin,adminGetData,adminCreateClient,adminSetAccess,adminRenewClient,adminUpdateClient,adminDeleteClient,configurarGerenciador};")(...vals);
  const client=new Function(...args,c+"\nreturn {loginWithCode,validateExistingSession};")(...vals);
  const tests=[];function ok(label,cond){if(!cond)throw Error(label);tests.push(label);}
  const config=admin.configurarGerenciador();const same=admin.configurarGerenciador();
  ok("installation is idempotent",createdFiles===1&&config.databaseId===same.databaseId&&config.senhaAdmin===same.senhaAdmin);
  const token=admin.adminLogin(config.senhaAdmin).token;ok("owner login",!!token);
  active="other@example.test";ok("non-owner denied",!admin.adminGetData(token).success&&!admin.adminLogin(config.senhaAdmin).success);active="owner@example.test";
  ok("invalid token rejected",!admin.adminCreateClient("bad",{}).success);
  const created=admin.adminCreateClient(token,{nome:"Teste",plano:"VIP",dias:30,codigoPersonalizado:"TESTE-1"});
  ok("create persisted",created.success&&JSON.parse(body).clients.length===1&&writes===1);
  const id=created.cliente.id;const login=client.loginWithCode("TESTE-1",true);ok("client sees JSON",login.success);
  ok("age confirmation required",!client.loginWithCode("TESTE-1","true").success);
  ok("duplicate rejected",!admin.adminCreateClient(token,{nome:"Outro",codigoPersonalizado:"TESTE-1"}).success&&writes===1);
  ok("block revokes session",admin.adminSetAccess(token,id,"TESTE-1",false).success&&!client.validateExistingSession(login.session.token).success);
  ok("renew",admin.adminRenewClient(token,id,"TESTE-1",30).success&&client.loginWithCode("TESTE-1",true).success);
  ok("invalid date rejected",!admin.adminUpdateClient(token,id,"TESTE-1",{codigo:"TESTE-1",nome:"Teste",plano:"VIP",dataValidade:"2027-02-30",status:"ATIVO"}).success);
  ok("edit and plan change",admin.adminUpdateClient(token,id,"TESTE-1",{codigo:"TESTE-2",nome:"Novo",plano:"BASICO",dataValidade:"2099-01-01",status:"ATIVO"}).success&&client.loginWithCode("TESTE-2",true).session.plan==="BASICO");
  ok("stale code rejected",!admin.adminDeleteClient(token,id,"TESTE-1").success);
  const old=client.loginWithCode("TESTE-2",true).session.token;
  ok("delete",admin.adminDeleteClient(token,id,"TESTE-2").success&&!client.loginWithCode("TESTE-2",true).success);
  const recreated=admin.adminCreateClient(token,{nome:"Novo cadastro",codigoPersonalizado:"TESTE-2",dias:30});
  ok("recreated code cannot revive old session",recreated.success&&recreated.cliente.id!==id&&!client.validateExistingSession(old).success);
  share="ANYONE";ok("public database rejected",!admin.adminGetData(token).success&&!client.loginWithCode("TESTE-2",true).success);share="PRIVATE";
  const prev=body;body="bad";ok("corrupt data rejected",!admin.adminCreateClient(token,{nome:"X"}).success&&!client.loginWithCode("X",true).success&&body==="bad");body=prev;
  ok("locks released",!locked);
  return tests;
}
const tests = runTests(read('01_Cliente_Plataforma/Code.gs'),read('02_Administracao_JSON/Code.gs'),read('02_Administracao_JSON/Index.html'));
for (const test of tests) console.log('PASS',test);
console.log(tests.length + ' checks passed (mocked Apps Script).');
