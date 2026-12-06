<?php
declare(strict_types=1);
// Independent installer: the normal bootstrap deliberately requires config.php.
ini_set('display_errors','0');
error_reporting(E_ALL);
$root=dirname(__DIR__);
$web=realpath($_SERVER['DOCUMENT_ROOT']??'');
$private=realpath($root);
function stop_setup(int $code,string $message): never {
    http_response_code($code);header('Content-Type: text/plain; charset=utf-8');exit($message);
}
if(!$web||!$private||$private===$web||str_starts_with($private,$web.DIRECTORY_SEPARATOR))stop_setup(503,'Configure a raiz pública para public/. Os arquivos privados devem ficar fora dela.');
if(($_SERVER['HTTPS']??'')===''||($_SERVER['HTTPS']??'')==='off')stop_setup(403,'A instalação exige HTTPS.');
header('Cache-Control: no-store, private, max-age=0');
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: DENY');
header('Referrer-Policy: no-referrer');
header("Content-Security-Policy: default-src 'self'; style-src 'self'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'");
header('Strict-Transport-Security: max-age=31536000');
if(PHP_VERSION_ID<80200||PHP_INT_SIZE<8||!extension_loaded('session'))stop_setup(503,'Use PHP 8.2+ de 64 bits com a extensão session.');
ini_set('session.use_strict_mode','1');ini_set('session.use_only_cookies','1');
session_name('privehub_setup');session_set_cookie_params(['lifetime'=>0,'path'=>'/','secure'=>true,'httponly'=>true,'samesite'=>'Strict']);session_start();
$_SESSION['csrf']??=bin2hex(random_bytes(32));
function e(mixed $v): string {return htmlspecialchars((string)$v,ENT_QUOTES|ENT_SUBSTITUTE,'UTF-8');}
function val(string $key,int $max,bool $required=true): string {
    $v=$_POST[$key]??'';
    if(!is_string($v)||strlen($v)>$max||str_contains($v,"\0")||($required&&trim($v)===''))throw new DomainException('Confira os campos do formulário.');
    return $v;
}
function connect_setup(array $c): PDO {
    $db=new PDO($c['dsn'],$c['db_user'],$c['db_password'],[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_EMULATE_PREPARES=>false,PDO::ATTR_TIMEOUT=>5]);
    $db->exec("SET time_zone='+00:00'");return $db;
}
function installed(PDO $db): bool {
    try{return (bool)$db->query('SELECT id FROM installation WHERE id=1')->fetchColumn();}
    catch(PDOException $ex){if($ex->getCode()==='42S02')return false;throw $ex;}
}
function private_dir(string $path,string $web): bool {
    $real=realpath($path);
    return $real!==false&&is_dir($real)&&is_writable($real)&&$real!==$web&&!str_starts_with($real,$web.DIRECTORY_SEPARATOR)&&!str_starts_with($web,$real.DIRECTORY_SEPARATOR)&&!is_link($path);
}
function existing_config(string $path): ?array {
    if(!file_exists($path)&&!is_link($path))return null;
    if(!is_file($path)||is_link($path))stop_setup(503,'Configuração privada inválida.');
    $c=require $path;if(!is_array($c)||!isset($c['dsn'],$c['db_user'],$c['db_password'],$c['storage']))stop_setup(503,'Configuração existente inválida.');
    return $c;
}
function write_config(string $root,array $c): void {
    $file=$root.'/config.php';
    $tmp=tempnam($root,'.config-');
    if(!$tmp||dirname($tmp)!==$root)throw new DomainException('Não foi possível criar a configuração privada.');
    try{
        if(!chmod($tmp,0600))throw new DomainException('Não foi possível proteger a configuração.');
        $body="<?php\ndeclare(strict_types=1);\nreturn ".var_export($c,true).";\n";
        if(file_put_contents($tmp,$body)!==strlen($body))throw new DomainException('Falha ao gravar configuração.');
        // Hard link publishes an already-complete file without replacing an existing config.
        if(!@link($tmp,$file))throw new DomainException('Não foi possível publicar config.php sem sobrescrever. Confira permissões e suporte a hard links; use a configuração manual se necessário.');
    }finally{@unlink($tmp);}
}
$configFile=$root.'/config.php';$keyFile=$root.'/setup.key';$lockFile=$root.'/.setup.lock';
$existing=existing_config($configFile);
$checks=[
    'PHP 8.2+ (64 bits)'=>PHP_VERSION_ID>=80200&&PHP_INT_SIZE>=8,
    'PDO MySQL'=>extension_loaded('pdo_mysql'),
    'Fileinfo e sessões'=>extension_loaded('fileinfo')&&extension_loaded('session'),
    'HTTPS e raiz pública separada'=>true,
    'Pasta privada acessível'=>($existing!==null||is_writable($root)),
    'Schema SQL disponível'=>is_readable($root.'/database/schema.sql'),
];
$ready=!in_array(false,$checks,true);
$error='';$success=false;$locked=false;
if($existing&&$ready){
    try{if(installed(connect_setup($existing)))$locked=true;}
    catch(Throwable $ex){$error='A configuração existente não conecta ao banco. Revise config.php privadamente; o instalador não a substituirá.';}
}
$hasKey=is_file($keyFile)&&!is_link($keyFile)&&is_readable($keyFile);
if($existing&&!$hasKey&&is_string($existing['setup_key']??null)&&strlen($existing['setup_key'])>=32&&!str_starts_with($existing['setup_key'],'CHANGE_ME'))$hasKey=true;
if($_SERVER['REQUEST_METHOD']==='POST'){
    if($locked)stop_setup(410,'Instalação já concluída.');
    if(($_SERVER['HTTP_SEC_FETCH_SITE']??'')==='cross-site'||!is_string($_POST['csrf']??null)||!hash_equals($_SESSION['csrf'],$_POST['csrf']))stop_setup(403,'Solicitação inválida.');
    try{
        if(!$ready)throw new DomainException('Corrija os requisitos antes de instalar.');
        if(!$hasKey)throw new DomainException('Crie a chave privada de instalação primeiro.');
        // Authenticate before accepting connection details or changing any file.
        $key=is_file($keyFile)&&!is_link($keyFile)?trim((string)file_get_contents($keyFile)):($existing['setup_key']??'');
        if(!is_string($key)||strlen($key)<32||strlen($key)>256||str_starts_with($key,'CHANGE_ME')||!hash_equals($key,val('setup_key',256))) {
            usleep(300000);throw new DomainException('Chave de instalação incorreta.');
        }
        umask(0077);
        if(is_link($lockFile))throw new DomainException('Bloqueio privado inválido.');
        $lock=fopen($lockFile,'c');if(!$lock)throw new DomainException('Não foi possível bloquear a instalação.');
        try{
            if(!flock($lock,LOCK_EX|LOCK_NB))throw new DomainException('Outra instalação está em andamento.');
            $existing=existing_config($configFile);
            $currentKey=is_file($keyFile)&&!is_link($keyFile)?trim((string)file_get_contents($keyFile)):($existing['setup_key']??'');
            if(!is_string($currentKey)||!hash_equals($key,$currentKey))throw new DomainException('Chave alterada. Recarregue o instalador.');
            $name=trim(val('admin_name',120));$email=strtolower(trim(val('admin_email',254)));$password=val('admin_password',72);
            if(!filter_var($email,FILTER_VALIDATE_EMAIL)||strlen($password)<12||$password!==val('admin_confirm',72)||!preg_match('//u',$name))throw new DomainException('Confira e-mail, nome e confirmação da senha (12 a 72 bytes).');
            if($existing){$c=$existing;}
            else{
                $host=trim(val('db_host',253));$port=filter_var(val('db_port',5),FILTER_VALIDATE_INT,['options'=>['min_range'=>1,'max_range'=>65535]]);
                $dbName=val('db_name',64);$dbUser=val('db_user',128);$dbPass=val('db_password',1024,false);
                $timezone=val('timezone',80);
                if(!preg_match('/^[a-zA-Z0-9.-]+$/D',$host)||$port===false||!preg_match('/^[a-zA-Z0-9_-]+$/D',$dbName)||!preg_match('/^[a-zA-Z0-9_.@-]+$/D',$dbUser)||strtolower($dbUser)==='root'||!in_array($timezone,DateTimeZone::listIdentifiers(),true))throw new DomainException('Confira host, porta, nome do banco, usuário dedicado e fuso horário.');
                $c=['dsn'=>'mysql:host='.$host.';port='.$port.';dbname='.$dbName.';charset=utf8mb4','db_user'=>$dbUser,'db_password'=>$dbPass,'storage'=>$root.'/storage','timezone'=>$timezone,'require_https'=>true,'dacast_signing_key'=>''];
            }
            try{$db=connect_setup($c);}catch(PDOException $ex){throw new DomainException('Não foi possível conectar ao MySQL/MariaDB. Confira host, porta, banco, usuário e senha.');}
            if(installed($db))stop_setup(410,'Instalação já concluída neste banco.');
            $version=(string)$db->query('SELECT VERSION()')->fetchColumn();
            if(!preg_match('/^(\d+)\.(\d+)/',$version,$parts))throw new DomainException('Versão do banco não reconhecida.');
            $maria=str_contains(strtolower($version),'mariadb');
            if($maria?((int)$parts[1]<10||((int)$parts[1]===10&&(int)$parts[2]<6)):(int)$parts[1]<8)throw new DomainException('Use MySQL 8+ ou MariaDB 10.6+.');
            $tables=$db->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN);
            // Do not initialize an arbitrary existing database or claim preexisting user accounts.
            $allowed=['users','installation','settings','posts','media','live_events','chat_messages','chat_mutes','auth_limits'];
            if(array_diff($tables,$allowed))throw new DomainException('Use um banco exclusivo e vazio para o PriveHub.');
            foreach($tables as $table)if((int)$db->query('SELECT COUNT(*) FROM '.$table)->fetchColumn()>0)throw new DomainException('O banco já contém dados. A instalação não os substituirá.');
            if(!is_dir($c['storage'])&&!mkdir($c['storage'],0700,true))throw new DomainException('Não foi possível criar a pasta de mídias.');
            if(!private_dir($c['storage'],$web))throw new DomainException('Armazenamento deve estar fora da raiz pública e permitir gravação.');
            $schema=file_get_contents($root.'/database/schema.sql');if(!$schema)throw new DomainException('Schema SQL indisponível.');
            // DDL is not transactional on MySQL; empty tables from an interrupted attempt can be reused.
            foreach(explode(';',$schema) as $sql)if(trim($sql)!=='')$db->exec($sql);
            if(!$existing)write_config($root,$c);
            $db->beginTransaction();
            try{
                $db->exec('INSERT INTO installation(id) VALUES (1)');
                $stmt=$db->prepare("INSERT INTO users(email,password_hash,name,role,plan,status,notes) VALUES (?,?,?,'ADMIN',3,'ACTIVE','')");
                $stmt->execute([$email,password_hash($password,PASSWORD_DEFAULT),$name]);
                $db->commit();
            }catch(Throwable $ex){if($db->inTransaction())$db->rollBack();throw $ex;}
            // The database singleton remains authoritative even if the key cannot be deleted.
            if(is_file($keyFile)&&!is_link($keyFile))@unlink($keyFile);
            $_SESSION=[];session_destroy();$success=true;$locked=true;$error='';
        }finally{flock($lock,LOCK_UN);fclose($lock);}
    }catch(DomainException $ex){$error=$ex->getMessage();}
    catch(Throwable $ex){error_log('PriveHub setup: '.get_class($ex).' '.basename($ex->getFile()).':'.$ex->getLine());$error='Instalação não confirmada. Confira permissões do banco e do servidor. Nenhuma configuração existente será sobrescrita.';}
}
?><!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Instalar PriveHub</title><link rel="stylesheet" href="assets/style.css"></head><body class="gate"><main class="login-card setup-card"><div class="brand">PriveHub · Instalação</div>
<?php if($success):?><h1>Instalação concluída</h1><p>Banco, tabelas, armazenamento e administrador configurados. Remova install.php da hospedagem.</p><a class="button" href="admin.php">Abrir administração</a> <a class="button outline" href="index.php">Abrir site</a>
<?php elseif($locked):?><h1>PriveHub instalado</h1><p>O instalador está bloqueado. Remova install.php da hospedagem.</p><a class="button" href="admin.php">Entrar no painel</a>
<?php else:?><h1>Configure sua plataforma</h1><p>Crie o banco e o usuário MySQL no painel da hospedagem. O instalador configura as tabelas automaticamente.</p>
<h2>1. Verificação do servidor</h2><ul class="setup-checks"><?php foreach($checks as $label=>$ok):?><li><span class="<?=$ok?'setup-ok':'setup-fail'?>"><?=$ok?'OK':'Pendente'?></span> <?=e($label)?></li><?php endforeach;?></ul>
<?php if(!$hasKey):?><p class="notice">No gerenciador de arquivos da hospedagem, crie <code>setup.key</code> ao lado de app/ (fora da pasta pública) contendo somente uma chave aleatória de 32 a 256 caracteres. Restrinja o acesso ao arquivo. Recarregue esta página.</p><?php endif;?>
<?php if($error):?><p class="alert" role="alert"><?=e($error)?></p><?php endif;?>
<?php if($ready&&$hasKey):?><form method="post" autocomplete="off"><input type="hidden" name="csrf" value="<?=e($_SESSION['csrf'])?>"><label>Chave privada de instalação<input type="password" name="setup_key" required autocomplete="off"></label>
<h2>2. Banco de dados</h2><?php if($existing):?><p class="muted">Configuração privada já existente. A conexão registrada será reutilizada sem sobrescrever o arquivo.</p><?php else:?><div class="setup-grid"><label>Servidor MySQL<input name="db_host" value="localhost" required></label><label>Porta<input type="number" name="db_port" value="3306" min="1" max="65535" required></label></div><label>Nome do banco<input name="db_name" required></label><label>Usuário do banco<input name="db_user" required></label><label>Senha do banco<input type="password" name="db_password" autocomplete="new-password"></label><label>Fuso horário<select name="timezone"><?php foreach(DateTimeZone::listIdentifiers() as $zone):?><option value="<?=e($zone)?>" <?=$zone==='America/Bahia'?'selected':''?>><?=e($zone)?></option><?php endforeach;?></select></label><?php endif;?>
<h2>3. Conta administrativa</h2><label>Nome<input name="admin_name" required maxlength="120"></label><label>E-mail<input type="email" name="admin_email" required autocomplete="username"></label><label>Senha (12 a 72 bytes)<input type="password" name="admin_password" minlength="12" required autocomplete="new-password"></label><label>Confirmar senha<input type="password" name="admin_confirm" minlength="12" required autocomplete="new-password"></label><button>Instalar PriveHub</button></form><?php endif;endif;?></main></body></html>
