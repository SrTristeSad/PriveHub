import {randomUUID} from 'node:crypto';
import {server,json,body,fail,text,uuid,portEnv,equalSecret} from '../../shared/http.mjs';
import {poolFromEnv,rows,one,transaction} from '../../shared/db.mjs';
import {adult,creator,admin,owns,discoverable} from '../../shared/policy.mjs';
import {identify,accounts} from './identity.mjs';
const db=poolFromEnv(),port=portEnv('PORT',8102);
const view=c=>({id:c.id,ownerId:c.owner_id,handle:c.handle,name:c.name,bio:c.bio,status:c.status,createdAt:c.created_at});
const planView=p=>({id:p.id,channelId:p.channel_id,name:p.name,description:p.description,priceCents:p.price_cents,currency:p.currency,level:p.level_rank,status:p.status});
function requireAdult(a){if(!adult(a))fail(403,'age_required','Maioridade verificada necessária.');}
function requireCreator(a){if(!creator(a))fail(403,'creator_required','Criador verificado necessário.');}
function requireAdmin(a){if(!admin(a))fail(403,'forbidden','Acesso administrativo necessário.');}
function channelFields(data){
  const handle=text(data.handle,40).toLowerCase();
  if(!/^[a-z0-9][a-z0-9_]{2,39}$/.test(handle))fail(400,'invalid_handle','Identificador com 3 a 40 letras, números ou sublinhados.');
  return [handle,text(data.name,100),text(data.bio??'',1000,false)];
}
function planFields(data){
  const cents=data.priceCents,level=data.level;
  if(!Number.isInteger(cents)||cents<0||cents>10000000||!Number.isInteger(level)||level<1||level>10)fail(400,'invalid_plan','Preço em centavos e nível de 1 a 10 necessários.');
  return [text(data.name,80),text(data.description??'',500,false),cents,level];
}
async function visible(a,c){
  if(!c||!discoverable(a,view(c)))return false;
  const owner=(await accounts([c.owner_id])).find(x=>x.id===c.owner_id);
  return creator(owner);
}
async function ownChannel(c,a,id){
  const ch=await one(c,'SELECT * FROM channels WHERE id=? FOR UPDATE',[id]);
  if(!ch||!owns(a,view(ch)))fail(404,'not_found','Canal não encontrado.');
  if(ch.status!=='ACTIVE')fail(403,'channel_suspended','Canal suspenso.');
  return ch;
}
function page(url){
  const raw=url.searchParams.get('offset')??'0';
  if(!/^\d{1,6}$/.test(raw)||Number(raw)>100000)fail(400,'invalid_page','Paginação inválida.');
  return Number(raw);
}
async function publicPlans(id){
  return (await rows(db,"SELECT * FROM plans WHERE channel_id=? AND status='ACTIVE' ORDER BY level_rank",[id])).map(planView);
}
server(async(req,res,url)=>{
  const method=req.method,path=url.pathname;
  if(method==='GET'&&path==='/health'){await one(db,'SELECT 1 AS ok');return json(res,200,{service:'channels',status:'ok'});}
  if(method==='POST'&&path==='/internal/notifications/followers'){
    const key=process.env.NOTIFICATION_CHANNEL_KEY;
    if(!key||!/^[a-f0-9]{64}$/i.test(key)||!equalSecret(req.headers['x-privehub-notification-channel-key'],key))fail(403,'forbidden','Acesso interno necessário.');
    const d=await body(req),cid=uuid(d.channelId),cursor=d.cursor===''?'':uuid(d.cursor);
    const c=await one(db,'SELECT * FROM channels WHERE id=?',[cid]);
    if(!c||c.status!=='ACTIVE'||!creator((await accounts([c.owner_id]))[0]))return json(res,200,{ids:[],cursor,done:true});
    const r=await rows(db,'SELECT account_id FROM follows WHERE channel_id=? AND account_id>? ORDER BY account_id LIMIT 51',[cid,cursor]);
    const batch=r.slice(0,50).map(x=>x.account_id).filter(id=>id!==c.owner_id);
    const verified=new Set((await accounts(batch)).filter(adult).map(a=>a.id));
    return json(res,200,{ids:batch.filter(id=>verified.has(id)),cursor:r.slice(0,50).at(-1)?.account_id??cursor,done:r.length<=50});
  }
  if(method==='POST'&&path==='/internal/subscriptions/channel'){
    const key=process.env.SUBSCRIPTION_CHANNEL_KEY;
    if(!key||!/^[a-f0-9]{64}$/i.test(key)||!equalSecret(req.headers['x-privehub-subscription-key'],key))fail(403,'forbidden','Acesso interno necessário.');
    const data=await body(req),id=uuid(data.channelId),pid=data.planId==null?null:uuid(data.planId);
    const c=await one(db,'SELECT * FROM channels WHERE id=?',[id]);
    if(!c)fail(404,'not_found','Canal indisponível.');
    const owner=(await accounts([c.owner_id]))[0];
    const plan=pid?await one(db,'SELECT * FROM plans WHERE id=? AND channel_id=?',[pid,id]):null;
    if(pid&&!plan)fail(404,'not_found','Plano indisponível.');
    return json(res,200,{channel:{id:c.id,ownerId:c.owner_id,status:c.status,creatorVerified:creator(owner)},plan:plan?planView(plan):null});
  }
  if(method==='POST'&&['/internal/content/channels','/internal/realtime/channels','/internal/messaging/channels'].includes(path)){
    const realtime=path==='/internal/realtime/channels';
    const messaging=path==='/internal/messaging/channels';
    const key=messaging?process.env.MESSAGING_CHANNEL_KEY:realtime?process.env.REALTIME_CHANNEL_KEY:process.env.CONTENT_KEY;
    if(!key||!/^[a-f0-9]{64}$/i.test(key)||!equalSecret(req.headers[messaging?'x-privehub-messaging-channel-key':realtime?'x-privehub-realtime-channel-key':'x-privehub-content-key'],key))fail(403,'forbidden','Acesso interno necessário.');
    const data=await body(req);
    if(!Array.isArray(data.ids)||data.ids.length>60)fail(400,'invalid_ids','Lista inválida.');
    const ids=[...new Set(data.ids.map(uuid))];if(!ids.length)return json(res,200,{channels:[]});
    const marks=ids.map(()=>'?').join(',');
    const list=await rows(db,'SELECT * FROM channels WHERE id IN ('+marks+')',ids);
    const owners=new Map((await accounts([...new Set(list.map(c=>c.owner_id))])).map(x=>[x.id,x]));
    const plans=await rows(db,"SELECT channel_id,level_rank FROM plans WHERE status='ACTIVE' AND channel_id IN ("+marks+")",ids);
    const levels=new Map();for(const p of plans){if(!levels.has(p.channel_id))levels.set(p.channel_id,[]);levels.get(p.channel_id).push(Number(p.level_rank));}
    return json(res,200,{channels:list.map(c=>({id:c.id,ownerId:c.owner_id,status:c.status,creatorVerified:creator(owners.get(c.owner_id)),activeLevels:levels.get(c.id)??[],...(messaging?{name:c.name}:{})}))});
  }
  if(!path.startsWith('/v1/channels'))fail(404,'not_found','Rota inexistente.');
  const a=await identify(req);
  if(method==='POST'&&path==='/v1/channels'){
    requireCreator(a);const data=await body(req),id=randomUUID(),fields=channelFields(data);
    try{await rows(db,'INSERT INTO channels(id,owner_id,handle,name,bio) VALUES (?,?,?,?,?)',[id,a.id,...fields]);}
    catch(e){if(e.code==='ER_DUP_ENTRY')fail(409,'handle_unavailable','Identificador indisponível.');throw e;}
    return json(res,201,{channel:view(await one(db,'SELECT * FROM channels WHERE id=?',[id]))});
  }
  if(method==='GET'&&path==='/v1/channels'){
    requireAdult(a);const offset=page(url),q=text(url.searchParams.get('q')??'',80,false);
    // Fixed page size; verify creators in one internal batch. No count of hidden channels is exposed.
    const r=await rows(db,"SELECT * FROM channels WHERE status='ACTIVE' AND (name LIKE ? OR handle LIKE ?) ORDER BY created_at DESC,id DESC LIMIT 31 OFFSET "+offset,['%'+q+'%','%'+q+'%']);
    const batch=r.slice(0,30),ids=[...new Set(batch.map(c=>c.owner_id))];
    const eligible=new Set((await accounts(ids)).filter(creator).map(x=>x.id));
    return json(res,200,{channels:batch.filter(c=>eligible.has(c.owner_id)).map(view),nextOffset:r.length>30?offset+30:null});
  }
  if(method==='GET'&&path==='/v1/channels/mine'){
    requireCreator(a);const offset=page(url);
    const r=await rows(db,'SELECT * FROM channels WHERE owner_id=? ORDER BY created_at DESC,id DESC LIMIT 31 OFFSET '+offset,[a.id]);
    return json(res,200,{channels:r.slice(0,30).map(view),nextOffset:r.length>30?offset+30:null});
  }
  if(method==='GET'&&path==='/v1/channels/following'){
    requireAdult(a);const offset=page(url);
    const r=await rows(db,"SELECT c.* FROM follows f JOIN channels c ON c.id=f.channel_id WHERE f.account_id=? AND c.status='ACTIVE' ORDER BY f.created_at DESC,c.id DESC LIMIT 31 OFFSET "+offset,[a.id]);
    const batch=r.slice(0,30),eligible=new Set((await accounts([...new Set(batch.map(c=>c.owner_id))])).filter(creator).map(x=>x.id));
    return json(res,200,{channels:batch.filter(c=>eligible.has(c.owner_id)).map(view),nextOffset:r.length>30?offset+30:null});
  }
  if(method==='GET'&&path==='/v1/channels/admin'){
    requireAdmin(a);const offset=page(url);
    const r=await rows(db,'SELECT * FROM channels ORDER BY created_at DESC,id DESC LIMIT 31 OFFSET '+offset);
    return json(res,200,{channels:r.slice(0,30).map(view),nextOffset:r.length>30?offset+30:null});
  }
  const m=/^\/v1\/channels\/([^/]+)(?:\/(plans|follow|moderation)(?:\/([^/]+))?)?$/.exec(path);
  if(!m)fail(404,'not_found','Rota inexistente.');
  const id=uuid(m[1]),action=m[2]??'',child=m[3];
  if(method==='GET'&&!action){
    const c=await one(db,'SELECT * FROM channels WHERE id=?',[id]);
    if(!c||!admin(a)&&!owns(a,view(c))&&!await visible(a,c))fail(404,'not_found','Canal não encontrado.');
    const plans=admin(a)||owns(a,view(c))?(await rows(db,'SELECT * FROM plans WHERE channel_id=? ORDER BY level_rank',[id])).map(planView):await publicPlans(id);
    const following=adult(a)&&Boolean(await one(db,'SELECT account_id FROM follows WHERE account_id=? AND channel_id=?',[a.id,id]));
    return json(res,200,{channel:view(c),plans,following});
  }
  if(method==='PATCH'&&!action){
    requireCreator(a);const fields=channelFields(await body(req));
    try{const c=await transaction(db,async tx=>{await ownChannel(tx,a,id);await rows(tx,'UPDATE channels SET handle=?,name=?,bio=? WHERE id=?',[...fields,id]);return one(tx,'SELECT * FROM channels WHERE id=?',[id]);});return json(res,200,{channel:view(c)});}
    catch(e){if(e.code==='ER_DUP_ENTRY')fail(409,'handle_unavailable','Identificador indisponível.');throw e;}
  }
  if(method==='POST'&&action==='plans'&&!child){
    requireCreator(a);const fields=planFields(await body(req)),pid=randomUUID();
    try{await transaction(db,async tx=>{await ownChannel(tx,a,id);await rows(tx,'INSERT INTO plans(id,channel_id,name,description,price_cents,level_rank) VALUES (?,?,?,?,?,?)',[pid,id,...fields]);});}
    catch(e){if(e.code==='ER_DUP_ENTRY')fail(409,'level_unavailable','Nível já existente neste canal.');throw e;}
    return json(res,201,{plan:planView(await one(db,'SELECT * FROM plans WHERE id=?',[pid]))});
  }
  if(method==='PATCH'&&action==='plans'&&child){
    requireCreator(a);const pid=uuid(child),data=await body(req);
    const status=data.status;if(!['ACTIVE','ARCHIVED'].includes(status))fail(400,'invalid_status','Situação inválida.');
    const name=text(data.name,80),description=text(data.description??'',500,false),price=data.priceCents;
    if(!Number.isInteger(price)||price<0||price>10000000)fail(400,'invalid_price','Preço inválido.');
    const updated=await transaction(db,async tx=>{
      await ownChannel(tx,a,id);
      const p=await one(tx,'SELECT * FROM plans WHERE id=? AND channel_id=? FOR UPDATE',[pid,id]);if(!p)fail(404,'not_found','Plano não encontrado.');
      // Rank is immutable to preserve future entitlement semantics.
      await rows(tx,'UPDATE plans SET name=?,description=?,price_cents=?,status=? WHERE id=? AND channel_id=?',[name,description,price,status,pid,id]);
      return one(tx,'SELECT * FROM plans WHERE id=? AND channel_id=?',[pid,id]);
    });return json(res,200,{plan:planView(updated)});
  }
  if(action==='follow'&&!child&&['POST','DELETE'].includes(method)){
    requireAdult(a);
    if(method==='DELETE'){await rows(db,'DELETE FROM follows WHERE account_id=? AND channel_id=?',[a.id,id]);return json(res,200,{following:false});}
    const c=await one(db,'SELECT * FROM channels WHERE id=?',[id]);
    if(!await visible(a,c))fail(404,'not_found','Canal não encontrado.');
    await transaction(db,async tx=>{
      const fresh=await one(tx,'SELECT * FROM channels WHERE id=? FOR UPDATE',[id]);if(!fresh||fresh.status!=='ACTIVE')fail(404,'not_found','Canal não encontrado.');
      await rows(tx,'INSERT IGNORE INTO follows(account_id,channel_id) VALUES (?,?)',[a.id,id]);
    });return json(res,200,{following:true});
  }
  if(method==='POST'&&action==='moderation'&&!child){
    requireAdmin(a);const data=await body(req),reason=text(data.reason,120),status=data.status;
    if(!['ACTIVE','SUSPENDED'].includes(status))fail(400,'invalid_status','Situação inválida.');
    const updated=await transaction(db,async tx=>{
      const c=await one(tx,'SELECT * FROM channels WHERE id=? FOR UPDATE',[id]);if(!c)fail(404,'not_found','Canal não encontrado.');
      if(status==='ACTIVE'&&!creator((await accounts([c.owner_id]))[0]))fail(409,'creator_required','Criador não está verificado.');
      await rows(tx,'UPDATE channels SET status=? WHERE id=?',[status,id]);
      await rows(tx,'INSERT INTO channel_audit(actor_id,channel_id,old_status,new_status,reason) VALUES (?,?,?,?,?)',[a.id,id,c.status,status,reason]);
      return one(tx,'SELECT * FROM channels WHERE id=?',[id]);
    });return json(res,200,{channel:view(updated)});
  }
  fail(404,'not_found','Rota inexistente.');
},port);
