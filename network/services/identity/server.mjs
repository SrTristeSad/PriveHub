import {randomUUID} from 'node:crypto';
import {server,json,body,fail,text,email,uuid,bearer,equalSecret,secretEnv,portEnv} from '../../shared/http.mjs';
import {poolFromEnv,rows,one,transaction} from '../../shared/db.mjs';
import {active,adult,admin} from '../../shared/policy.mjs';
import {hashPassword,verifyPassword,validatePassword,digest,newToken} from './password.mjs';
const db=poolFromEnv(),internalKey=secretEnv('INTERNAL_KEY'),edgeKey=secretEnv('GATEWAY_KEY');
const port=portEnv('PORT',8101);
const publicAccount=a=>({id:a.id,name:a.name,email:a.email,role:a.role,status:a.status,ageStatus:a.age_status,creatorStatus:a.creator_status});
const internalAccount=a=>({id:a.id,role:a.role,status:a.status,ageStatus:a.age_status,creatorStatus:a.creator_status});
const dummy=await hashPassword(newToken());
function ip(req){
  const v=req.headers['x-privehub-client-ip'];
  return equalSecret(req.headers['x-privehub-edge-key'],edgeKey)&&typeof v==='string'&&v.length<=64?v:(req.socket.remoteAddress??'unknown');
}
async function limit(key,maximum,seconds){
  const bucket=digest(key);
  const allowed=await transaction(db,async c=>{
    await rows(c,'INSERT IGNORE INTO rate_limits(bucket,attempts,expires_at) VALUES (?,0,UTC_TIMESTAMP()+INTERVAL ? SECOND)',[bucket,seconds]);
    const r=await one(c,'SELECT attempts,expires_at<=UTC_TIMESTAMP() AS expired FROM rate_limits WHERE bucket=? FOR UPDATE',[bucket]);
    if(Number(r.expired)){await rows(c,'UPDATE rate_limits SET attempts=1,expires_at=UTC_TIMESTAMP()+INTERVAL ? SECOND WHERE bucket=?',[seconds,bucket]);return true;}
    if(r.attempts>=maximum)return false;
    await rows(c,'UPDATE rate_limits SET attempts=attempts+1 WHERE bucket=?',[bucket]);return true;
  });
  if(!allowed)fail(429,'rate_limited','Muitas tentativas. Tente novamente mais tarde.');
}
async function session(req){
  const token=bearer(req);
  const a=await one(db,'SELECT a.* FROM sessions s JOIN accounts a ON a.id=s.account_id WHERE s.token_hash=? AND s.expires_at>UTC_TIMESTAMP()',[digest(token)]);
  if(!a||a.status!=='ACTIVE')fail(401,'unauthorized','Sessão inválida.');
  return a;
}
async function requireAdmin(req){const a=await session(req);if(!admin(publicAccount(a)))fail(403,'forbidden','Acesso administrativo necessário.');return a;}
function internal(req){if(!equalSecret(req.headers['x-privehub-internal-key'],internalKey))fail(403,'forbidden','Acesso interno necessário.');}
async function review(req,res,id){
  const actor=await requireAdmin(req),data=await body(req);
  if(actor.id===id)fail(403,'self_review','Não é permitido revisar a própria conta.');
  const map={age:{column:'age_status',values:['VERIFIED','REJECTED','PENDING']},creator:{column:'creator_status',values:['VERIFIED','REJECTED','PENDING','NONE']},account:{column:'status',values:['ACTIVE','SUSPENDED']}};
  const spec=Object.hasOwn(map,data.field)?map[data.field]:null;
  if(!spec||!spec.values.includes(data.value))fail(400,'invalid_review','Revisão inválida.');
  const reference=text(data.reference,120);
  const updated=await transaction(db,async c=>{
    // Lock actor and target in stable order, and revalidate admin privilege at mutation time.
    const locked=await rows(c,'SELECT * FROM accounts WHERE id IN (?,?) ORDER BY id FOR UPDATE',[actor.id,id]);
    const a=locked.find(x=>x.id===id),freshActor=locked.find(x=>x.id===actor.id);
    if(!freshActor||!admin(publicAccount(freshActor)))fail(403,'forbidden','Acesso revogado.');
    if(!a)fail(404,'not_found','Conta não encontrada.');
    if(a.role==='ADMIN')fail(403,'protected_account','Contas administrativas são gerenciadas fora da API.');
    if(data.field==='creator'&&data.value==='VERIFIED'&&(a.age_status!=='VERIFIED'||a.status!=='ACTIVE'))fail(409,'age_required','Verifique a maioridade primeiro.');
    await rows(c,'UPDATE accounts SET '+spec.column+'=? WHERE id=?',[data.value,id]);
    if(data.field==='age'&&data.value!=='VERIFIED'&&a.creator_status==='VERIFIED'){
      await rows(c,"UPDATE accounts SET creator_status='PENDING' WHERE id=?",[id]);
      await rows(c,'INSERT INTO review_audit(admin_id,account_id,field_name,old_value,new_value,reference_id) VALUES (?,?,?,?,?,?)',[actor.id,id,'creator','VERIFIED','PENDING',reference]);
    }
    if(data.field==='account'&&data.value==='SUSPENDED'||data.field==='age'&&data.value!=='VERIFIED'||data.field==='creator'&&data.value!=='VERIFIED')await rows(c,'DELETE FROM sessions WHERE account_id=?',[id]);
    await rows(c,'INSERT INTO review_audit(admin_id,account_id,field_name,old_value,new_value,reference_id) VALUES (?,?,?,?,?,?)',[actor.id,id,data.field,a[spec.column],data.value,reference]);
    return one(c,'SELECT * FROM accounts WHERE id=?',[id]);
  });
  json(res,200,{account:publicAccount(updated)});
}
server(async(req,res,url)=>{
  const method=req.method,path=url.pathname;
  if(method==='GET'&&path==='/health'){await one(db,'SELECT 1 AS ok');return json(res,200,{service:'identity',status:'ok'});}
  if(method==='POST'&&path==='/v1/identity/register'){
    await limit('register:'+ip(req),10,3600);
    const data=await body(req),address=email(data.email),name=text(data.name,120);
    if(data.adultDeclared!==true)fail(400,'adult_required','Confirmação de maioridade necessária.');
    const hash=await hashPassword(data.password),id=randomUUID();
    try{await rows(db,'INSERT INTO accounts(id,email,name,password_hash) VALUES (?,?,?,?)',[id,address,name,hash]);}
    catch(e){if(e.code==='ER_DUP_ENTRY')fail(409,'registration_unavailable','Não foi possível cadastrar esta conta.');throw e;}
    return json(res,201,{account:publicAccount(await one(db,'SELECT * FROM accounts WHERE id=?',[id]))});
  }
  if(method==='POST'&&path==='/v1/identity/login'){
    const data=await body(req),address=email(data.email);
    validatePassword(data.password);
    await limit('login-ip:'+ip(req),30,600);await limit('login-account:'+address,8,600);
    const a=await one(db,'SELECT * FROM accounts WHERE email=?',[address]);
    const good=await verifyPassword(data.password,a?.password_hash??dummy);
    if(!a||!good||a.status!=='ACTIVE')fail(401,'invalid_credentials','Credenciais inválidas.');
    // Recheck account and password hash after the expensive KDF before issuing a session.
    const result=await transaction(db,async c=>{
      const fresh=await one(c,'SELECT * FROM accounts WHERE id=? FOR UPDATE',[a.id]);
      if(!fresh||fresh.status!=='ACTIVE'||fresh.password_hash!==a.password_hash)fail(401,'invalid_credentials','Credenciais inválidas.');
      const token=newToken();
      await rows(c,'INSERT INTO sessions(token_hash,account_id,expires_at) VALUES (?,?,UTC_TIMESTAMP()+INTERVAL 12 HOUR)',[digest(token),fresh.id]);
      return {token,tokenType:'Bearer',expiresIn:43200,account:publicAccount(fresh)};
    });
    return json(res,200,result);
  }
  if(method==='GET'&&path==='/v1/identity/me')return json(res,200,{account:publicAccount(await session(req))});
  if(method==='POST'&&path==='/v1/identity/logout'){
    await rows(db,'DELETE FROM sessions WHERE token_hash=?',[digest(bearer(req))]);return json(res,200,{success:true});
  }
  if(method==='POST'&&path==='/v1/identity/creator/request'){
    const a=await session(req);if(!adult(publicAccount(a)))fail(403,'age_required','Maioridade verificada necessária.');
    await rows(db,"UPDATE accounts SET creator_status='PENDING' WHERE id=? AND status='ACTIVE' AND age_status='VERIFIED' AND creator_status IN ('NONE','REJECTED')",[a.id]);
    return json(res,200,{account:publicAccount(await one(db,'SELECT * FROM accounts WHERE id=?',[a.id]))});
  }
  if(method==='GET'&&path==='/v1/identity/admin/accounts'){
    await requireAdmin(req);
    const raw=url.searchParams.get('offset')??'0',q=text(url.searchParams.get('q')??'',120,false);
    if(!/^\d{1,6}$/.test(raw)||Number(raw)>100000)fail(400,'invalid_page','Paginação inválida.');
    const offset=Number(raw),status=url.searchParams.get('status');
    if(status&&!['ACTIVE','SUSPENDED'].includes(status))fail(400,'invalid_status','Situação inválida.');
    const args=['%'+q+'%','%'+q+'%'];
    if(status)args.push(status);
    const r=await rows(db,'SELECT * FROM accounts WHERE (email LIKE ? OR name LIKE ?)'+(status?' AND status=?':'')+' ORDER BY created_at DESC,id DESC LIMIT 31 OFFSET '+offset,args);
    return json(res,200,{accounts:r.slice(0,30).map(publicAccount),nextOffset:r.length>30?offset+30:null});
  }
  if(method==='GET'&&path==='/v1/identity/admin/reviews'){
    await requireAdmin(req);
    const r=await rows(db,"SELECT * FROM accounts WHERE role='USER' AND (age_status='PENDING' OR creator_status='PENDING') ORDER BY created_at,id LIMIT 100");
    return json(res,200,{accounts:r.map(publicAccount)});
  }
  if(method==='GET'&&/^\/v1\/identity\/admin\/accounts\/[^/]+$/.test(path)){
    await requireAdmin(req);
    const a=await one(db,'SELECT * FROM accounts WHERE id=?',[uuid(path.split('/').at(-1))]);
    if(!a)fail(404,'not_found','Conta não encontrada.');return json(res,200,{account:publicAccount(a)});
  }
  if(method==='POST'&&/^\/v1\/identity\/admin\/accounts\/[^/]+\/review$/.test(path))return review(req,res,uuid(path.split('/')[5]));
  if(method==='POST'&&path==='/internal/introspect'){
    internal(req);return json(res,200,{account:internalAccount(await session(req))});
  }
  if(method==='POST'&&path==='/internal/accounts'){
    internal(req);const data=await body(req);
    if(!Array.isArray(data.ids)||data.ids.length>100)fail(400,'invalid_ids','Lista inválida.');
    const ids=[...new Set(data.ids.map(uuid))];if(!ids.length)return json(res,200,{accounts:[]});
    const r=await rows(db,'SELECT * FROM accounts WHERE id IN ('+ids.map(()=>'?').join(',')+')',ids);
    return json(res,200,{accounts:r.map(internalAccount)});
  }
  fail(404,'not_found','Rota inexistente.');
},port);
// Bounded periodic cleanup; DB UTC clock is authoritative.
const cleanup=setInterval(async()=>{try{await rows(db,'DELETE FROM sessions WHERE expires_at<=UTC_TIMESTAMP() LIMIT 1000');await rows(db,'DELETE FROM rate_limits WHERE expires_at<=UTC_TIMESTAMP() LIMIT 1000');}catch(e){console.error('cleanup_failed',e.code??e.name);}},300000);cleanup.unref();
