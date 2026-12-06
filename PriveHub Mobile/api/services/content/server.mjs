import {enqueueNotice,startNoticeWorker} from '../../shared/notification-outbox.mjs';
import {randomUUID} from 'node:crypto';
import {server,json,body,fail,text,uuid,portEnv,equalSecret,secretEnv} from '../../shared/http.mjs';
import {poolFromEnv,rows,one,transaction} from '../../shared/db.mjs';
import {adult,admin,creator} from '../../shared/policy.mjs';
import {identify} from './identity.mjs';
import {channel,channels} from './channels.mjs';
import {entitlements,entitlementFor} from './subscriptions.mjs';
import {validLevel,liveChannel,manage,viewPost,inspectPost,canEdit,canSubmit,canModerate,mediaAccess} from './policy.mjs';

const db=poolFromEnv(),port=portEnv('PORT',8103);
startNoticeWorker(db,'CONTENT');
const mediaBase=new URL(process.env.MEDIA_URL??'http://127.0.0.1:8104');
if(mediaBase.username||mediaBase.password||mediaBase.pathname!=='/'||mediaBase.search||mediaBase.hash||!['http:','https:'].includes(mediaBase.protocol)||(mediaBase.protocol==='http:'&&!['127.0.0.1','localhost','[::1]'].includes(mediaBase.hostname)))throw new Error('MEDIA_URL inválida.');
async function verifyMedia(id,post,ownerId){
  let response;
  try{response=await fetch(new URL('/internal/media/check',mediaBase),{method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),headers:{'Content-Type':'application/json','X-PriveHub-Media-Key':secretEnv('MEDIA_KEY')},body:JSON.stringify({id,postId:post.id,channelId:post.channel_id,ownerId})});}
  catch{fail(503,'media_unavailable','Serviço de mídias indisponível.');}
  if(response.status===404)denied();
  if(!response.ok)fail(503,'media_unavailable','Serviço de mídias indisponível.');
  const data=await response.json();if(data.exists!==true)denied();
}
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
async function publicFeed(req,a,url,res,channelId=null){
  adultOnly(a);const offset=page(url),albumId=url.searchParams.has('albumId')?uuid(url.searchParams.get('albumId')):null;
  // Only authorized posts are serialized; short pages are possible after entitlement filtering.
  let filter="status='PUBLISHED'";const args=[];
  if(url.searchParams.get('scope')==='free')filter+=" AND visibility IN ('FREE','PROMOTIONAL')";
  if(channelId){filter+=' AND channel_id=?';args.push(channelId);}
  if(albumId){filter+=' AND album_id=?';args.push(albumId);}
  if(url.searchParams.get('promotional')==='true')filter+=" AND visibility='PROMOTIONAL'";
  const r=await rows(db,'SELECT * FROM posts WHERE '+filter+' ORDER BY published_at DESC,id DESC LIMIT 31 OFFSET '+offset,args);
  const batch=r.slice(0,30);
  const [map,rights]=await Promise.all([channels(batch.map(p=>p.channel_id)),entitlements(req,batch.filter(p=>p.visibility==='EXCLUSIVE').map(p=>p.channel_id))]);
  return json(res,200,{items:batch.filter(p=>viewPost(a,map.get(p.channel_id),p,rights.get(p.channel_id))).map(publicPost),nextOffset:r.length>30?offset+30:null});
}
server(async(req,res,url)=>{
  const method=req.method,path=url.pathname;
  if(method==='GET'&&path==='/health'){await one(db,'SELECT 1 AS ok');return json(res,200,{service:'content',status:'ok'});}
  if(method==='POST'&&path==='/internal/media/authorize'){
    if(!equalSecret(req.headers['x-privehub-media-key'],secretEnv('MEDIA_KEY')))fail(403,'forbidden','Acesso interno necessário.');
    const actor=await identify(req),data=await body(req),pid=uuid(data.postId);
    const post=await one(db,'SELECT * FROM posts WHERE id=?',[pid]);if(!post)denied();
    const ch=await channel(post.channel_id);
    const attached=data.action==='VIEW'?Boolean(await one(db,'SELECT media_id FROM post_media WHERE post_id=? AND media_id=?',[pid,uuid(data.mediaId)])):false;
    const right=data.action==='VIEW'&&attached&&!inspectPost(actor,ch,post)?await entitlementFor(req,actor,ch,post):null;
    if(!mediaAccess(actor,ch,post,data.action,attached,right))denied();
    return json(res,200,{allowed:true,accountId:actor.id,channelId:post.channel_id});
  }
  if(!path.startsWith('/v1/content/'))fail(404,'not_found','Rota inexistente.');
  const a=await identify(req);
  if(method==='GET'&&path==='/v1/content/feed')return publicFeed(req,a,url,res);
  if(method==='GET'&&path==='/v1/content/admin/posts'){
    adminOnly(a);const offset=page(url),status=url.searchParams.get('status'),cid=url.searchParams.has('channelId')?uuid(url.searchParams.get('channelId')):null;
    if(status&&!statuses.includes(status))fail(400,'invalid_status','Situação inválida.');
    const filters=[],args=[];
    if(status){filters.push('status=?');args.push(status);}
    if(cid){filters.push('channel_id=?');args.push(cid);}
    const r=await rows(db,'SELECT * FROM posts'+(filters.length?' WHERE '+filters.join(' AND '):'')+' ORDER BY created_at DESC,id DESC LIMIT 31 OFFSET '+offset,args);
    return json(res,200,paginated(r,offset,privatePost));
  }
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
    if(kind==='posts'&&method==='GET'&&!child)return publicFeed(req,a,url,res,cid);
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
  const match=/^\/v1\/content\/posts\/([^/]+)(?:\/(submit|archive|moderation|like|report|media)(?:\/([^\/]+))?)?$/.exec(path);
  if(!match)fail(404,'not_found','Rota inexistente.');
  const id=uuid(match[1]),action=match[2]??'',child=match[3];
  if(child&&action!=='media')denied();
  const p=await one(db,'SELECT * FROM posts WHERE id=?',[id]);if(!p)denied();
  const c=await channel(p.channel_id);
  if(method==='GET'&&!action){
    const inspect=inspectPost(a,c,p);
    if(!inspect&&!viewPost(a,c,p,await entitlementFor(req,a,c,p)))denied();
    const media=await rows(db,'SELECT media_id FROM post_media WHERE post_id=? ORDER BY created_at,media_id',[id]);
    return json(res,200,{post:inspect?privatePost(p):publicPost(p),media:media.map(x=>({id:x.media_id,url:'/v1/media/files/'+x.media_id}))});
  }
  if(action==='media'&&['POST','DELETE'].includes(method)){
    if(!manage(a,c))denied();
    const data=await body(req),rev=revision(data),mid=uuid(method==='POST'?data.mediaId:child);
    if(method==='POST'&&child)denied();
    if(method==='POST')await verifyMedia(mid,p,a.id);
    const updated=await transaction(db,async tx=>{
      const current=await locked(tx,id,rev);
      if(!canEdit(current.status))fail(409,'invalid_state','Arquive antes de alterar as mídias.');
      if(method==='POST')await rows(tx,'INSERT IGNORE INTO post_media(post_id,media_id) VALUES (?,?)',[id,mid]);
      else await rows(tx,'DELETE FROM post_media WHERE post_id=? AND media_id=?',[id,mid]);
      await rows(tx,"UPDATE posts SET status='DRAFT',revision=revision+1,published_at=NULL WHERE id=?",[id]);
      await audit(tx,a,current,'DRAFT',method==='POST'?'attach_media':'detach_media');
      return one(tx,'SELECT * FROM posts WHERE id=?',[id]);
    });
    return json(res,200,{post:privatePost(updated)});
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
      if(next==='PUBLISHED'&&['FREE','PROMOTIONAL'].includes(current.visibility))await enqueueNotice(tx,{key:'post:'+id+':'+(Number(current.revision)+1),type:'POST_PUBLISHED',channelId:current.channel_id,resourceId:id,ttl:86400});
      return one(tx,'SELECT * FROM posts WHERE id=?',[id]);
    });return json(res,200,{post:privatePost(result)});
  }
  if(action==='like'&&['POST','DELETE'].includes(method)){
    adultOnly(a);const right=await entitlementFor(req,a,c,p);if(!viewPost(a,c,p,right))denied();
    if(method==='DELETE'){await rows(db,'DELETE FROM likes WHERE post_id=? AND account_id=?',[id,a.id]);return json(res,200,{liked:false});}
    await transaction(db,async tx=>{
      const fresh=await one(tx,'SELECT * FROM posts WHERE id=? FOR UPDATE',[id]);if(!viewPost(a,c,fresh,right))denied();
      await rows(tx,'INSERT IGNORE INTO likes(post_id,account_id) VALUES (?,?)',[id,a.id]);
    });return json(res,200,{liked:true});
  }
  if(method==='POST'&&action==='report'){
    adultOnly(a);const right=await entitlementFor(req,a,c,p);if(!viewPost(a,c,p,right))denied();
    const data=await body(req);if(!categories.includes(data.category))fail(400,'invalid_category','Categoria inválida.');
    const detail=multiline(data.detail??'',1000);
    await transaction(db,async tx=>{
      const fresh=await one(tx,'SELECT * FROM posts WHERE id=? FOR UPDATE',[id]);if(!viewPost(a,c,fresh,right))denied();
      await rows(tx,'INSERT INTO reports(id,post_id,reporter_id,category,detail) VALUES (?,?,?,?,?) ON DUPLICATE KEY UPDATE id=id',[randomUUID(),id,a.id,data.category,detail]);
    });return json(res,202,{accepted:true});
  }
  fail(404,'not_found','Rota inexistente.');
},port);
