<?php
declare(strict_types=1);
$edit=isset($_GET['id'])?one('SELECT * FROM posts WHERE id=?',[(int)$_GET['id']]):null;
$q=is_string($_GET['q']??null)?substr($_GET['q'],0,100):'';
$status=is_string($_GET['status']??null)?$_GET['status']:'';
$level=(int)($_GET['level']??0);
$kind=is_string($_GET['kind']??null)?$_GET['kind']:'';
$filter='(p.title LIKE ? OR p.caption LIKE ?)';$args=['%'.$q.'%','%'.$q.'%'];
if(in_array($status,['DRAFT','PUBLISHED','ARCHIVED'],true)){$filter.=' AND p.status=?';$args[]=$status;}
if(in_array($level,[1,2,3],true)){$filter.=' AND p.plan=?';$args[]=$level;}
if(in_array($kind,['PHOTO','VIDEO'],true)){$filter.=' AND p.kind=?';$args[]=$kind;}
$n=max(1,min(1000000,(int)($_GET['p']??1)));$offset=($n-1)*24;
$rows=all("SELECT p.*, (SELECT COUNT(*) FROM media m WHERE m.post_id=p.id AND m.purpose='POST') AS items,(SELECT id FROM media m WHERE m.post_id=p.id AND m.purpose='POST' AND m.mime LIKE 'image/%' ORDER BY id LIMIT 1) AS cover FROM posts p WHERE ".$filter." ORDER BY p.plan,p.id DESC LIMIT 25 OFFSET ".$offset,$args);
$counts=all("SELECT plan,COUNT(*) AS total FROM posts GROUP BY plan");
$totals=[1=>0,2=>0,3=>0];foreach($counts as $row)$totals[(int)$row['plan']]=(int)$row['total'];
$filters=['page'=>'posts','q'=>$q,'status'=>$status,'level'=>$level,'kind'=>$kind];
$labels=['DRAFT'=>'Rascunho','PUBLISHED'=>'Publicado','ARCHIVED'=>'Arquivado'];
?>
<div class="album-toolbar">
  <p class="muted">Crie álbuns, organize as mídias por plano e publique quando estiver tudo pronto.</p>
  <a class="button" href="?page=posts#album-editor">+ Novo álbum</a>
