import {randomUUID} from 'node:crypto';
import {server,json,body,fail,text,uuid,portEnv} from '../../shared/http.mjs';
import {poolFromEnv,rows,one,transaction} from '../../shared/db.mjs';
import {adult,admin,creator} from '../../shared/policy.mjs';
import {identify} from './identity.mjs';
import {channel,channels} from './channels.mjs';
import {validLevel,liveChannel,manage,viewPost,inspectPost,canEdit,canSubmit,canModerate} from './policy.mjs';

const db=poolFromEnv(),port=portEnv('PORT',8103);
const categories=['CONSENT','AGE','ABUSE','PRIVACY','OTHER'];
const statuses=['DRAFT','PENDING','PUBLISHED','REJECTED','ARCHIVED','REMOVED'];
const publicPost=p=>({id:p.id,channelId:p.channel_id,albumId:p.album_id,title:p.title,body:p.body_text,visibility:p.visibility,publishedAt:p.published_at});
const privatePost=p=>({...publicPost(p),minimumLevel:p.minimum_level,status:p.status,rightsConfirmed:Boolean(p.rights_confirmed),consentReference:p.consent_reference,revision:p.revision,createdAt:p.created_at});
const albumView=a=>({id:a.id,channelId:a.channel_id,title:a.title,createdAt:a.created_at});
const reportView=r=>({id:r.id,postId:r.post_id,reporterId:r.reporter_id,category:r.category,detail:r.detail,status:r.status,resolution:r.resolution,createdAt:r.created_at,resolvedAt:r.resolved_at});
function denied(){fail(404,'not_found','Conteúdo indisponível.');}
function adultOnly(a){if(!adult(a))fail(403,'age_required','Maioridade verificada necessária.');}
function adminOnly(a){if(!admin(a))fail(403,'forbidden','Acesso administrativo necessário.');}
function page(url){
  const raw=url.searchParams.get('offset')??'0';
  if(!/^\d{1,6}$/.test(raw)||Number(raw)>100000)fail(400,'invalid_page','Paginação inválida.');
  return Number(raw);
}
function paginated(r,offset,mapper){return {items:r.slice(0,30).map(mapper),nextOffset:r.length>30?offset+30:null};}
function revision(data){if(!Number.isInteger(data.revision)||data.revision<1)fail(400,'invalid_revision','Revisão inválida.');return data.revision;}
function multiline(v,max){
  if(typeof v!=='string'||v.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v))fail(400,'invalid_field','Texto inválido.');
  return v.trim();
}
function fields(data,c){
  if(!['FREE','PROMOTIONAL','EXCLUSIVE'].includes(data.visibility))fail(400,'invalid_visibility','Visibilidade inválida.');
  const level=data.visibility==='EXCLUSIVE'?data.minimumLevel:null;
  if(data.visibility==='EXCLUSIVE'&&(!validLevel(level)||!c.activeLevels.includes(level)))fail(400,'invalid_level','Escolha um nível ativo deste canal.');
  if(data.rightsConfirmed!==undefined&&typeof data.rightsConfirmed!=='boolean')fail(400,'invalid_rights','Confirmação inválida.');
  const consent=data.consentReference==null?null:text(data.consentReference,120);
  if(consent&&!/^[a-zA-Z0-9._:-]+$/.test(consent))fail(400,'invalid_reference','Use somente uma referência opaca de consentimento.');
  return [data.albumId==null?null:uuid(data.albumId),text(data.title,120),multiline(data.body??'',10000),data.visibility,level,data.rightsConfirmed===true?1:0,consent];
}
async function owned(a,id){if(!creator(a))fail(403,'creator_required','Criador verificado necessário.');const c=await channel(id);if(!manage(a,c))denied();return c;}
async function checkedAlbum(tx,albumId,channelId){
  if(albumId&&!await one(tx,'SELECT id FROM albums WHERE id=? AND channel_id=?',[albumId,channelId]))fail(400,'invalid_album','Álbum não pertence ao canal.');
}
async function locked(tx,id,rev){
  const p=await one(tx,'SELECT * FROM posts WHERE id=? FOR UPDATE',[id]);if(!p)denied();
  if(Number(p.revision)!==rev)fail(409,'stale_revision','Conteúdo alterado. Recarregue.');
  return p;
}
async function audit(tx,actor,p,next,reason){
  await rows(tx,'INSERT INTO post_audit(actor_id,post_id,old_status,new_status,reason) VALUES (?,?,?,?,?)',[actor.id,p.id,p.status,next,reason]);
}
async function publicFeed(a,url,res,channelId=null){
  adultOnly(a);const offset=page(url),albumId=url.searchParams.has('albumId')?uuid(url.searchParams.get('albumId')):null;
  // Subscription integration is intentionally not active: EXCLUSIVE posts never enter the public feed.
  let filter="status='PUBLISHED' AND visibility IN ('FREE','PROMOTIONAL')";const args=[];
  if(channelId){filter+=' AND channel_id=?';args.push(channelId);}
  if(albumId){filter+=' AND album_id=?';args.push(albumId);}
  if(url.searchParams.get('promotional')==='true')filter+=" AND visibility='PROMOTIONAL'";
  const r=await rows(db,'SELECT * FROM posts WHERE '+filter+' ORDER BY published_at DESC,id DESC LIMIT 31 OFFSET '+offset,args);
  const batch=r.slice(0,30),map=await channels(batch.map(p=>p.channel_id));
  return json(res,200,{items:batch.filter(p=>viewPost(a,map.get(p.channel_id),p)).map(publicPost),nextOffset:r.length>30?offset+30:null});
}
server(async(req,res,url)=>{
  const method=req.method,path=url.pathname;
  if(method==='GET'&&path==='/health'){await one(db,'SELECT 1 AS ok');return json(res,200,{service:'content',status:'ok'});}
  if(!path.startsWith('/v1/content/'))fail(404,'not_found','Rota inexistente.');
  const a=await identify(req);
  if(method==='GET'&&path==='/v1/content/feed')return publicFeed(a,url,res);
  if(method==='GET'&&path==='/v1/content/admin/review'){
    adminOnly(a);const offset=page(url);
    const r=await rows(db,"SELECT * FROM posts WHERE status='PENDING' ORDER BY created_at,id LIMIT 31 OFFSET "+offset);
    return json(res,200,paginated(r,offset,privatePost));
  }
  if(method==='GET'&&path==='/v1/content/admin/reports'){
    adminOnly(a);const offset=page(url);
    const r=await rows(db,"SELECT * FROM reports WHERE status='OPEN' ORDER BY CASE WHEN category IN ('AGE','CONSENT') THEN 0 ELSE 1 END,created_at,id LIMIT 31 OFFSET "+offset);
    return json(res,200,paginated(r,offset,reportView));
  }
  const resolve=/^\/v1\/content\/admin\/reports\/([^/]+)\/resolve$/.exec(path);
  if(method==='POST'&&resolve){
    adminOnly(a);const id=uuid(resolve[1]),data=await body(req),reason=text(data.reason,120);
    const r=await rows(db,"UPDATE reports SET status='RESOLVED',resolution=?,resolved_by=?,resolved_at=UTC_TIMESTAMP() WHERE id=? AND status='OPEN'",[reason,a.id,id]);
    if(!r.affectedRows)denied();return json(res,200,{success:true});
  }
  const byChannel=/^\/v1\/content\/channels\/([^/]+)\/(albums|posts|manage)(?:\/([^/]+))?$/.exec(path);
  if(byChannel){
    const cid=uuid(byChannel[1]),kind=byChannel[2],child=byChannel[3];
    if(kind==='posts'&&method==='GET'&&!child)return publicFeed(a,url,res,cid);
    if(kind==='manage'&&method==='GET'&&!child){
      await owned(a,cid);const offset=page(url),status=url.searchParams.get('status');
      if(status&&!statuses.includes(status))fail(400,'invalid_status','Situação inválida.');
      const r=await rows(db,'SELECT * FROM posts WHERE channel_id=?'+(status?' AND status=?':'')+' ORDER BY created_at DESC,id DESC LIMIT 31 OFFSET '+offset,status?[cid,status]:[cid]);
      return json(res,200,paginated(r,offset,privatePost));
    }
    if(kind==='albums'){
      await owned(a,cid);
      if(method==='GET'&&!child){
        const offset=page(url),r=await rows(db,'SELECT * FROM albums WHERE channel_id=? ORDER BY created_at DESC,id DESC LIMIT 31 OFFSET '+offset,[cid]);
        return json(res,200,paginated(r,offset,albumView));
      }
      if(method==='POST'&&!child){
        const data=await body(req),id=randomUUID(),title=text(data.title,120);
        await rows(db,'INSERT INTO albums(id,channel_id,title) VALUES (?,?,?)',[id,cid,title]);
        return json(res,201,{album:albumView(await one(db,'SELECT * FROM albums WHERE id=?',[id]))});
      }
      if(method==='PATCH'&&child){
        const id=uuid(child),data=await body(req);
        await rows(db,'UPDATE albums SET title=? WHERE id=? AND channel_id=?',[text(data.title,120),id,cid]);
        const album=await one(db,'SELECT * FROM albums WHERE id=? AND channel_id=?',[id,cid]);if(!album)denied();
        return json(res,200,{album:albumView(album)});
      }
    }
    if(kind==='posts'&&method==='POST'&&!child){
      const c=await owned(a,cid),data=await body(req),f=fields(data,c),id=randomUUID();
      const post=await transaction(db,async tx=>{
        await checkedAlbum(tx,f[0],cid);
        await rows(tx,'INSERT INTO posts(id,channel_id,album_id,title,body_text,visibility,minimum_level,rights_confirmed,consent_reference) VALUES (?,?,?,?,?,?,?,?,?)',[id,cid,...f]);
        return one(tx,'SELECT * FROM posts WHERE id=?',[id]);
      });
      return json(res,201,{post:privatePost(post)});
    }
    denied();
  }
  const match=/^\/v1\/content\/posts\/([^/]+)(?:\/(submit|archive|moderation|like|report))?$/.exec(path);
  if(!match)fail(404,'not_found','Rota inexistente.');
  const id=uuid(match[1]),action=match[2]??'';
  const p=await one(db,'SELECT * FROM posts WHERE id=?',[id]);if(!p)denied();
  const c=await channel(p.channel_id);
  if(method==='GET'&&!action){
    if(inspectPost(a,c,p))return json(res,200,{post:privatePost(p)});
    if(!viewPost(a,c,p))denied();
    return json(res,200,{post:publicPost(p)});
  }
  if(method==='PATCH'&&!action){
    if(!manage(a,c))denied();const data=await body(req),rev=revision(data),f=fields(data,c);
    const result=await transaction(db,async tx=>{
      const current=await locked(tx,id,rev);if(!canEdit(current.status))fail(409,'invalid_state','Arquive antes de editar; conteúdo removido não pode ser restaurado.');
      await checkedAlbum(tx,f[0],p.channel_id);
      await rows(tx,"UPDATE posts SET album_id=?,title=?,body_text=?,visibility=?,minimum_level=?,rights_confirmed=?,consent_reference=?,status='DRAFT',revision=revision+1,published_at=NULL WHERE id=?",[...f,id]);
      await audit(tx,a,current,'DRAFT','edit');
      return one(tx,'SELECT * FROM posts WHERE id=?',[id]);
    });return json(res,200,{post:privatePost(result)});
  }
  if(method==='POST'&&['submit','archive'].includes(action)){
    if(!manage(a,c))denied();const data=await body(req),rev=revision(data);
    const result=await transaction(db,async tx=>{
      const current=await locked(tx,id,rev);
      const next=action==='submit'?'PENDING':'ARCHIVED';
      if(action==='submit'&&!canSubmit(current,c))fail(409,'review_required','Confira direitos, referência de consentimento, estado e nível do plano.');
      if(action==='archive'&&!['DRAFT','PENDING','PUBLISHED','REJECTED'].includes(current.status))fail(409,'invalid_state','Conteúdo não pode ser arquivado.');
      await rows(tx,'UPDATE posts SET status=?,revision=revision+1,published_at=NULL WHERE id=?',[next,id]);
      await audit(tx,a,current,next,action);
      return one(tx,'SELECT * FROM posts WHERE id=?',[id]);
    });return json(res,200,{post:privatePost(result)});
  }
  if(method==='POST'&&action==='moderation'){
    adminOnly(a);const data=await body(req),rev=revision(data),decision=data.decision,reason=text(data.reason,120);
    const result=await transaction(db,async tx=>{
      const current=await locked(tx,id,rev);
      if(!canModerate(a,c,current,decision))fail(409,'invalid_state','Decisão não permitida.');
      const next={APPROVE:'PUBLISHED',REJECT:'REJECTED',REMOVE:'REMOVED'}[decision];
      await rows(tx,"UPDATE posts SET status=?,revision=revision+1,published_at=CASE WHEN ?='PUBLISHED' THEN UTC_TIMESTAMP() ELSE NULL END WHERE id=?",[next,next,id]);
      await audit(tx,a,current,next,reason);
      return one(tx,'SELECT * FROM posts WHERE id=?',[id]);
    });return json(res,200,{post:privatePost(result)});
  }
  if(action==='like'&&['POST','DELETE'].includes(method)){
    adultOnly(a);if(!viewPost(a,c,p))denied();
    if(method==='DELETE'){await rows(db,'DELETE FROM likes WHERE post_id=? AND account_id=?',[id,a.id]);return json(res,200,{liked:false});}
    await transaction(db,async tx=>{
      const fresh=await one(tx,'SELECT * FROM posts WHERE id=? FOR UPDATE',[id]);if(!viewPost(a,c,fresh))denied();
      await rows(tx,'INSERT IGNORE INTO likes(post_id,account_id) VALUES (?,?)',[id,a.id]);
    });return json(res,200,{liked:true});
  }
  if(method==='POST'&&action==='report'){
    adultOnly(a);if(!viewPost(a,c,p))denied();
    const data=await body(req);if(!categories.includes(data.category))fail(400,'invalid_category','Categoria inválida.');
    const detail=multiline(data.detail??'',1000);
    await transaction(db,async tx=>{
      const fresh=await one(tx,'SELECT * FROM posts WHERE id=? FOR UPDATE',[id]);if(!viewPost(a,c,fresh))denied();
      await rows(tx,'INSERT INTO reports(id,post_id,reporter_id,category,detail) VALUES (?,?,?,?,?) ON DUPLICATE KEY UPDATE id=id',[randomUUID(),id,a.id,data.category,detail]);
    });return json(res,202,{accepted:true});
  }
  fail(404,'not_found','Rota inexistente.');
},port);
