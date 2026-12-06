// Configuration planning is pure: inspect every file before writing anything.
export const SERVICES=['identity','channels','subscriptions','notifications','content','media','wallet','realtime','messaging','gateway'];
export const PORTS={gateway:8100,identity:8101,channels:8102,content:8103,media:8104,subscriptions:8105,wallet:8106,realtime:8107,notifications:8108,messaging:8109};
export const DB_SERVICES=SERVICES.filter(s=>s!=='gateway');
export const GROUPS={
 INTERNAL_KEY:DB_SERVICES.filter(s=>s!=='media').map(s=>[s,'INTERNAL_KEY']),
 GATEWAY_KEY:[['identity','GATEWAY_KEY'],['gateway','GATEWAY_KEY']],
 CONTENT_KEY:[['channels','CONTENT_KEY'],['content','CONTENT_KEY']],
 SUBSCRIPTION_CHANNEL_KEY:[['channels','SUBSCRIPTION_CHANNEL_KEY'],['subscriptions','SUBSCRIPTION_CHANNEL_KEY']],
 SUBSCRIPTION_CONTENT_KEY:[['subscriptions','SUBSCRIPTION_CONTENT_KEY'],['content','SUBSCRIPTION_CONTENT_KEY']],
 MEDIA_KEY:[['content','MEDIA_KEY'],['media','MEDIA_KEY']],
 REALTIME_CHANNEL_KEY:[['channels','REALTIME_CHANNEL_KEY'],['realtime','REALTIME_CHANNEL_KEY']],
 REALTIME_SUBSCRIPTION_KEY:[['subscriptions','REALTIME_SUBSCRIPTION_KEY'],['realtime','REALTIME_SUBSCRIPTION_KEY']],
 NOTIFICATION_CHANNEL_KEY:[['channels','NOTIFICATION_CHANNEL_KEY'],['notifications','NOTIFICATION_CHANNEL_KEY']],
 NOTIFICATION_CONTENT_KEY:[['notifications','NOTIFICATION_CONTENT_KEY'],['content','NOTIFICATION_KEY']],
 NOTIFICATION_REALTIME_KEY:[['notifications','NOTIFICATION_REALTIME_KEY'],['realtime','NOTIFICATION_KEY']],
 NOTIFICATION_SUBSCRIPTION_KEY:[['notifications','NOTIFICATION_SUBSCRIPTION_KEY'],['subscriptions','NOTIFICATION_KEY']],
 MESSAGING_CHANNEL_KEY:[['channels','MESSAGING_CHANNEL_KEY'],['messaging','MESSAGING_CHANNEL_KEY']],
 NOTIFICATION_MESSAGING_KEY:[['notifications','NOTIFICATION_MESSAGING_KEY'],['messaging','NOTIFICATION_KEY']],
 WALLET_SUBSCRIPTION_KEY:[['wallet','WALLET_SUBSCRIPTION_KEY']],
 WALLET_REALTIME_KEY:[['wallet','WALLET_REALTIME_KEY'],['realtime','WALLET_REALTIME_KEY']]
};
const secret=v=>typeof v==='string'&&/^[a-f0-9]{64}$/i.test(v);
const placeholder=v=>!v||v==='CHANGE_ME'||/^(GENERATE_|USE_SAME_|USE_MATCHING_|USE_)/.test(v);
export function plan(templates,existing,random){
 const config={},created=[],errors=[];
 for(const name of SERVICES){
  const template=templates[name];
  if(!template)throw Error('Modelo ausente: '+name);
  if(existing[name]){
   config[name]={...existing[name]};
   for(const k of Object.keys(template))if(!Object.hasOwn(config[name],k))errors.push(name+': campo ausente '+k);
  }else{config[name]={...template};created.push(name);}
 }
 const used=new Set();
 for(const [group,members] of Object.entries(GROUPS)){
  const values=new Set();
  for(const [s,k] of members){
   if(!Object.hasOwn(templates[s],k))errors.push('Modelo incompatível: '+s+'/'+k);
   if(existing[s]){
    const v=config[s][k];if(!secret(v))errors.push(s+': chave inválida '+k);else values.add(v);
   }
  }
  if(values.size>1)errors.push('Chaves divergentes: '+group);
  const v=values.values().next().value??random();
  if(!secret(v)||used.has(v))errors.push('Chave repetida ou inválida: '+group);
  used.add(v);
  for(const [s,k] of members)if(!existing[s])config[s][k]=v;
 }
 for(const s of created){
  if(s!=='gateway')config[s].DB_PASSWORD=random();
  if(s==='realtime'){
   config[s].LIVEKIT_API_KEY='ph_'+random().slice(0,24);
   config[s].LIVEKIT_API_SECRET=random();
   // The manager generates the local YAML with auto_create=false.
   config[s].LIVEKIT_AUTOCREATE_DISABLED='true';
  }
 }
 const ports=new Set(),dbNames=new Set(),dbUsers=new Set();
 for(const s of SERVICES){
  const c=config[s],port=Number(c.PORT);
  if(!Number.isInteger(port)||port<1||port>65535||ports.has(port))errors.push(s+': porta inválida ou repetida');
  ports.add(port);
  for(const [k,v] of Object.entries(c))if(Object.hasOwn(templates[s],k)&&placeholder(v))errors.push(s+': valor não configurado '+k);
  if(s!=='gateway'){
   const p=Number(c.DB_PORT);
   if(!Number.isInteger(p)||p<1||p>65535||!c.DB_HOST||!c.DB_NAME||!c.DB_USER||c.DB_USER.toLowerCase()==='root'||!c.DB_PASSWORD)errors.push(s+': configuração SQL inválida');
   const db=c.DB_HOST+':'+p+'/'+c.DB_NAME,user=c.DB_HOST+':'+p+'/'+c.DB_USER;
   if(dbNames.has(db)||dbUsers.has(user))errors.push(s+': banco ou usuário SQL compartilhado');
   dbNames.add(db);dbUsers.add(user);
  }
 }
 // This manager is for a single local machine. Distributed installs remain manual.
 const target={IDENTITY_URL:'identity',CHANNELS_URL:'channels',CONTENT_URL:'content',MEDIA_URL:'media',SUBSCRIPTIONS_URL:'subscriptions',WALLET_URL:'wallet',REALTIME_URL:'realtime',NOTIFICATIONS_URL:'notifications',MESSAGING_URL:'messaging'};
 for(const s of SERVICES)for(const [key,t] of Object.entries(target))if(Object.hasOwn(templates[s],key)){
  const expected='http://127.0.0.1:'+config[t].PORT;
  if(created.includes(s))config[s][key]=expected;
  else if(config[s][key]!==expected)errors.push(s+': '+key+' deve apontar para '+expected+' no gerenciador local');
 }
 if(config.wallet.WALLET_MODE!=='TEST'||config.realtime.REALTIME_MODE!=='TEST')errors.push('Wallet e Realtime devem permanecer em TEST.');
 if(config.realtime.LIVEKIT_AUTOCREATE_DISABLED!=='true')errors.push('Realtime: confirme room.auto_create=false no LiveKit e ajuste LIVEKIT_AUTOCREATE_DISABLED=true.');
 if(!/^[a-zA-Z0-9_-]{3,80}$/.test(config.realtime.LIVEKIT_API_KEY??'')||typeof config.realtime.LIVEKIT_API_SECRET!=='string'||config.realtime.LIVEKIT_API_SECRET.length<32)errors.push('Realtime: credenciais LiveKit inválidas.');
 if(errors.length)throw Error([...new Set(errors)].join('\n'));
 return {config,created};
}
export function envText(config){return Object.entries(config).map(([k,v])=>{
 if(!/^[A-Z][A-Z0-9_]*$/.test(k)||typeof v!=='string'||/[\r\n"'#]/.test(v))throw Error('Valor não serializável: '+k);
 return k+'='+v;
}).join('\n')+'\n';}
export function bootstrapSql(config){
 // Restrict automatic SQL generation to standard local accounts and hex secrets.
 // Custom DB settings are never rewritten or interpolated in SQL.
 if(DB_SERVICES.some(s=>{const c=config[s];return c.DB_HOST!=='127.0.0.1'||c.DB_PORT!=='3306'||c.DB_NAME!=='privehub_'+s||c.DB_USER!=='privehub_'+s||!secret(c.DB_PASSWORD);}))return null;
 return '-- LOCAL TEST ONLY. Contains private credentials. Never commit or share.\n'+DB_SERVICES.map(s=>{
  const c=config[s];return "CREATE DATABASE IF NOT EXISTS "+c.DB_NAME+" CHARACTER SET utf8mb4;\nCREATE USER IF NOT EXISTS '"+c.DB_USER+"'@'localhost' IDENTIFIED BY '"+c.DB_PASSWORD+"';\nGRANT ALL PRIVILEGES ON "+c.DB_NAME+".* TO '"+c.DB_USER+"'@'localhost';";
 }).join('\n\n')+'\n';
}
export function livekitYaml(c){
 if(c.LIVEKIT_URL!=='http://127.0.0.1:7880'||c.LIVEKIT_PUBLIC_URL!=='ws://127.0.0.1:7880'||!/^ph_[a-f0-9]{24}$/.test(c.LIVEKIT_API_KEY)||!secret(c.LIVEKIT_API_SECRET))return null;
 return 'port: 7880\nbind_addresses:\n  - 127.0.0.1\nrtc:\n  tcp_port: 7881\n  port_range_start: 50000\n  port_range_end: 50020\n  use_external_ip: false\n  enable_loopback_candidate: true\nroom:\n  auto_create: false\n  empty_timeout: 120\n  departure_timeout: 30\n  enable_remote_unmute: false\nkeys:\n  '+c.LIVEKIT_API_KEY+': "'+c.LIVEKIT_API_SECRET+'"\n';
}
export function childEnvironment(env,configs){
 const clean={...env};
 for(const c of Object.values(configs))for(const k of Object.keys(c))delete clean[k];
 delete clean.NODE_OPTIONS;delete clean.NODE_PATH;
 return clean;
}
