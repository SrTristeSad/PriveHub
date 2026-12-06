<?php
declare(strict_types=1);
require dirname(__DIR__).'/app/bootstrap.php';
require_installed();
$u=require_user('MEMBER');
$l=current_live();
header('Content-Type: application/json; charset=utf-8');
$live=$l&&(int)$u['plan']>=(int)$l['plan']?['id'=>(int)$l['id'],'phase'=>live_phase($l)]:null;
echo json_encode(['live'=>$live],JSON_THROW_ON_ERROR);
