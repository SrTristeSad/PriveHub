<?php
declare(strict_types=1);
require dirname(__DIR__).'/app/bootstrap.php';
require dirname(__DIR__).'/app/chat.php';
require_installed();
header('Content-Type: application/json; charset=utf-8');
$u=current_user();if(!$u)abort_request(403,'Acesso encerrado.');
try{
    $id=integer($_GET['live']??$_POST['live']??0);
    if($_SERVER['REQUEST_METHOD']==='POST'){
        verify_csrf();$action=$_POST['action']??'send';
        if($action==='send')chat_send($u,$id,$_POST['message']??'');
        else chat_moderate($u,$id,choice($action,['mute','unmute','delete']),integer($_POST['target']??0));
        echo json_encode(['success'=>true],JSON_THROW_ON_ERROR);exit;
    }
    if($_SERVER['REQUEST_METHOD']!=='GET')abort_request(405,'Método inválido.');
    session_write_close();
    $messages=chat_history($u,$id);
    $muted=$u['role']==='ADMIN'?all('SELECT m.user_id,u.name FROM chat_mutes m JOIN users u ON u.id=m.user_id WHERE live_id=?',[$id]):[];
    echo json_encode(['success'=>true,'messages'=>$messages,'muted'=>$muted],JSON_THROW_ON_ERROR);
}catch(DomainException $e){http_response_code(400);echo json_encode(['success'=>false,'error'=>$e->getMessage()]);}
