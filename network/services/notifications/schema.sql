CREATE TABLE IF NOT EXISTS notification_events (
 source ENUM('CONTENT','REALTIME','SUBSCRIPTION') NOT NULL,
 id CHAR(36) CHARACTER SET ascii NOT NULL,
 event_type VARCHAR(40) CHARACTER SET ascii NOT NULL,
 channel_id CHAR(36) CHARACTER SET ascii NOT NULL,
 resource_id CHAR(36) CHARACTER SET ascii NOT NULL,
 recipient_id CHAR(36) CHARACTER SET ascii NULL,
 payload_hash CHAR(64) CHARACTER SET ascii NOT NULL,
 created_at DATETIME NOT NULL,
 expires_at DATETIME NOT NULL,
 cursor_id CHAR(36) CHARACTER SET ascii NOT NULL DEFAULT '',
 completed TINYINT(1) NOT NULL DEFAULT 0,
 next_attempt_at DATETIME NOT NULL,
 PRIMARY KEY(source,id),
 INDEX(completed,next_attempt_at,expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS notifications (
 id CHAR(36) CHARACTER SET ascii PRIMARY KEY,
 account_id CHAR(36) CHARACTER SET ascii NOT NULL,
 source ENUM('CONTENT','REALTIME','SUBSCRIPTION') NOT NULL,
 event_id CHAR(36) CHARACTER SET ascii NOT NULL,
 created_at DATETIME NOT NULL,
 read_at DATETIME NULL,
 UNIQUE(account_id,source,event_id),
 FOREIGN KEY(source,event_id) REFERENCES notification_events(source,id) ON DELETE RESTRICT,
 INDEX(account_id,created_at,id), INDEX(account_id,read_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS notification_preferences (
 account_id CHAR(36) CHARACTER SET ascii PRIMARY KEY,
 posts TINYINT(1) NOT NULL DEFAULT 1,
 lives TINYINT(1) NOT NULL DEFAULT 1,
 calls TINYINT(1) NOT NULL DEFAULT 1,
 updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
