<?php
declare(strict_types=1);
function chat_history(array $u,int $id): array {
    authorized_live($u,$id);
    $rows=all('SELECT id,user_id,display_name,role,message,created_at FROM chat_messages WHERE live_id=? AND deleted_at IS NULL ORDER BY id DESC LIMIT 100',[$id]);
    $rows=array_reverse($rows);
    if($u['role']==='MEMBER')foreach($rows as &$row)unset($row['user_id']);
    return $rows;
}
function chat_send(array $u,int $id,mixed $message): void {
    $message=text_value($message,500,true);
    atomic(function()use($u,$id,$message){
        $fresh=one('SELECT * FROM users WHERE id=? FOR UPDATE',[$u['id']]);
        if(!$fresh||!eligible($fresh)||(int)$fresh['auth_version']!==(int)$u['auth_version'])throw new DomainException('Acesso encerrado.');
        $l=one('SELECT * FROM live_events WHERE id=? FOR UPDATE',[$id]);
        if(!$l||live_phase($l)!=='LIVE'||($fresh['role']==='MEMBER'&&(int)$fresh['plan']<(int)$l['plan']))throw new DomainException('Live encerrada.');
        if($fresh['role']==='MEMBER'&&one('SELECT user_id FROM chat_mutes WHERE live_id=? AND user_id=?',[$id,$u['id']]))throw new DomainException('Você está silenciado.');
        $wait=$fresh['role']==='MEMBER'&&(int)$l['slow_mode']?15:3;
        if(one('SELECT id FROM chat_messages WHERE live_id=? AND user_id=? AND created_at>=UTC_TIMESTAMP(6)-INTERVAL '.$wait.' SECOND LIMIT 1',[$id,$u['id']]))throw new DomainException('Aguarde antes de enviar outra mensagem.');
        $name=$fresh['role']==='ADMIN'?settings()['profile']:(preg_split('/\s+/u',trim($fresh['name']))[0]??'Membro');
        $name=explode('@',$name)[0]?:'Membro';
        query('INSERT INTO chat_messages(live_id,user_id,display_name,role,message) VALUES (?,?,?,?,?)',[$id,$u['id'],$name,$u['role'],$message]);
    });
}
function chat_moderate(array $u,int $id,string $action,int $target): void {
    if($u['role']!=='ADMIN')abort_request(403,'Acesso não autorizado.');
    atomic(function()use($u,$id,$action,$target){
        // Keep lock ordering consistent with chat_send and member removal.
        if($action!=='delete'){
            $member=one("SELECT id FROM users WHERE id=? AND role='MEMBER' FOR UPDATE",[$target]);
            if(!$member)throw new DomainException('Membro inválido.');
        }
        $l=one('SELECT * FROM live_events WHERE id=? FOR UPDATE',[$id]);if(!$l||live_phase($l)!=='LIVE')throw new DomainException('Live indisponível.');
        if($action==='delete')query("UPDATE chat_messages SET deleted_at=UTC_TIMESTAMP() WHERE id=? AND live_id=? AND role='MEMBER'",[$target,$id]);
        elseif($action==='mute')query('INSERT IGNORE INTO chat_mutes(live_id,user_id) VALUES (?,?)',[$id,$target]);
        elseif($action==='unmute')query('DELETE FROM chat_mutes WHERE live_id=? AND user_id=?',[$id,$target]);
        else throw new DomainException('Moderação inválida.');
    });
}
