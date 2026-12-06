<?php
declare(strict_types=1);
require_once __DIR__.'/media.php';

function post_form_id(): int {return integer($_POST['id']??0);}
function post_revision(): int {return integer($_POST['revision']??0);}
function lock_post(int $id,int $revision): array {
    $p=one('SELECT * FROM posts WHERE id=? FOR UPDATE',[$id]);
    if(!$p||(int)$p['revision']!==$revision)throw new DomainException('Publicação alterada. Recarregue.');
    return $p;
}
function assert_member(int $id): array {
    $u=one("SELECT * FROM users WHERE id=? AND role='MEMBER'",[$id]);
    if(!$u)throw new DomainException('Assinante não encontrado.');return $u;
}
function color_value(mixed $s): string {
    $s=text_value($s,7,true);if(!preg_match('/^#[0-9a-f]{6}$/iD',$s))throw new DomainException('Cor inválida.');return strtolower($s);
}
function luminance(string $color): float {
    $rgb=[];for($i=1;$i<=5;$i+=2){$v=hexdec(substr($color,$i,2))/255;$rgb[]=$v<=.04045?$v/12.92:(($v+.055)/1.055)**2.4;}
    return .2126*$rgb[0]+.7152*$rgb[1]+.0722*$rgb[2];
}
function admin_action(array $admin): string {
    $action=$_POST['action']??'';
    switch($action){
        case 'member_create':
        case 'member_update':
            $name=text_value($_POST['name']??'',120,true);$email=email_value($_POST['email']??'');
            $plan=integer($_POST['plan']??0,1,3);$status=choice($_POST['status']??'ACTIVE',['ACTIVE','BLOCKED']);
            $expires=date_value($_POST['expires']??'');$notes=text_value($_POST['notes']??'',2000);
            $pass=$_POST['password']??'';
            if($action==='member_create'){
                query("INSERT INTO users(email,password_hash,name,role,plan,status,expires_on,notes) VALUES (?,?,?,'MEMBER',?,?,?,?)",[$email,password_hash(password_value($pass),PASSWORD_DEFAULT),$name,$plan,$status,$expires,$notes]);
            }else{
                $id=post_form_id();assert_member($id);
                if($pass!=='')query("UPDATE users SET email=?,name=?,plan=?,status=?,expires_on=?,notes=?,password_hash=?,auth_version=auth_version+1 WHERE id=? AND role='MEMBER'",[$email,$name,$plan,$status,$expires,$notes,password_hash(password_value($pass),PASSWORD_DEFAULT),$id]);
                else query("UPDATE users SET email=?,name=?,plan=?,status=?,expires_on=?,notes=?,auth_version=auth_version+1 WHERE id=? AND role='MEMBER'",[$email,$name,$plan,$status,$expires,$notes,$id]);
            }
            return 'members';
        case 'member_renew':
            $id=post_form_id();$days=integer($_POST['days']??0,1,3650);
            atomic(function()use($id,$days){
                $u=one("SELECT * FROM users WHERE id=? AND role='MEMBER' FOR UPDATE",[$id]);
                if(!$u)throw new DomainException('Assinante não encontrado.');
                $base=max(date('Y-m-d'),$u['expires_on']??'');$until=(new DateTimeImmutable($base))->modify('+'.$days.' days')->format('Y-m-d');
                query("UPDATE users SET expires_on=? WHERE id=? AND role='MEMBER'",[$until,$id]);
            });return 'members';
        case 'member_block':
            $id=post_form_id();$status=choice($_POST['status']??'',['ACTIVE','BLOCKED']);
            query("UPDATE users SET status=?,auth_version=auth_version+1 WHERE id=? AND role='MEMBER'",[$status,$id]);return 'members';
        case 'member_delete':
            $id=post_form_id();assert_member($id);
            atomic(function()use($id){
                $u=one("SELECT id FROM users WHERE id=? AND role='MEMBER' FOR UPDATE",[$id]);if(!$u)throw new DomainException('Assinante não encontrado.');
                query('DELETE FROM chat_mutes WHERE user_id=?',[$id]);query('DELETE FROM chat_messages WHERE user_id=?',[$id]);query("DELETE FROM users WHERE id=? AND role='MEMBER'",[$id]);
            });return 'members';
        case 'post_create':
            query("INSERT INTO posts(title,caption,kind,plan) VALUES (?,?,?,?)",[text_value($_POST['title']??'',120,true),text_value($_POST['caption']??'',2000),choice($_POST['kind']??'',['PHOTO','VIDEO']),integer($_POST['plan']??0,1,3)]);
            return 'posts&id='.db()->lastInsertId().'#album-editor';
        case 'post_update':
            $id=post_form_id();$rev=post_revision();
            atomic(function()use($id,$rev){
                $p=lock_post($id,$rev);$status=choice($_POST['status']??'',['DRAFT','PUBLISHED','ARCHIVED']);
                if($status==='PUBLISHED'&&!one("SELECT id FROM media WHERE post_id=? AND purpose='POST' LIMIT 1",[$id]))throw new DomainException('Envie pelo menos uma mídia.');
                $published=$status==='PUBLISHED'&&$p['status']!=='PUBLISHED'?utc_now():$p['published_at'];
                query('UPDATE posts SET title=?,caption=?,plan=?,status=?,published_at=?,revision=revision+1 WHERE id=?',[text_value($_POST['title']??'',120,true),text_value($_POST['caption']??'',2000),integer($_POST['plan']??0,1,3),$status,$published,$id]);
            });return 'posts&id='.$id.'#album-editor';
        case 'post_upload':
            $id=post_form_id();upload_album_file($id,post_revision(),$_FILES['file']??[]);
            return 'posts&id='.$id.'#album-editor';
        case 'post_move_media':
            $id=post_form_id();$rev=post_revision();$mid=integer($_POST['media_id']??0);
            $target=integer($_POST['target_id']??0);
            if($id===$target)throw new DomainException('Escolha outro álbum.');
            atomic(function()use($id,$rev,$mid,$target){
                $ids=[$id,$target];sort($ids,SORT_NUMERIC);$albums=[];
                foreach($ids as $key){$album=one('SELECT * FROM posts WHERE id=? FOR UPDATE',[$key]);if(!$album)throw new DomainException('Álbum indisponível.');$albums[$key]=$album;}
                $source=$albums[$id];$dest=$albums[$target];
                if((int)$source['revision']!==$rev)throw new DomainException('Álbum alterado. Recarregue.');
                if($source['status']!=='DRAFT'||$dest['status']!=='DRAFT'||$source['kind']!==$dest['kind'])throw new DomainException('Use dois álbuns em rascunho do mesmo tipo.');
                $media=one("SELECT id FROM media WHERE id=? AND post_id=? AND purpose='POST'",[$mid,$id]);
                if(!$media)throw new DomainException('Arquivo não pertence ao álbum.');
                query('UPDATE media SET post_id=? WHERE id=?',[$target,$mid]);
                query('UPDATE posts SET revision=revision+1 WHERE id IN (?,?)',[$id,$target]);
            });return 'posts&id='.$id.'#album-editor';
        case 'post_remove_media':
            $id=post_form_id();$rev=post_revision();$mid=integer($_POST['media_id']??0);
            $key=atomic(function()use($id,$rev,$mid){
                $p=lock_post($id,$rev);if($p['status']!=='DRAFT')throw new DomainException('Volte ao rascunho.');
                $m=one("SELECT * FROM media WHERE id=? AND post_id=? AND purpose='POST'",[$mid,$id]);if(!$m)throw new DomainException('Mídia não encontrada.');
                query('DELETE FROM media WHERE id=?',[$mid]);query('UPDATE posts SET revision=revision+1 WHERE id=?',[$id]);return $m['storage_key'];
            });@unlink(file_path($key));return 'posts&id='.$id.'#album-editor';
        case 'site_save':
            $keys=['brand'=>80,'subtitle'=>100,'profile'=>100,'handle'=>80,'bio'=>1000,'login_message'=>500,'footer'=>200,'support_hours'=>160,'recovery'=>500];
            $values=[];foreach($keys as $key=>$max)$values[$key]=text_value($_POST[$key]??'',$max,in_array($key,['brand','profile'],true));
            foreach(['accent','background','surface'] as $key)$values[$key]=color_value($_POST[$key]??'');
            $dark=luminance($values['background'])<.179;$surface=luminance($values['surface']);
            if(($dark?(1.05/($surface+.05)):(($surface+.05)/.05))<4.5)throw new DomainException('Fundo e superfície devem manter contraste de texto mínimo.');
            foreach(['contact_url','help_url','renewal_url'] as $key)$values[$key]=safe_https($_POST[$key]??'');
            $values['support_email']=trim((string)($_POST['support_email']??''));if($values['support_email']!=='')$values['support_email']=email_value($values['support_email']);
            $values['whatsapp']=text_value($_POST['whatsapp']??'',15);if($values['whatsapp']!==''&&!preg_match('/^[0-9]{8,15}$/D',$values['whatsapp']))throw new DomainException('WhatsApp: somente números com DDI.');
            atomic(function()use($values){foreach($values as $k=>$v)put_setting($k,$v);});return 'site';
        case 'brand_upload':
            $kind=choice($_POST['kind']??'',['AVATAR','BANNER']);$saved=null;
            try{atomic(function()use($kind,&$saved){
                $saved=upload_media($_FILES['file']??[],$kind);put_setting(strtolower($kind),(string)$saved['id']);
            });}catch(Throwable $e){if($saved)@unlink($saved['path']);throw $e;}
            return 'site';
        case 'brand_remove':
            $kind=choice($_POST['kind']??'',['AVATAR','BANNER']);put_setting(strtolower($kind),'');return 'site';
        case 'account_save':
            if(!auth_bucket(hash('sha256','admin-change:'.$admin['id'])))throw new DomainException('Muitas tentativas. Aguarde.');
            $pass=password_value($_POST['current']??'');$fresh=one("SELECT * FROM users WHERE id=? AND role='ADMIN'",[$admin['id']]);
            if(!$fresh||!password_verify($pass,$fresh['password_hash']))throw new DomainException('Senha atual incorreta.');
            $email=email_value($_POST['email']??'');$new=$_POST['password']??'';
            if($new!==''&&$new!==($_POST['confirm']??null))throw new DomainException('Confirmação de senha incorreta.');
            $hash=$new!==''?password_hash(password_value($new),PASSWORD_DEFAULT):$fresh['password_hash'];
            $r=query("UPDATE users SET email=?,password_hash=?,auth_version=auth_version+1 WHERE id=? AND auth_version=? AND role='ADMIN'",[$email,$hash,$admin['id'],$fresh['auth_version']]);
            if(!$r->rowCount())throw new DomainException('Conta alterada. Entre novamente.');
            $_SESSION=[];session_destroy();redirect('admin.php');
        case 'live_save':
            return save_live();
        default:throw new DomainException('Operação inválida.');
    }
}
function save_live(): string {
    global $cfg;
    $id=integer($_POST['id']??0,0);$rev=integer($_POST['revision']??0,0);
    $status=choice($_POST['status']??'',['SCHEDULED','LIVE','ENDED']);
    atomic(function()use($id,$rev,$status,$cfg){
        // Serialize the current-event check using the installation singleton.
        one('SELECT id FROM installation WHERE id=1 FOR UPDATE');
        $current=current_live();
        if($id===0&&$current)throw new DomainException('Encerre a agenda atual antes de criar outra.');
        $prev=$id?one('SELECT * FROM live_events WHERE id=? FOR UPDATE',[$id]):null;
        if($id&&(!$prev||(int)$prev['revision']!==$rev||live_phase($prev)==='HIDDEN'))throw new DomainException('Live alterada ou encerrada. Recarregue.');
        if($status==='ENDED'){
            if(!$prev)throw new DomainException('Nenhuma live para encerrar.');
            query("UPDATE live_events SET status='ENDED',revision=revision+1 WHERE id=?",[$id]);return;
        }
        $provider=choice($_POST['provider']??'',['DACAST','SVP']);$url=text_value($_POST['embed_url']??'',500,true);
        $content=$provider==='DACAST'?text_value($_POST['content_id']??'',200,true):'';
        if(!embed_valid($provider,$url,$content))throw new DomainException('Use a URL oficial do player e Content ID correspondente.');
        $start=local_to_utc($_POST['starts_at']??'');$end=local_to_utc($_POST['ends_at']??'');
        if($end<=utc_now()||$end<=$start||strtotime($end.' UTC')-strtotime($start.' UTC')>86400)throw new DomainException('Horários inválidos; duração máxima de 24 horas.');
        $protected=isset($_POST['protected_playback'])?1:0;
        $plan=integer($_POST['plan']??0,1,3);
        if($status==='LIVE'&&(!$prev||$start>utc_now()||!$protected||($provider==='DACAST'&&empty($cfg['dacast_signing_key']))))throw new DomainException('Agende primeiro, confirme o horário e configure a proteção do provedor.');
        if($prev&&$prev['status']==='LIVE'&&($status!=='LIVE'||$provider!==$prev['provider']||$url!==$prev['embed_url']||$content!==$prev['content_id']||$plan!==(int)$prev['plan']||$start!==$prev['starts_at']))throw new DomainException('Encerre a live antes de mudar provedor, plano ou início.');
        $values=[text_value($_POST['title']??'',120,true),text_value($_POST['description']??'',1000),$plan,$provider,$url,$content,$protected,isset($_POST['slow_mode'])?1:0,$status,$start,$end];
        if($prev)query('UPDATE live_events SET title=?,description=?,plan=?,provider=?,embed_url=?,content_id=?,protected_playback=?,slow_mode=?,status=?,starts_at=?,ends_at=?,revision=revision+1 WHERE id=?',array_merge($values,[$id]));
        else query('INSERT INTO live_events(title,description,plan,provider,embed_url,content_id,protected_playback,slow_mode,status,starts_at,ends_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',$values);
    });return 'live';
}


/** One request per file, no application-level size or item-count quota. */
function upload_album_file(int $id,int $revision,array $file): array {
    $saved=null;
    try{
        return atomic(function()use($id,$revision,$file,&$saved){
            $album=lock_post($id,$revision);
            if($album['status']!=='DRAFT')throw new DomainException('Volte ao rascunho antes de enviar.');
            $saved=upload_media($file,'POST',$album);
            query('UPDATE posts SET revision=revision+1 WHERE id=?',[$id]);
            return ['id'=>$saved['id'],'revision'=>$revision+1];
        });
    }catch(Throwable $e){if($saved)@unlink($saved['path']);throw $e;}
}