</div>
<div class="album-levels">
<?php for($i=1;$i<=3;$i++):?><a class="card album-level <?=($level===$i?'selected':'')?>" href="?<?=h(http_build_query(array_merge($filters,['level'=>$i])))?>"><span class="level-mark level-<?=$i?>"><?=h(plan_name($i))?></span><strong><?=h($totals[$i])?></strong><span class="muted">álbuns</span></a><?php endfor;?>
</div>
<section class="card">
<form method="get" class="album-filters"><input type="hidden" name="page" value="posts"><label>Buscar<input name="q" placeholder="Nome do álbum" value="<?=h($q)?>"></label><label>Plano<select name="level"><option value="0">Todos os planos</option><?php for($i=1;$i<=3;$i++):?><option value="<?=$i?>" <?=$level===$i?'selected':''?>><?=h(plan_name($i))?></option><?php endfor;?></select></label><label>Tipo<select name="kind"><option value="">Todos</option><option value="PHOTO" <?=$kind==='PHOTO'?'selected':''?>>Fotos</option><option value="VIDEO" <?=$kind==='VIDEO'?'selected':''?>>Vídeos</option></select></label><label>Situação<select name="status"><option value="">Todas</option><?php foreach($labels as $key=>$label):?><option value="<?=$key?>" <?=$status===$key?'selected':''?>><?=h($label)?></option><?php endforeach;?></select></label><button class="outline">Filtrar</button><a class="button outline" href="?page=posts">Limpar</a></form>
<div class="album-grid">
<?php foreach(array_slice($rows,0,24) as $p):?><a class="album-tile <?=($edit&&(int)$edit['id']===(int)$p['id']?'selected':'')?>" href="?page=posts&id=<?=h($p['id'])?>#album-editor"><?php if($p['cover']):?><img src="<?=h(media_url((int)$p['cover']))?>" alt="" loading="lazy"><?php else:?><div class="album-icon"><?=$p['kind']==='PHOTO'?'▧':'▶'?></div><?php endif;?><div class="album-tile-info"><strong><?=h($p['title'])?></strong><span class="level-mark level-<?=h($p['plan'])?>"><?=h(plan_name((int)$p['plan']))?></span><small><?=h($p['items'])?> <?=$p['kind']==='PHOTO'?'fotos':'vídeos'?> · <?=h($labels[$p['status']])?></small></div></a><?php endforeach;?>
</div><?php if(!$rows):?><p class="muted">Nenhum álbum nesta seleção.</p><?php endif;?>
<div class="pagination"><?php if($n>1):?><a class="button outline" href="?<?=h(http_build_query(array_merge($filters,['p'=>$n-1])))?>">Anterior</a><?php endif;if(count($rows)>24):?><a class="button outline" href="?<?=h(http_build_query(array_merge($filters,['p'=>$n+1])))?>">Mais álbuns</a><?php endif;?></div>
</section>
<section class="card" id="album-editor"><h2><?=$edit?'Editar álbum: '.h($edit['title']):'Criar álbum'?></h2>
<form method="post" data-album-settings>
<?php action_fields($edit?'post_update':'post_create',$edit?(int)$edit['id']:null,$edit?(int)$edit['revision']:null);?>
<div class="album-form-grid"><label>Nome do álbum<input name="title" maxlength="120" required value="<?=h($edit['title']??'')?>"></label><?php if(!$edit):?><label>Tipo de álbum<select name="kind"><option value="PHOTO">Fotos</option><option value="VIDEO">Vídeos</option></select></label><?php else:?><label>Tipo<input value="<?=$edit['kind']==='PHOTO'?'Fotos':'Vídeos'?>" readonly></label><?php endif;?><label>Plano mínimo<?php plan_select((int)($edit['plan']??1));?></label><?php if($edit):?><label>Situação<select name="status"><?php foreach($labels as $key=>$label):?><option value="<?=$key?>" <?=$edit['status']===$key?'selected':''?>><?=h($label)?></option><?php endforeach;?></select></label><?php endif;?></div>
<label>Descrição<textarea name="caption" maxlength="2000"><?=h($edit['caption']??'')?></textarea></label>
<p class="muted">Básico: todos os assinantes ativos. Premium: Premium e VIP. VIP: somente VIP. Rascunhos e arquivados ficam ocultos.</p><div class="actions"><button><?=$edit?'Salvar alterações':'Criar álbum e enviar mídias'?></button><?php if($edit):?><a class="button outline" href="?page=posts#album-editor">Novo álbum</a><?php endif;?></div></form>
<?php if($edit):
$id=(int)$edit['id'];$rev=(int)$edit['revision'];$draft=$edit['status']==='DRAFT';
$total=(int)one("SELECT COUNT(*) n FROM media WHERE post_id=? AND purpose='POST'",[$id])['n'];
$mp=max(1,min(max(1,(int)ceil($total/36)),(int)($_GET['mp']??1)));$mo=($mp-1)*36;
$items=all("SELECT * FROM media WHERE post_id=? AND purpose='POST' ORDER BY id DESC LIMIT 36 OFFSET ".$mo,[$id]);
$targets=$draft?all("SELECT id,title,plan FROM posts WHERE id<>? AND status='DRAFT' AND kind=? ORDER BY plan,title,id",[$id,$edit['kind']]):[];
?>
<div class="section-title"><h2>Mídias do álbum</h2><span class="pill"><?=h($total)?> arquivos</span></div>
<?php if($draft):?>
<form method="post" enctype="multipart/form-data" data-album-upload data-album="<?=h($id)?>" data-revision="<?=h($rev)?>" data-csrf="<?=h(csrf())?>">
<?php action_fields('post_upload',$id,$rev);?>
<label class="album-drop" data-drop><span class="upload-symbol">↑</span><strong>Arraste suas mídias ou clique para selecionar</strong><span>Selecione várias fotos ou vídeos. O envio será feito arquivo por arquivo.</span><input type="file" name="file" accept="<?=$edit['kind']==='PHOTO'?'image/jpeg,image/png,image/webp':'video/mp4,video/webm,video/ogg'?>" required data-upload-input></label>
<div data-queue class="upload-queue" hidden></div>
<div class="actions"><button data-upload-button>Enviar mídias</button><button type="button" data-clear-upload class="outline" hidden>Limpar seleção</button><a data-refresh-album class="button outline" href="?page=posts&id=<?=$id?>#album-editor" hidden>Atualizar álbum</a></div>
<p data-upload-status class="muted" role="status" aria-live="polite">Sem limite fixo no PriveHub; a hospedagem define o tamanho suportado.</p>
</form>
<?php else:?><p class="notice">Para acrescentar, mover ou remover mídias, salve este álbum como rascunho primeiro. Ele ficará oculto enquanto você edita.</p><?php endif;?>
<div class="album-media-grid"><?php foreach($items as $m):?><article class="media-tile"><?php if(str_starts_with($m['mime'],'image/')):?><a href="<?=h(media_url((int)$m['id']))?>" target="_blank" rel="noopener"><img src="<?=h(media_url((int)$m['id']))?>" alt="<?=h($m['original_name'])?>" loading="lazy"></a><?php else:?><a class="album-icon" href="<?=h(media_url((int)$m['id']))?>" target="_blank" rel="noopener">▶</a><?php endif;?><div class="media-tile-info"><strong title="<?=h($m['original_name'])?>"><?=h($m['original_name'])?></strong><small><?=h(round((int)$m['size_bytes']/1048576,2))?> MiB</small>
<?php if($draft):?><details><summary>Organizar arquivo</summary><?php if($targets):?><form method="post" data-confirm="Mover para o álbum selecionado? O arquivo passará a seguir o plano desse álbum quando for publicado."><?php action_fields('post_move_media',$id,$rev);?><input type="hidden" name="media_id" value="<?=h($m['id'])?>"><label>Mover para<select name="target_id" required><option value="">Escolher álbum</option><?php foreach($targets as $t):?><option value="<?=h($t['id'])?>"><?=h(plan_name((int)$t['plan']).' · '.$t['title'])?></option><?php endforeach;?></select></label><button class="outline">Mover</button></form><?php endif;?><form method="post" data-confirm="Remover definitivamente esta mídia?"><?php action_fields('post_remove_media',$id,$rev);?><input type="hidden" name="media_id" value="<?=h($m['id'])?>"><button class="danger">Remover</button></form></details><?php endif;?>
</div></article><?php endforeach;?></div>
<?php if(!$total):?><p class="muted">Este álbum está vazio. Selecione os arquivos acima.</p><?php endif;?>
<div class="pagination"><?php if($mp>1):?><a class="button outline" href="?page=posts&id=<?=$id?>&mp=<?=$mp-1?>#album-editor">Anterior</a><?php endif;if($mo+36<$total):?><a class="button outline" href="?page=posts&id=<?=$id?>&mp=<?=$mp+1?>#album-editor">Mais mídias</a><?php endif;?></div>
<?php endif;?></section>
