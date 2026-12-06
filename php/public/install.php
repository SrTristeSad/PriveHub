<?php
declare(strict_types=1);
require dirname(__DIR__).'/app/bootstrap.php';
$error='';
try{
    try{if(one('SELECT id FROM installation WHERE id=1'))abort_request(410,'Instalação concluída. Remova install.php do servidor.');}catch(PDOException $e){if($e->getCode()!=='42S02')throw $e;}
    if($_SERVER['REQUEST_METHOD']==='POST'){
        verify_csrf();
        $key=$cfg['setup_key']??'';
        if(!is_string($key)||strlen($key)<32||str_starts_with($key,'CHANGE_ME')||!is_string($_POST['setup_key']??null)||!hash_equals($key,$_POST['setup_key']))throw new DomainException('Chave de instalação incorreta.');
        $email=email_value($_POST['email']??'');$pass=password_value($_POST['password']??'');
        $name=text_value($_POST['name']??'',120,true);
        storage_root();
        $sql=file_get_contents(dirname(__DIR__).'/database/schema.sql');
        foreach(explode(';',$sql) as $statement)if(trim($statement)!=='')db()->exec($statement);
        atomic(function()use($email,$pass,$name){
            // The unique singleton serializes concurrent installation attempts.
            query('INSERT INTO installation(id) VALUES (1)');
            query("INSERT INTO users(email,password_hash,name,role,plan,status,notes) VALUES (?,?,?,'ADMIN',3,'ACTIVE','')",[$email,password_hash($pass,PASSWORD_DEFAULT),$name]);
        });
        flash('Instalação concluída. Entre como administrador.');
        redirect('admin.php');
    }
    try{if(one('SELECT id FROM installation WHERE id=1'))abort_request(410,'Instalação concluída. Remova install.php do servidor.');}catch(PDOException $e){if($e->getCode()!=='42S02')throw $e;}
}catch(DomainException $e){$error=$e->getMessage();}
?><!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Instalar PriveHub</title><link rel="stylesheet" href="assets/style.css"></head><body class="gate"><main class="login-card"><h1>Instalar PriveHub</h1><p>Configure a conta administrativa inicial. O banco deve existir e o armazenamento deve estar fora da pasta pública.</p><?php if($error):?><p class="alert"><?=h($error)?></p><?php endif;?><form method="post"><?=csrf_field()?><label>Chave de instalação<input type="password" name="setup_key" required></label><label>Nome<input name="name" maxlength="120" required></label><label>E-mail<input type="email" name="email" required></label><label>Senha (mínimo 12 bytes)<input type="password" name="password" minlength="12" required autocomplete="new-password"></label><button>Instalar</button></form></main></body></html>
