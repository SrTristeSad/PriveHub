<?php
declare(strict_types=1);
require dirname(__DIR__).'/app/bootstrap.php';
require dirname(__DIR__).'/app/views.php';
require_installed();
$s=settings();$error='';
if($_SERVER['REQUEST_METHOD']==='POST'){
    verify_csrf();
    if(($_POST['action']??'')==='logout')logout();
    if(($_POST['action']??'')==='login'&&login('MEMBER'))redirect('index.php');
    $error='E-mail, senha ou acesso inválido. Confira a confirmação de maioridade e aguarde se excedeu o limite de tentativas.';
}
$u=current_user();
if(!$u||$u['role']!=='MEMBER'){login_view('MEMBER',$s,$error);exit;}
$page=is_string($_GET['page']??null)?$_GET['page']:'home';if(!in_array($page,['home','photos','videos','account','post','live'],true))$page='home';
$l=current_live();if($l&&(int)$u['plan']<(int)$l['plan'])$l=null;
$phase=$l?live_phase($l):'HIDDEN';
if($page==='live'&&!$l)redirect('index.php');
$post=null;
if($page==='post'){
    try{$id=integer($_GET['id']??0);}catch(DomainException $e){abort_request(404,'Publicação indisponível.');}
    $post=one("SELECT * FROM posts WHERE id=? AND status='PUBLISHED' AND plan<=?",[$id,$u['plan']]);
    if(!$post)abort_request(404,'Publicação indisponível.');
}
page_start($s['brand'],$s);
?><header class="header"><div class="wrap top"><a class="brand" href="index.php"><?=h($s['brand'])?></a><nav class="nav" aria-label="Navegação"><?php foreach(['home'=>'Início','photos'=>'Fotos','videos'=>'Vídeos'] as $key=>$label):?><a href="?page=<?=$key?>" class="<?=$page===$key?'active':''?>"><?=h($label)?></a><?php endforeach;?><a data-live-nav href="?page=live" <?=$l?'':'hidden'?> class="<?=$page==='live'?'active':''?>"><?=($phase==='LIVE'?'● ':'')?>Ao vivo</a><a href="?page=account" class="<?=$page==='account'?'active':''?>">Conta</a></nav><span class="pill"><?=h(plan_name((int)$u['plan']))?></span></div></header>
<main class="wrap" data-member data-live-id="<?=h($l['id']??'')?>" data-live-phase="<?=h($phase)?>" data-page="<?=h($page)?>">
<?php if(in_array($page,['home','photos','videos'],true)):?>
<section class="card profile"><div class="banner"><?php if($s['banner']!==''):?><img src="media.php?id=<?=h($s['banner'])?>" alt=""><?php endif;?></div><div class="profile-body"><div class="avatar"><?php if($s['avatar']!==''):?><img src="media.php?id=<?=h($s['avatar'])?>" alt=""><?php else:?><?=h(strtoupper(substr($s['profile'],0,1)))?><?php endif;?></div><h1><?=h($s['profile'])?></h1><span class="muted"><?=h($s['handle'])?></span><p class="muted"><?=h($s['subtitle'])?></p><p><?=nl2br(h($s['bio']))?></p><span class="pill">Assinatura ativa · <?=h(plan_name((int)$u['plan']))?></span></div></section>
<?php
$filter="status='PUBLISHED' AND plan<=?";$args=[$u['plan']];
if($page==='photos')$filter.=" AND kind='PHOTO'";if($page==='videos')$filter.=" AND kind='VIDEO'";
$q=is_string($_GET['q']??null)?substr($_GET['q'],0,100):'';if($q!==''){$filter.=" AND (title LIKE ? OR caption LIKE ?)";$args[]='%'.$q.'%';$args[]='%'.$q.'%';}
$n=max(1,min(10000,(int)($_GET['p']??1)));$offset=($n-1)*24;
$posts=all("SELECT p.*, (SELECT id FROM media m WHERE m.post_id=p.id AND m.purpose='POST' AND m.mime LIKE 'image/%' ORDER BY m.id LIMIT 1) AS cover, (SELECT COUNT(*) FROM media m WHERE m.post_id=p.id AND m.purpose='POST') AS items FROM posts p WHERE ".$filter." ORDER BY published_at DESC,id DESC LIMIT 25 OFFSET ".$offset,$args);
?>
<div class="section-title"><h2><?=h(['home'=>'Publicações','photos'=>'Álbuns de fotos','videos'=>'Álbuns de vídeos'][$page])?></h2></div>
<form class="search" method="get"><input type="hidden" name="page" value="<?=h($page)?>"><input name="q" value="<?=h($q)?>" placeholder="Buscar álbuns" aria-label="Buscar"><button class="outline">Buscar</button></form>
<div class="<?=$page==='home'?'feed':'catalog'?>"><?php foreach(array_slice($posts,0,24) as $p):?><article class="card post-card"><div class="post-meta"><strong><?=h($s['profile'])?></strong><span><?=h(local_date($p['published_at']))?></span></div><a class="post-link" href="?page=post&id=<?=h($p['id'])?>"><?php if($p['cover']):?><img class="cover" src="<?=h(media_url((int)$p['cover']))?>" alt="<?=h($p['title'])?>" loading="lazy"><?php else:?><div class="video-placeholder">▶<small>Vídeo exclusivo</small></div><?php endif;?><div class="post-body"><h3><?=h($p['title'])?></h3><p><?=nl2br(h($p['caption']))?></p><small class="muted"><?=h($p['items'])?> <?=($p['kind']==='PHOTO'?'fotos':'vídeos')?></small></div></a></article><?php endforeach;if(!$posts):?><p class="card muted">Nenhuma publicação disponível.</p><?php endif;?></div>
<div class="pagination"><?php if($n>1):?><a class="button outline" href="?<?=h(http_build_query(['page'=>$page,'q'=>$q,'p'=>$n-1]))?>">Anterior</a><?php endif;if(count($posts)>24):?><a class="button outline" href="?<?=h(http_build_query(['page'=>$page,'q'=>$q,'p'=>$n+1]))?>">Mais publicações</a><?php endif;?></div>
<?php elseif($page==='post'):
$albumTotal=(int)one("SELECT COUNT(*) n FROM media WHERE post_id=? AND purpose='POST'",[$post['id']])['n'];
$albumPage=max(1,min(max(1,(int)ceil($albumTotal/48)),(int)($_GET['mp']??1)));$albumOffset=($albumPage-1)*48;
?>
<a class="button outline" href="index.php">← Voltar ao feed</a><section class="card"><h1><?=h($post['title'])?></h1><p><?=nl2br(h($post['caption']))?></p><div class="<?=$post['kind']==='PHOTO'?'gallery':'video-list'?>"><?php foreach(all("SELECT * FROM media WHERE post_id=? AND purpose='POST' ORDER BY id LIMIT 48 OFFSET ".$albumOffset,[$post['id']]) as $m)media_view($m);?></div><div class="pagination"><?php if($albumPage>1):?><a class="button outline" href="?page=post&id=<?=h($post['id'])?>&mp=<?=$albumPage-1?>">Anterior</a><?php endif;if($albumOffset+48<$albumTotal):?><a class="button outline" href="?page=post&id=<?=h($post['id'])?>&mp=<?=$albumPage+1?>">Mais mídias</a><?php endif;?></div></section><dialog id="photo-view" class="photo-dialog"><div class="dialog-top"><button data-photo-prev>Anterior</button><button data-photo-next>Próxima</button><button data-photo-zoom>Zoom</button><button data-photo-close>Fechar</button></div><img alt="Foto ampliada"></dialog>
<?php elseif($page==='account'):?>
<section class="card"><h1>Minha conta</h1><dl class="details"><dt>Nome</dt><dd><?=h($u['name'])?></dd><dt>E-mail</dt><dd><?=h($u['email'])?></dd><dt>Plano</dt><dd><?=h(plan_name((int)$u['plan']))?></dd><dt>Validade</dt><dd><?=h($u['expires_on'])?></dd></dl><?php logout_form();?></section><section class="card"><h2>Assistência</h2><?php contacts($s);?></section>
<?php elseif($page==='live'):?>
<section class="card"><span class="pill"><?=($phase==='LIVE'?'● AO VIVO':'AGENDADA')?></span><h1><?=h($l['title'])?></h1><p><?=nl2br(h($l['description']))?></p><p class="muted"><?=h(local_date($l['starts_at']))?> — <?=h(local_date($l['ends_at']))?></p><?php if($phase==='LIVE'):try{$url=playback($l);?><div class="live-video"><iframe src="<?=h($url)?>" title="Transmissão ao vivo" allow="autoplay; fullscreen; encrypted-media" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div><p><a class="button outline" href="?page=live">Reconectar player</a></p><?php if($l['provider']==='SVP'):?><p class="muted">O provedor pode solicitar uma credencial individual.</p><?php endif;}catch(DomainException $e){message_view($e->getMessage());}else:?><p class="notice">A transmissão começará no horário informado, após confirmação da criadora.</p><?php endif;?></section><?php if($phase==='LIVE')chat_box($l);?>
<?php endif;?></main><footer class="wrap muted"><?=h($s['footer'])?></footer><?php page_end();
