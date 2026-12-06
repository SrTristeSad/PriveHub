<?php
declare(strict_types=1);
function export_sql(callable $write): void {
    $db=db();
    $tables=['users','installation','settings','posts','media','live_events','chat_messages','chat_mutes','auth_limits'];
    $db->exec("SET SESSION sql_mode='NO_AUTO_VALUE_ON_ZERO'");
    $db->exec("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
    $db->beginTransaction();
    try{
        $write("-- PriveHub private SQL snapshot ".gmdate('c')."\nSET NAMES utf8mb4;\nSET time_zone='+00:00';\nSET SQL_MODE='NO_AUTO_VALUE_ON_ZERO';\nSET FOREIGN_KEY_CHECKS=0;\n");
        foreach(array_reverse($tables) as $table)$write("DROP TABLE IF EXISTS ".$table.";\n");
        foreach($tables as $table){
            $ddl=$db->query("SHOW CREATE TABLE ".$table)->fetch(PDO::FETCH_NUM);
            if(!$ddl)throw new RuntimeException('Backup incompleto.');
            $write($ddl[1].";\n");
            if($table==='auth_limits')continue;
            $stmt=$db->query('SELECT * FROM '.$table);
            while($row=$stmt->fetch(PDO::FETCH_ASSOC)){
                $cols=array_map(fn($k)=>chr(96).$k.chr(96),array_keys($row));
                $vals=array_map(fn($value)=>$value===null?'NULL':$db->quote((string)$value),array_values($row));
                $write("INSERT INTO ".$table." (".implode(',',$cols).") VALUES (".implode(',',$vals).");\n");
            }
            $stmt->closeCursor();
        }
        $write("SET FOREIGN_KEY_CHECKS=1;\n-- END OF PRIVEHUB SNAPSHOT\n");
        $db->commit();
    }catch(Throwable $e){if($db->inTransaction())$db->rollBack();throw $e;}
}
