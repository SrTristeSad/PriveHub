<?php
declare(strict_types=1);
ini_set('display_errors','0');
error_reporting(E_ALL);

function abort_request(int $code,string $message): never {
    if(PHP_SAPI==='cli'){fwrite(STDERR,$message.PHP_EOL);exit(1);}
    http_response_code($code);
    header('Content-Type: text/plain; charset=utf-8');
    exit($message);
}
set_exception_handler(function(Throwable $e): void {
    error_log('PriveHub: '.get_class($e).' at '.basename($e->getFile()).':'.$e->getLine());
    abort_request(500,'Não foi possível concluir a operação. Consulte o log do servidor.');
});
$configPath = dirname(__DIR__).'/config.php';
if(PHP_SAPI!=='cli'){
    $webRoot=realpath($_SERVER['DOCUMENT_ROOT']??'');$privateRoot=realpath(dirname(__DIR__));
    if(!$webRoot||!$privateRoot||$privateRoot===$webRoot||str_starts_with($privateRoot,$webRoot.DIRECTORY_SEPARATOR))abort_request(503,'Configure a raiz web para php/public; app e config.php devem ficar fora dela.');
}
if (!is_file($configPath)) abort_request(503,'Copie config.example.php para config.php e configure a instalação.');
$cfg = require $configPath;
if (!is_array($cfg)) abort_request(503,'Configuração inválida.');
date_default_timezone_set($cfg['timezone'] ?? 'America/Bahia');
if (PHP_SAPI !== 'cli') {
    if (($cfg['require_https'] ?? true) && (!isset($_SERVER['HTTPS']) || $_SERVER['HTTPS']==='off')) abort_request(403,'Use HTTPS. Configure o servidor para informar HTTPS ao PHP.');
    header('X-Content-Type-Options: nosniff');
    header('X-Frame-Options: DENY');
    header('Referrer-Policy: no-referrer');
    header('Permissions-Policy: camera=(), microphone=(), geolocation=()');
    header("Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; media-src 'self'; frame-src https://iframe.dacast.com https://www.webvideocore.net https://www.streamingvideoprovider.com; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'");
    header('Cache-Control: private, no-store, max-age=0');
    header('Cross-Origin-Resource-Policy: same-origin');
    header('X-Permitted-Cross-Domain-Policies: none');
    if($cfg['require_https']??true)header('Strict-Transport-Security: max-age=31536000');
    ini_set('session.use_strict_mode','1');
    ini_set('session.use_only_cookies','1');
    session_name('privehub_php');
    session_set_cookie_params(['lifetime'=>0,'path'=>'/','secure'=>(bool)($cfg['require_https']??true),'httponly'=>true,'samesite'=>'Lax']);
    session_start();
}
function db(): PDO {
    static $db;
    if (!$db) {
        global $cfg;
        $db=new PDO($cfg['dsn'],$cfg['db_user'],$cfg['db_password'],[
            PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES=>false,
        ]);
        $db->exec("SET time_zone = '+00:00'");
    }
    return $db;
}
function query(string $sql,array $args=[]): PDOStatement {
    $s=db()->prepare($sql);$s->execute($args);return $s;
}
function one(string $sql,array $args=[]): ?array { $r=query($sql,$args)->fetch();return $r===false?null:$r; }
function all(string $sql,array $args=[]): array { return query($sql,$args)->fetchAll(); }
function atomic(callable $callback): mixed {
    $d=db();$d->beginTransaction();
    try{$result=$callback();$d->commit();return $result;}
    catch(Throwable $e){if($d->inTransaction())$d->rollBack();throw $e;}
}
function h(mixed $s): string {return htmlspecialchars((string)$s,ENT_QUOTES|ENT_SUBSTITUTE,'UTF-8');}
function text_value(mixed $s,int $max,bool $required=false): string {
    if(!is_string($s))throw new DomainException('Campo inválido.');
    $s=trim($s);
    if(strlen($s)>$max||($required&&$s==='')||!preg_match('//u',$s))throw new DomainException('Confira o tamanho dos campos.');
    return $s;
}
function email_value(mixed $s): string {
    $s=strtolower(text_value($s,254,true));
    if(!filter_var($s,FILTER_VALIDATE_EMAIL))throw new DomainException('E-mail inválido.');
    return $s;
}
function password_value(mixed $s): string {
    if(!is_string($s)||strlen($s)<12||strlen($s)>72||str_contains($s,"\0"))throw new DomainException('Senha de 12 a 72 bytes.');
    return $s;
}
function integer(mixed $v,int $min=1,int $max=PHP_INT_MAX): int {
    $n=filter_var($v,FILTER_VALIDATE_INT,['options'=>['min_range'=>$min,'max_range'=>$max]]);
    if($n===false)throw new DomainException('Número inválido.');
    return $n;
}
function choice(mixed $v,array $valid): string {
    if(!is_string($v)||!in_array($v,$valid,true))throw new DomainException('Opção inválida.');return $v;
}
function date_value(mixed $v): string {
    $v=text_value($v,10,true);$d=DateTimeImmutable::createFromFormat('!Y-m-d',$v);
    if(!$d||$d->format('Y-m-d')!==$v)throw new DomainException('Data inválida.');return $v;
}
function utc_now(): string {return gmdate('Y-m-d H:i:s');}
function local_to_utc(mixed $v): string {
    $v=text_value($v,16,true);$d=DateTimeImmutable::createFromFormat('!Y-m-d\TH:i',$v);
    if(!$d||$d->format('Y-m-d\TH:i')!==$v)throw new DomainException('Horário inválido.');
    return $d->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
}
function local_date(?string $v,bool $input=false): string {
    if(!$v)return '';
    return (new DateTimeImmutable($v,new DateTimeZone('UTC')))->setTimezone(new DateTimeZone(date_default_timezone_get()))->format($input?'Y-m-d\TH:i':'d/m/Y H:i');
}
function csrf(): string {return $_SESSION['csrf']??=bin2hex(random_bytes(32));}
function csrf_field(): string {return '<input type="hidden" name="csrf" value="'.h(csrf()).'">';}
function verify_csrf(): void {
    if(($_SERVER['HTTP_SEC_FETCH_SITE']??'')==='cross-site')abort_request(403,'Solicitação externa recusada.');
    if($_SERVER['REQUEST_METHOD']!=='POST'||!is_string($_POST['csrf']??null)||!hash_equals(csrf(),$_POST['csrf']))abort_request(403,'Solicitação inválida.');
}
function redirect(string $url): never {header('Location: '.$url, true,303);exit;}
function flash(string $text): void {$_SESSION['flash']=$text;}
function take_flash(): string {$f=$_SESSION['flash']??'';unset($_SESSION['flash']);return $f;}
function require_installed(): void {try{if(!one('SELECT id FROM installation WHERE id=1'))abort_request(503,'Execute install.php para configurar.');}catch(PDOException $e){if($e->getCode()==='42S02')abort_request(503,'Execute install.php para configurar.');throw $e;}}
function eligible(array $u): bool {
    return $u['status']==='ACTIVE'&&($u['role']==='ADMIN'||($u['role']==='MEMBER'&&in_array((int)$u['plan'],[1,2,3],true)&&$u['expires_on']!==null&&$u['expires_on']>=date('Y-m-d')));
}
function current_user(): ?array {
    if(!isset($_SESSION['uid'],$_SESSION['auth_version'],$_SESSION['issued'])||time()-(int)$_SESSION['issued']>21600)return null;
    $u=one('SELECT * FROM users WHERE id=?',[(int)$_SESSION['uid']]);
    return $u&&eligible($u)&&(int)$u['auth_version']===(int)$_SESSION['auth_version']?$u:null;
}
function require_user(string $role): array {
    $u=current_user();if(!$u||$u['role']!==$role)abort_request(403,'Acesso não autorizado.');return $u;
}
function auth_bucket(string $key): bool {
    return atomic(function()use($key){
        query('INSERT IGNORE INTO auth_limits(bucket,attempts,expires_at) VALUES (?,0,UTC_TIMESTAMP()+INTERVAL 10 MINUTE)',[$key]);
        $r=one('SELECT attempts,expires_at FROM auth_limits WHERE bucket=? FOR UPDATE',[$key]);
        if($r['expires_at']<=utc_now()){query('UPDATE auth_limits SET attempts=1,expires_at=UTC_TIMESTAMP()+INTERVAL 10 MINUTE WHERE bucket=?',[$key]);return true;}
        if((int)$r['attempts']>=8)return false;
        query('UPDATE auth_limits SET attempts=attempts+1 WHERE bucket=?',[$key]);return true;
    });
}
function login(string $role): bool {
    $email=strtolower(trim(is_string($_POST['email']??null)?$_POST['email']:''));
    $pass=$_POST['password']??null;
    if(strlen($email)>254||!is_string($pass)||strlen($pass)>72||str_contains($pass,"\0"))return false;
    $ip=$_SERVER['REMOTE_ADDR']??'unknown';
    if(random_int(1,100)===1)query('DELETE FROM auth_limits WHERE expires_at<UTC_TIMESTAMP()');
    if(!auth_bucket(hash('sha256','ip:'.$ip))||!auth_bucket(hash('sha256','account:'.$email)))return false;
    $u=one('SELECT * FROM users WHERE email=? AND role=?',[$email,$role]);
    $hash=$u['password_hash']??'$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2uheWG/igi.';
    $valid=password_verify($pass,$hash);
    if(!$u||!$valid||!eligible($u)||($role==='MEMBER'&&($_POST['adult']??'')!=='1'))return false;
    session_regenerate_id(true);$_SESSION=['uid'=>(int)$u['id'],'auth_version'=>(int)$u['auth_version'],'issued'=>time(),'csrf'=>bin2hex(random_bytes(32))];
    return true;
}
function logout(string $target='index.php'): never {verify_csrf();$_SESSION=[];$p=session_get_cookie_params();setcookie(session_name(),'', ['expires'=>time()-3600,'path'=>$p['path'],'domain'=>$p['domain'],'secure'=>$p['secure'],'httponly'=>true,'samesite'=>'Lax']);session_destroy();redirect($target);}
function settings(): array {
    $defaults=['brand'=>'PriveHub','subtitle'=>'Seu espaço exclusivo','profile'=>'Studio Prive','handle'=>'@studioprive','bio'=>'Um espaço reservado para você.','login_message'=>'Entre para acessar seu conteúdo.','footer'=>'Conteúdo exclusivo','accent'=>'#d66a96','background'=>'#111116','surface'=>'#202027','support_email'=>'','whatsapp'=>'','contact_url'=>'','help_url'=>'','renewal_url'=>'','support_hours'=>'','recovery'=>'Entre em contato com o suporte para recuperar o acesso.','avatar'=>'','banner'=>''];
    foreach(all('SELECT setting_key,setting_value FROM settings') as $r)if(array_key_exists($r['setting_key'],$defaults))$defaults[$r['setting_key']]=$r['setting_value'];
    return $defaults;
}
function put_setting(string $key,string $value): void {query('INSERT INTO settings(setting_key,setting_value) VALUES (?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)',[$key,$value]);}
function safe_https(mixed $v): string {
    $v=text_value($v,500);if($v==='')return '';
    // Reject ambiguous browser URL syntax, encoded controls, credentials and local hosts.
    if(preg_match('/[\x00-\x20\x7f\\\\]/',$v)||preg_match('/%(?:0[0-9a-f]|1[0-9a-f]|7f|5c)/i',$v))throw new DomainException('URL contém caracteres proibidos.');
    $p=parse_url($v);if(!$p)throw new DomainException('URL inválida.');$host=strtolower($p['host']??'');
    if(!filter_var($v,FILTER_VALIDATE_URL)||!$p||($p['scheme']??'')!=='https'||isset($p['user'])||isset($p['pass'])||isset($p['port'])&&$p['port']!==443||
       !preg_match('/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/D',$host)||
       preg_match('/\.(?:local|localhost|internal|test|invalid|example|onion)$/D',$host)||$host==='localhost')throw new DomainException('Informe uma URL HTTPS com domínio público válido.');
    return $v;
}
function public_contact_url(mixed $v): string {
    try{return safe_https($v);}catch(DomainException $e){return '';}
}
/** Session-bound capability: copied URLs are not usable in another session. */
function media_url(int $id): string {
    $base='media.php?id='.$id;
    if(!isset($_SESSION['uid']))return $base;
    $key=$_SESSION['media_key']??=bin2hex(random_bytes(32));
    return $base.'&sig='.hash_hmac('sha256','media:'.$id,$key);
}
function media_signature_valid(int $id,mixed $sig): bool {
    $key=$_SESSION['media_key']??null;
    return is_string($key)&&is_string($sig)&&preg_match('/^[a-f0-9]{64}$/D',$sig)===1&&hash_equals(hash_hmac('sha256','media:'.$id,$key),$sig);
}
function plan_name(int $p): string {return [1=>'Básico',2=>'Premium',3=>'VIP'][$p]??'Inválido';}
function storage_root(): string {
    global $cfg;
    $path=$cfg['storage']??'';
    if(!is_string($path)||!is_dir($path)||!is_writable($path))throw new DomainException('Crie uma pasta privada de armazenamento gravável.');
    $root=realpath($path);$web=realpath($_SERVER['DOCUMENT_ROOT']??dirname(__DIR__).'/public');
    if(!$root||!$web||$root===$web||str_starts_with($root,$web.DIRECTORY_SEPARATOR)||str_starts_with($web,$root.DIRECTORY_SEPARATOR))throw new DomainException('Armazenamento deve ficar fora da raiz pública.');
    return $root;
}
function file_path(string $key): string {
    if(!preg_match('/^[a-f0-9]{64}$/D',$key))throw new DomainException('Arquivo inválido.');
    return storage_root().DIRECTORY_SEPARATOR.$key;
}
function current_live(): ?array {
    return one("SELECT * FROM live_events WHERE status IN ('SCHEDULED','LIVE') AND ends_at>UTC_TIMESTAMP() ORDER BY id DESC LIMIT 1");
}
function live_phase(array $l): string {
    if($l['status']==='ENDED'||$l['ends_at']<=utc_now())return 'HIDDEN';
    return $l['status']==='LIVE'&&$l['starts_at']<=utc_now()?'LIVE':'SCHEDULED';
}
function authorized_live(array $u,int $id,bool $playing=true): array {
    $l=one('SELECT * FROM live_events WHERE id=?',[$id]);
    if(!$l||($u['role']==='MEMBER'&&(int)$u['plan']<(int)$l['plan'])||live_phase($l)==='HIDDEN'||($playing&&live_phase($l)!=='LIVE'))abort_request(403,'Live indisponível.');
    return $l;
}
function embed_valid(string $provider,string $url,string $content): bool {
    if($provider==='DACAST')return preg_match('~^https://iframe\.dacast\.com/live/([A-Za-z0-9_-]+)/([A-Za-z0-9_-]+)/?$~D',$url,$m)===1&&$content===$m[1].'-live-'.$m[2];
    return $provider==='SVP'&&preg_match('~^https://www\.(?:webvideocore\.net|streamingvideoprovider\.com)/share/[A-Za-z0-9_-]+/?$~D',$url)===1;
}
function playback(array $l): string {
    global $cfg;
    if(!(int)$l['protected_playback']||!embed_valid($l['provider'],$l['embed_url'],$l['content_id']))throw new DomainException('Proteção de reprodução não configurada.');
    if($l['provider']==='SVP')return $l['embed_url'];
    $key=$cfg['dacast_signing_key']??'';
    if(!$key)throw new DomainException('Chave de assinatura Dacast ausente.');
    $stamp=gmdate('YmdHis',min(strtotime($l['ends_at'].' UTC'),time()+120));
    return rtrim($l['embed_url'],'/').'/?uss_token=2.'.$stamp.'.'.md5($l['content_id'].':'.$key.':'.$stamp);
}
