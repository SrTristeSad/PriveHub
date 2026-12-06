<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'){http_response_code(403);exit;}
require __DIR__.'/bootstrap.php';
require __DIR__.'/backup.php';
require_installed();
umask(0077);
$root=storage_root().'/backups';
if(!is_dir($root)&&!mkdir($root,0700,true))throw new RuntimeException('Pasta de backups indisponível.');
if(is_link($root))throw new RuntimeException('Pasta de backups inválida.');
$lock=fopen($root.'/.lock','c');if(!$lock||!flock($lock,LOCK_EX|LOCK_NB))exit(1);
$target=$root.'/privehub-'.date('Y-m-d').'.sql';
if(is_file($target)){fclose($lock);exit(0);}
$temp=tempnam($root,'snapshot-');if(!$temp)throw new RuntimeException('Arquivo temporário indisponível.');
$fp=fopen($temp,'wb');if(!$fp){@unlink($temp);throw new RuntimeException('Backup indisponível.');}
try{
    export_sql(function(string $s)use($fp){if(fwrite($fp,$s)!==strlen($s))throw new RuntimeException('Falha de escrita.');});
    if(!fflush($fp))throw new RuntimeException('Falha ao concluir backup.');
    fclose($fp);$fp=null;chmod($temp,0600);
    if(!rename($temp,$target))throw new RuntimeException('Falha ao concluir backup.');
    echo "Backup SQL concluído.\n";
}catch(Throwable $e){@unlink($temp);throw $e;}
finally{if(is_resource($fp))fclose($fp);fclose($lock);}
