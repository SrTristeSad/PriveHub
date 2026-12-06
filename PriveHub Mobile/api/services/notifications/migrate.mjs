import {poolFromEnv,migrate,rows,one} from '../../shared/db.mjs';
const db=poolFromEnv();
try{
 await migrate(db,new URL('./schema.sql',import.meta.url));
 const columns=await rows(db,"SELECT TABLE_NAME AS table_name,COLUMN_TYPE AS column_type FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('notifications','notification_events') AND COLUMN_NAME='source'");
 if(columns.length!==2)throw Error('Notification schema unavailable.');
 const old="enum('CONTENT','REALTIME','SUBSCRIPTION')",next="enum('CONTENT','REALTIME','SUBSCRIPTION','MESSAGING')";
 if(columns.some(c=>![old,next].includes(c.column_type)))throw Error('Unexpected notification source type.');
 const fk=await rows(db,"SELECT DISTINCT CONSTRAINT_NAME AS name FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='notifications' AND COLUMN_NAME='source' AND REFERENCED_TABLE_NAME='notification_events' AND REFERENCED_COLUMN_NAME='source'");
 if(fk.length>1)throw Error('Unexpected notification foreign keys.');
 if(columns.some(c=>c.column_type===old)){
  if(fk.length){
   if(!/^[a-zA-Z0-9_]+$/.test(fk[0].name))throw Error('Unexpected foreign key name.');
   await db.query('ALTER TABLE notifications DROP FOREIGN KEY '+fk[0].name);
  }
  for(const c of columns)if(c.column_type===old){
   if(!['notification_events','notifications'].includes(c.table_name))throw Error('Unexpected table.');
   await db.query("ALTER TABLE "+c.table_name+" MODIFY source ENUM('CONTENT','REALTIME','SUBSCRIPTION','MESSAGING') NOT NULL");
  }
 }
 const existing=await one(db,"SELECT CONSTRAINT_NAME AS name FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='notifications' AND COLUMN_NAME='source' AND REFERENCED_TABLE_NAME='notification_events' AND REFERENCED_COLUMN_NAME='source' LIMIT 1");
 if(!existing)await db.query('ALTER TABLE notifications ADD CONSTRAINT fk_notification_event FOREIGN KEY(source,event_id) REFERENCES notification_events(source,id) ON DELETE RESTRICT');
 console.log('Notifications schema ready.');
}finally{await db.end();}
