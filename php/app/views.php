<?php
declare(strict_types=1);
function page_start(string $title,?array $s=null,string $class=''): void {
    $style='';
    if($s){
        $bg=preg_match('/^#[0-9a-f]{6}$/iD',$s['background'])?$s['background']:'#111116';
        $surface=preg_match('/^#[0-9a-f]{6}$/iD',$s['surface'])?$s['surface']:'#202027';
        $accent=preg_match('/^#[0-9a-f]{6}$/iD',$s['accent'])?$s['accent']:'#d66a96';
        $lum=function(string $c):float{$a=[];for($i=1;$i<=5;$i+=2){$v=hexdec(substr($c,$i,2))/255;$a[]=$v<=.04045?$v/12.92:(($v+.055)/1.055)**2.4;}return .2126*$a[0]+.7152*$a[1]+.0722*$a[2];};
        $style='--bg:'.$bg.';--surface:'.$surface.';--accent:'.$accent.';--text:'.($lum($bg)<.179?'#fff':'#15121a').';--ink:'.($lum($accent)<.179?'#fff':'#15121a').';';
    }
    ?><!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title><?=h($title)?></title><link rel="stylesheet" href="assets/style.css"><script src="assets/app.js" defer></script></head><body class="<?=h($class)?>" style="<?=h($style)?>"><?php
}
function page_end(): void {?></body></html><?php}
function login_view(string $role,array $s,string $error=''): void {
    $admin=$role==='ADMIN';page_start($admin?'PriveHub Admin':$s['brand'],$admin?null:$s,'gate');
    ?><main class="login-card"><div class="brand"><?=h($admin?'PriveHub Admin':$s['brand'])?></div><h1><?=h($admin?'Painel administrativo':$s['profile'])?></h1><p><?=h($admin?'Acesso exclusivo da administração.':$s['subtitle'])?></p><?php if(!$admin):?><p><?=h($s['login_message'])?></p><?php endif;?><?php if($error):?><p class="alert"><?=h($error)?></p><?php endif;?><form method="post"><?=csrf_field()?><input type="hidden" name="action" value="login"><label>E-mail<input name="email" type="email" autocomplete="username" required></label><label>Senha<input name="password" type="password" autocomplete="current-password" required></label><?php if(!$admin):?><label class="inline"><input type="checkbox" name="adult" value="1" required> Confirmo que tenho 18 anos ou mais.</label><?php endif;?><button>Entrar</button></form><?php if(!$admin):?><p><?=h($s['recovery'])?></p><?php contacts($s);endif;?></main><?php page_end();
}
function contacts(array $s): void {
    $links=['Assistência'=>public_contact_url($s['help_url']),'Contato'=>public_contact_url($s['contact_url']),'Renovação'=>public_contact_url($s['renewal_url'])];
    if(filter_var($s['support_email'],FILTER_VALIDATE_EMAIL)&&!preg_match('/[\r\n]/',$s['support_email']))$links['E-mail']='mailto:'.$s['support_email'];
    if(preg_match('/^[0-9]{8,15}$/D',$s['whatsapp']))$links['WhatsApp']='https://wa.me/'.$s['whatsapp'];
    ?><div class="contact-links"><?php foreach($links as $label=>$url):if($url!==''):?><a class="outline button" href="<?=h($url)?>" target="_blank" rel="noopener noreferrer external"><?=h($label)?></a><?php endif;endforeach;?></div><?php if($s['support_hours']!==''):?><p><?=h($s['support_hours'])?></p><?php endif;
}
function logout_form(): void {?><form method="post" class="inline-form"><?=csrf_field()?><input type="hidden" name="action" value="logout"><button class="outline">Sair</button></form><?php}
function plan_select(int $selected=1): void {?><select name="plan"><?php for($p=1;$p<=3;$p++):?><option value="<?=$p?>" <?=$p===$selected?'selected':''?>><?=h(plan_name($p))?></option><?php endfor;?></select><?php}
function action_fields(string $action,?int $id=null,?int $revision=null): void {
    echo csrf_field().'<input type="hidden" name="action" value="'.h($action).'">';
    if($id!==null)echo '<input type="hidden" name="id" value="'.$id.'">';
    if($revision!==null)echo '<input type="hidden" name="revision" value="'.$revision.'">';
}
function chat_box(array $live,bool $admin=false): void {
    ?><section class="card chat" data-chat data-live="<?=h($live['id'])?>" data-admin="<?=$admin?'1':'0'?>" data-csrf="<?=h(csrf())?>"><div class="section-title"><h3>Chat ao vivo</h3><span class="pill">Mensagens</span></div><div class="messages" data-messages aria-live="polite"></div><p class="muted" data-chat-status role="status"></p><form data-chat-form class="compose"><input name="message" maxlength="500" placeholder="Escreva uma mensagem..." aria-label="Mensagem" required><button>Enviar</button></form><?php if($admin):?><div data-muted></div><?php endif;?></section><?php
}
function media_view(array $m): void {
    $url=media_url((int)$m['id']);
    if(str_starts_with($m['mime'],'image/')){?><a href="<?=h($url)?>" data-photo class="media-image"><img src="<?=h($url)?>" loading="lazy" alt="<?=h($m['original_name'])?>"></a><?php}
    else{?><video controls playsinline preload="metadata" src="<?=h($url)?>" aria-label="<?=h($m['original_name'])?>"></video><?php}
}
function message_view(string $message): void {if($message!=='')echo '<p class="notice" role="status">'.h($message).'</p>';}
