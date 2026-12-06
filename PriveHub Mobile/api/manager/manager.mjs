import {fileURLToPath} from 'node:url';
import {resolve,join} from 'node:path';
import {readFile,mkdir,lstat,writeFile,open,unlink,rename} from 'node:fs/promises';
import {openSync,writeSync,closeSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {spawn} from 'node:child_process';
import {createConnection} from 'node:net';
import {createInterface} from 'node:readline';
import {parseEnv} from 'node:util';
import {SERVICES,DB_SERVICES,plan,envText,bootstrapSql,livekitYaml,childEnvironment} from './config.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)),manager=join(root,'manager'),runtime=join(manager,'.runtime');
const serviceDir=s=>join(root,'services',s);
const random=()=>randomBytes(32).toString('hex');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const logPath=s=>join(runtime,s+'.log');
const localYaml=join(runtime,'livekit.local.yaml'),sqlPath=join(runtime,'bootstrap.sql');
const lockPath=join(runtime,'manager.lock');
const maxLog=4*1024*1024;
let lock=null;
async function optional(path){
 try{const st=await lstat(path);if(!st.isFile()||st.isSymbolicLink())throw Error('Arquivo inválido: '+path);return await readFile(path,'utf8');}
 catch(e){if(e.code==='ENOENT')return null;throw e;}
}
async function privateRuntime(){
 await mkdir(runtime,{recursive:true,mode:0o700});
 const st=await lstat(runtime);
 if(!st.isDirectory()||st.isSymbolicLink()||process.platform!=='win32'&&(st.mode&0o077)!==0)throw Error('Proteja '+runtime+' (pasta real, 0700 no Linux).');
}
async function acquire(){
 await privateRuntime();
 try{lock=await open(lockPath,'wx',0o600);await lock.writeFile('pid='+process.pid+'\n');}
 catch(e){if(e.code==='EEXIST')throw Error('Outro gerenciador está ativo ou deixou um lock. Verifique os processos antes de remover manualmente '+lockPath);throw e;}
}
async function release(){
 if(!lock)return;
 await lock.close();lock=null;await unlink(lockPath);
}
async function load(requireAll=true){
 const templates={},existing={};
 for(const name of SERVICES){
  templates[name]=parseEnv(await readFile(join(serviceDir(name),'.env.example'),'utf8'));
  const data=await optional(join(serviceDir(name),'.env'));
  if(data!==null)existing[name]=parseEnv(data);
 }
 if(requireAll&&SERVICES.some(s=>!existing[s]))throw Error('Configuração incompleta. Execute npm run manager -- init.');
 return plan(templates,existing,random);
}
async function init(){
 const {config,created}=await load(false);
 const sql=bootstrapSql(config),yaml=livekitYaml(config.realtime);
 // Preflight existing private output before creating .env files.
 const oldSql=await optional(sqlPath),oldYaml=await optional(localYaml);
 if(sql&&oldSql!==null&&sql!==oldSql)throw Error('bootstrap.sql existente diverge das configurações. Não será sobrescrito; revise ou arquive-o privadamente.');
 if(yaml&&oldYaml!==null&&yaml!==oldYaml)throw Error('livekit.local.yaml existente diverge das configurações. Revise manualmente; nenhum arquivo foi sobrescrito.');
 if(created.includes('realtime')&&!yaml)throw Error('Não foi possível gerar configuração local do LiveKit.');
 const contents=created.map(s=>[s,envText(config[s])]);
 for(const [s,data] of contents)await writeFile(join(serviceDir(s),'.env'),data,{flag:'wx',mode:0o600});
 if(sql&&oldSql===null)await writeFile(sqlPath,sql,{flag:'wx',mode:0o600});
 if(yaml&&oldYaml===null)await writeFile(localYaml,yaml,{flag:'wx',mode:0o600});
 console.log('Configurações criadas: '+(created.join(', ')||'nenhuma; arquivos existentes preservados.'));
 if(sql)console.log('SQL privado: '+sqlPath+'\nImporte com uma conta administrativa MySQL; o gerenciador não executa o SQL automaticamente.');
 else console.log('Configuração SQL personalizada: crie/verifique bancos e usuários manualmente.');
 if(yaml)console.log('LiveKit local: '+localYaml);
 else console.log('LiveKit personalizado: configure/inicie externamente.');
 console.log('Próximos comandos: install, migrate, doctor, run --with-livekit.');
}
function runTask(command,args,cwd,env,timeout=0){
 return new Promise(resolve=>{
  let child,timer,finished=false;
  function done(code){if(finished)return;finished=true;clearTimeout(timer);resolve(code??1);}
  try{child=spawn(command,args,{cwd,env,stdio:'inherit',shell:false,windowsHide:true});}
  catch(e){console.error('Falha ao iniciar:',e.code??e.name);done(1);return;}
  child.once('error',e=>{console.error('Falha ao iniciar:',e.code??e.name);done(1);});
  child.once('close',done);
  if(timeout)timer=setTimeout(()=>{console.error('Tempo limite excedido.');child.kill('SIGKILL');},timeout);
 });
}
function npmCommand(){
 // npm run manager supplies npm_execpath; invoke JS directly on Windows and Unix.
 const path=process.env.npm_execpath;
 if(path&&/\.(?:js|cjs|mjs)$/i.test(path))return [process.execPath,[path,'install']];
 if(process.platform==='win32')throw Error('No Windows, execute npm run manager -- install.');
 return ['npm',['install']];
}
async function install(){
 const [cmd,args]=npmCommand();
 for(const dir of [root,serviceDir('realtime')]){
  console.log('Instalando dependências em '+dir);
  if(await runTask(cmd,args,dir,process.env)!==0)throw Error('npm install falhou. Corrija antes de continuar.');
 }
}
function nodeTask(name,script,env,timeout=0){return runTask(process.execPath,['--env-file=.env',script],serviceDir(name),env,timeout);}
async function migrate(){
 const {config}=await load(),env=childEnvironment(process.env,config);
 for(const s of DB_SERVICES){
  console.log('Migrando '+s+'...');
  if(await nodeTask(s,'migrate.mjs',env)!==0)throw Error('Migração interrompida em '+s+'. Nenhum banco será apagado.');
 }
 console.log('Migrações concluídas.');
}
async function tcp(host,port){
 return new Promise(resolve=>{
  const socket=createConnection({host,port});let done=false;
  const finish=ok=>{if(done)return;done=true;socket.destroy();resolve(ok);};
  socket.setTimeout(700);socket.once('connect',()=>finish(true));socket.once('error',()=>finish(false));socket.once('timeout',()=>finish(false));
 });
}
async function health(name,config){
 const port=config[name].PORT;
 try{
  const res=await fetch('http://127.0.0.1:'+port+'/health',{redirect:'error',signal:AbortSignal.timeout(1600)});
  const data=await res.json();
  return res.ok&&data.service===name&&data.status==='ok'?'OK':'FALHA';
 }catch{return 'OFFLINE/SEM RESPOSTA';}
}
async function status(config,children=null){
 const lines=await Promise.all(SERVICES.map(async name=>({servico:name,porta:config[name].PORT,processo:children?(children.has(name)?'PID '+(children.get(name).child.pid??'?'):'parado'):'não gerenciado',health:await health(name,config)})));
 console.table(lines);
}
async function doctor(){
 const {config}=await load(),env=childEnvironment(process.env,config);let failures=0;
 console.log('Node '+process.version+' | Configuração e chaves: OK');
 for(const s of DB_SERVICES){
  console.log('Banco '+s+':');
  if(await nodeTask(s,join(manager,'doctor-db.mjs'),env,15000)!==0)failures++;
 }
 console.log('LiveKit (consulta autenticada):');
 if(await nodeTask('realtime',join(manager,'doctor-livekit.mjs'),env,15000)!==0)failures++;
 await status(config);
 console.log('Health HTTP avalia o endpoint de cada API; não é um teste completo de integração.');
 if(failures)throw Error(failures+' verificações de dependência falharam.');
}
async function showLogs(name,count=40){
 if(!SERVICES.includes(name)&&name!=='livekit')throw Error('Serviço desconhecido.');
 const value=await optional(logPath(name));
 console.log(value===null?'Nenhum log disponível.':value.split(/\r?\n/).slice(-count-1).join('\n'));
}
async function supervise(withLivekit){
 const {config}=await load(),env=childEnvironment(process.env,config);
 const children=new Map(),desired=new Set(),restartTimers=new Map(),retries=new Map();
 let closing=false,rl=null,resolveExit;
 const exit=new Promise(resolve=>{resolveExit=resolve;});
 const all=withLivekit?['livekit',...SERVICES]:SERVICES;
 // Never attach to or terminate a process found on an occupied port.
 for(const name of SERVICES)if(await tcp('127.0.0.1',Number(config[name].PORT)))throw Error('Porta ocupada: '+name+' '+config[name].PORT);
 if(withLivekit){
  if(await optional(localYaml)!==livekitYaml(config.realtime)||!livekitYaml(config.realtime))throw Error('LiveKit local não corresponde ao .env. Use configuração externa ou revise o YAML.');
  for(const port of [7880,7881])if(await tcp('127.0.0.1',port))throw Error('Porta LiveKit ocupada: '+port);
 }
 // Children are tracked by their own process handles, not reused PID files.
 async function launch(name){
  if(closing||children.has(name)||!desired.has(name))return;
  if(name!=='livekit'&&await tcp('127.0.0.1',Number(config[name].PORT))){console.error(name+': porta ocupada; não iniciada.');desired.delete(name);return;}
  if(name==='livekit'&&(await tcp('127.0.0.1',7880)||await tcp('127.0.0.1',7881))){console.error('livekit: porta ocupada.');desired.delete(name);return;}
  if(closing||!desired.has(name)||children.has(name))return;
  await rename(logPath(name),join(runtime,name+'.previous.log')).catch(e=>{if(e.code!=='ENOENT')throw e;});
  if(closing||!desired.has(name)||children.has(name))return;
  const fd=openSync(logPath(name),'wx',0o600);let size=0;
  function log(data){
   if(size>=maxLog)return;
   const bytes=Buffer.isBuffer(data)?data:Buffer.from(data);
   try{size+=writeSync(fd,bytes.subarray(0,maxLog-size));}catch{}
  }
  const isLive=name==='livekit';
  const processEnv={...env};
  if(isLive)for(const k of Object.keys(processEnv))if(k.startsWith('LIVEKIT_'))delete processEnv[k];
  let child;
  try{child=spawn(isLive?(process.env.LIVEKIT_BIN||'livekit-server'):process.execPath,isLive?['--config',localYaml]:['--env-file=.env','server.mjs'],{cwd:isLive?runtime:serviceDir(name),env:processEnv,stdio:['ignore','pipe','pipe'],shell:false,windowsHide:true});}
  catch(e){closeSync(fd);throw e;}
  let done;const stopped=new Promise(resolve=>{done=resolve;});
  children.set(name,{child,stopped});
  child.stdout.on('data',log);child.stderr.on('data',log);
  child.once('error',e=>{log('spawn error: '+(e.code??e.name)+'\n');});
  child.once('close',(code,signal)=>{
   closeSync(fd);children.delete(name);done();
   console.log(name+' encerrou ('+(code??signal??'erro')+').');
   if(closing||!desired.has(name))return;
   const n=(retries.get(name)??0)+1;retries.set(name,n);
   if(n>3){desired.delete(name);console.error(name+': limite de reinícios atingido. Consulte logs.');return;}
   const timer=setTimeout(()=>{
    restartTimers.delete(name);
    launch(name).catch(e=>{desired.delete(name);console.error(name+': '+e.message);});
   },1000*2**(n-1));restartTimers.set(name,timer);
  });
  console.log(name+' iniciado (PID '+(child.pid??'pendente')+'). Log: '+logPath(name));
 }
 async function stop(name){
  desired.delete(name);
  clearTimeout(restartTimers.get(name));restartTimers.delete(name);
  const item=children.get(name);if(!item)return;
  item.child.kill('SIGTERM');
  await Promise.race([item.stopped,sleep(5000)]);
  if(children.get(name)===item){item.child.kill('SIGKILL');await Promise.race([item.stopped,sleep(3000)]);}
  if(children.get(name)===item)throw Error('Não foi possível encerrar '+name+'. Não remova o lock enquanto houver processos.');
 }
 async function start(name){if(!all.includes(name))throw Error('Serviço não gerenciado.');desired.add(name);retries.set(name,0);await launch(name);}
 async function shutdown(){
  if(closing)return;closing=true;rl?.close();
  for(const timer of restartTimers.values())clearTimeout(timer);
  const results=await Promise.allSettled([...all].reverse().map(stop));
  if(results.some(r=>r.status==='rejected')){
   console.error('Um ou mais processos não encerraram. Lock preservado. Verifique os processos manualmente.');
   // Preserve lock on incomplete shutdown; exit only after explicit operator intervention.
   process.exitCode=1;return;
  }
  resolveExit();
 }
 const onSignal=()=>{void shutdown();};
 process.once('SIGINT',onSignal);process.once('SIGTERM',onSignal);
 try{
  for(const name of all){if(closing)break;await start(name);}
  if(process.stdin.isTTY&&!closing){
   rl=createInterface({input:process.stdin,output:process.stdout,prompt:'privehub> '});
   console.log('Comandos: status | logs <serviço> | start <serviço> | stop <serviço> | restart <serviço> | exit');
   let chain=Promise.resolve();
   rl.on('line',line=>{chain=chain.then(async()=>{
    if(closing)return;
    const [cmd,name,...rest]=line.trim().split(/\s+/);
    try{
     if(rest.length)throw Error('Comando inválido.');
     if(cmd==='status'&&!name)await status(config,children);
     else if(cmd==='logs'&&name)await showLogs(name);
     else if(['start','stop','restart'].includes(cmd)&&all.includes(name)){
      if(cmd!=='start')await stop(name);if(cmd!=='stop')await start(name);
     }else if(cmd==='exit'&&!name)await shutdown();
     else if(cmd)console.log('Comando desconhecido.');
    }catch(e){console.error(e.message);}
    if(!closing)rl.prompt();
   }).catch(e=>console.error(e.message));});
   rl.on('close',()=>{void shutdown();});rl.prompt();
  }else console.log('Modo foreground; use Ctrl+C ou SIGTERM para encerrar.');
  if(!closing)await status(config,children);
  await exit;
 }catch(e){await shutdown();await exit;throw e;}
 finally{process.off('SIGINT',onSignal);process.off('SIGTERM',onSignal);}
}
function usage(){console.log('PriveHub Manager\nnpm run manager -- init | install | migrate | doctor | status | run [--with-livekit] | logs <serviço>');}
if(Number(process.versions.node.split('.')[0])<22)throw Error('Node.js 22+ obrigatório.');
const [command,...args]=process.argv.slice(2);
try{
 if(!command||command==='help'){usage();}
 else if(command==='doctor'&&!args.length){await doctor();}
 else if(command==='status'&&!args.length){await status((await load()).config);}
 else if(command==='logs'&&args.length===1){await showLogs(args[0]);}
 else if(['init','install','migrate','run'].includes(command)&&(args.length===0||command==='run'&&args.length===1&&args[0]==='--with-livekit')){
  await acquire();
  try{
   if(command==='init')await init();
   else if(command==='install')await install();
   else if(command==='migrate')await migrate();
   else await supervise(args.includes('--with-livekit'));
  }finally{await release();}
 }else{usage();process.exitCode=1;}
}catch(e){console.error(e.message);process.exitCode=1;}
