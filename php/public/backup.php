<?php
declare(strict_types=1);
require dirname(__DIR__).'/app/bootstrap.php';
require dirname(__DIR__).'/app/backup.php';
require_installed();require_user('ADMIN');verify_csrf();
session_write_close();
$fp=tmpfile();if(!$fp)abort_request(500,'Não foi possível criar backup.');
try{
    export_sql(function(string $s)use($fp){if(fwrite($fp,$s)!==strlen($s))throw new RuntimeException('Falha de escrita.');});
    $size=ftell($fp);rewind($fp);
    header('Content-Type: application/octet-stream');
    header('Content-Disposition: attachment; filename="privehub-'.gmdate('Ymd-His').'.sql"');
    header('Content-Length: '.$size);
    fpassthru($fp);
}finally{fclose($fp);}
