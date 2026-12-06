<?php
declare(strict_types=1);
function upload_media(array $file,string $purpose,?array $post=null): array {
    $error=$file['error']??UPLOAD_ERR_NO_FILE;
    if($error===UPLOAD_ERR_INI_SIZE||$error===UPLOAD_ERR_FORM_SIZE)throw new DomainException('A hospedagem recusou o tamanho do arquivo. Confira upload_max_filesize e post_max_size.');
    if($error===UPLOAD_ERR_NO_TMP_DIR||$error===UPLOAD_ERR_CANT_WRITE)throw new DomainException('Armazenamento temporário indisponível. Confira espaço e permissões.');
    if($error!==UPLOAD_ERR_OK||!is_uploaded_file($file['tmp_name']??''))throw new DomainException('Envio incompleto ou nenhum arquivo selecionado.');
    $temp=$file['tmp_name'];$size=filesize($temp);
    if($size===false||$size<=0)throw new DomainException('Arquivo vazio ou ilegível.');
    $mime=(new finfo(FILEINFO_MIME_TYPE))->file($temp);
    $images=['image/jpeg','image/png','image/webp'];
    $videos=['video/mp4','video/webm','video/ogg'];
    $isPhoto=$purpose!=='POST'||$post['kind']==='PHOTO';
    if(!in_array($mime,$isPhoto?$images:$videos,true))throw new DomainException('Formato de mídia não aceito.');
    if($isPhoto){$info=@getimagesize($temp);if(!$info||($info['mime']??'')!==$mime)throw new DomainException('Imagem inválida.');}
    $name=text_value(basename(str_replace('\\','/',(string)($file['name']??'midia'))),255,true);
    $key=bin2hex(random_bytes(32));$target=file_path($key);
    if(!move_uploaded_file($temp,$target))throw new DomainException('Não foi possível armazenar o arquivo.');
    chmod($target,0600);
    try{
        query('INSERT INTO media(post_id,purpose,storage_key,mime,original_name,size_bytes) VALUES (?,?,?,?,?,?)',[$post['id']??null,$purpose,$key,$mime,$name,$size]);
        return ['id'=>(int)db()->lastInsertId(),'path'=>$target];
    }catch(Throwable $e){@unlink($target);throw $e;}
}
function media_lookup(int $id,?array $u): ?array {
    $m=one('SELECT m.*,p.status,p.plan FROM media m LEFT JOIN posts p ON p.id=m.post_id WHERE m.id=?',[$id]);
    if(!$m)return null;
    if($m['purpose']!=='POST'){
        $s=settings();$key=strtolower($m['purpose']);
        if((string)$id===$s[$key]||($u&&$u['role']==='ADMIN'))return $m;
        return null;
    }
    if(!$u||$m['purpose']!=='POST'||$m['status']===null)return null;
    if($u['role']==='ADMIN'||($u['role']==='MEMBER'&&$m['status']==='PUBLISHED'&&in_array((int)$m['plan'],[1,2,3],true)&&(int)$u['plan']>=(int)$m['plan']))return $m;
    return null;
}
function byte_range(?string $range,int $size): ?array {
    if($size<=0)return null;
    if($range===null||$range==='')return [0,$size-1,false];
    if(!preg_match('/^bytes=(\d*)-(\d*)$/D',$range,$m)||($m[1]===''&&$m[2]===''))return null;
    if(strlen($m[1])>18||strlen($m[2])>18)return null;
    if($m[1]===''){$suffix=(int)$m[2];if($suffix<=0)return null;return [max(0,$size-$suffix),$size-1,true];}
    $start=(int)$m[1];$end=$m[2]===''?$size-1:min((int)$m[2],$size-1);
    if($start>=$size||$end<$start)return null;
    return [$start,$end,true];
}
