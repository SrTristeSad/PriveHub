<?php
declare(strict_types=1);
require dirname(__DIR__).'/app/bootstrap.php';
require dirname(__DIR__).'/app/media.php';
require_installed();
if(!in_array($_SERVER['REQUEST_METHOD'],['GET','HEAD'],true))abort_request(405,'Método inválido.');
try{$id=integer($_GET['id']??0);}catch(DomainException $e){abort_request(404,'Arquivo indisponível.');}
$u=current_user();$m=media_lookup($id,$u);
if(!$m||($m['purpose']==='POST'&&!media_signature_valid($id,$_GET['sig']??null)))abort_request(404,'Arquivo indisponível.');
if(($_SERVER['HTTP_SEC_FETCH_SITE']??'')==='cross-site')abort_request(404,'Arquivo indisponível.');
$path=file_path($m['storage_key']);
if(!is_file($path)||is_link($path))abort_request(404,'Arquivo indisponível.');
$real=realpath($path);if(!$real||dirname($real)!==storage_root())abort_request(404,'Arquivo indisponível.');
$size=filesize($path);
if($size===false||$size!==(int)$m['size_bytes'])abort_request(404,'Arquivo indisponível.');
$mime=$m['mime'];if(!in_array($mime,['image/jpeg','image/png','image/webp','video/mp4','video/webm','video/ogg'],true))abort_request(404,'Arquivo indisponível.');
$fp=fopen($path,'rb');if(!$fp)abort_request(404,'Arquivo indisponível.');
session_write_close();
ini_set('zlib.output_compression','0');
while(ob_get_level()>0){if(!@ob_end_clean())break;}
$range=byte_range($_SERVER['HTTP_RANGE']??null,$size);
header('Accept-Ranges: bytes');
if(!$range){fclose($fp);header('Content-Range: bytes */'.$size);abort_request(416,'Intervalo inválido.');}
[$start,$end,$partial]=$range;
if($partial){http_response_code(206);header('Content-Range: bytes '.$start.'-'.$end.'/'.$size);}
header('Content-Type: '.$mime);
header('Content-Disposition: inline');
header('Content-Length: '.($end-$start+1));
header('Cache-Control: private, no-store');
if($_SERVER['REQUEST_METHOD']==='HEAD'){fclose($fp);exit;}
fseek($fp,$start);$left=$end-$start+1;
while($left>0&&!feof($fp)&&!connection_aborted()){
    $bytes=fread($fp,min($left,65536));if($bytes===false||$bytes==='')break;
    echo $bytes;$left-=strlen($bytes);flush();
}
fclose($fp);
