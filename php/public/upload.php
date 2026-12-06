<?php
declare(strict_types=1);
require dirname(__DIR__).'/app/bootstrap.php';
require dirname(__DIR__).'/app/admin_actions.php';
require_installed();
require_user('ADMIN');
if($_SERVER['REQUEST_METHOD']!=='POST')abort_request(405,'Método inválido.');
header('Content-Type: application/json; charset=utf-8');
// PHP empties both arrays when the request exceeds post_max_size.
if(empty($_POST)&&empty($_FILES)&&(int)($_SERVER['CONTENT_LENGTH']??0)>0){
    http_response_code(413);echo json_encode(['success'=>false,'error'=>'A hospedagem recusou o corpo do envio. Confira post_max_size e o limite do proxy.']);exit;
}
verify_csrf();
try{
    $result=upload_album_file(integer($_POST['id']??0),integer($_POST['revision']??0),$_FILES['file']??[]);
    echo json_encode(['success'=>true,...$result],JSON_THROW_ON_ERROR);
}catch(DomainException $e){
    http_response_code(400);echo json_encode(['success'=>false,'error'=>$e->getMessage()],JSON_THROW_ON_ERROR);
}
