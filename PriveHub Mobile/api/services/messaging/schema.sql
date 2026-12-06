CREATE TABLE IF NOT EXISTS message_preferences (
 channel_id CHAR(36) CHARACTER SET ascii PRIMARY KEY,
 enabled TINYINT(1) NOT NULL DEFAULT 0,
 updated_at DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS message_pairs (
 low_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 high_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 PRIMARY KEY(low_id,high_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS message_blocks (
 owner_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 blocked_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 created_at DATETIME NOT NULL,
 PRIMARY KEY(owner_id,blocked_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS conversations (
 id CHAR(36) CHARACTER SET ascii PRIMARY KEY,
 channel_id CHAR(36) CHARACTER SET ascii NOT NULL,
 owner_id CHAR(36) CHARACTER SET ascii NOT NULL,
 member_id CHAR(36) CHARACTER SET ascii NOT NULL,
 owner_read BIGINT UNSIGNED NOT NULL DEFAULT 0,
 member_read BIGINT UNSIGNED NOT NULL DEFAULT 0,
 last_seq BIGINT UNSIGNED NOT NULL DEFAULT 0,
 created_at DATETIME NOT NULL,
 updated_at DATETIME NOT NULL,
 UNIQUE(channel_id,member_id), INDEX(owner_id,updated_at,id), INDEX(member_id,updated_at,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS messages (
 seq BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 id CHAR(36) CHARACTER SET ascii NOT NULL UNIQUE,
 conversation_id CHAR(36) CHARACTER SET ascii NOT NULL,
 sender_id CHAR(36) CHARACTER SET ascii NOT NULL,
 request_id CHAR(36) CHARACTER SET ascii NOT NULL,
 body_text VARCHAR(2000) NOT NULL,
 created_at DATETIME NOT NULL,
 UNIQUE(conversation_id,sender_id,request_id),
 INDEX(conversation_id,seq),
 FOREIGN KEY(conversation_id) REFERENCES conversations(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS message_reports (
 id CHAR(36) CHARACTER SET ascii PRIMARY KEY,
 message_id CHAR(36) CHARACTER SET ascii NOT NULL,
 reporter_id CHAR(36) CHARACTER SET ascii NOT NULL,
 category ENUM('AGE','CONSENT','ABUSE','PRIVACY','SPAM','OTHER') NOT NULL,
 detail VARCHAR(1000) NOT NULL,
 status ENUM('OPEN','RESOLVED') NOT NULL DEFAULT 'OPEN',
 resolution VARCHAR(120) NULL,
 resolved_by CHAR(36) CHARACTER SET ascii NULL,
 resolved_at DATETIME NULL,
 created_at DATETIME NOT NULL,
 UNIQUE(message_id,reporter_id,category), INDEX(status,created_at,id),
 FOREIGN KEY(message_id) REFERENCES messages(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS messaging_limits (
 account_id CHAR(36) CHARACTER SET ascii NOT NULL,
 action VARCHAR(20) CHARACTER SET ascii NOT NULL,
 window_start DATETIME NOT NULL,
 attempts INT UNSIGNED NOT NULL,
 PRIMARY KEY(account_id,action)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS notification_outbox (
 id CHAR(36) CHARACTER SET ascii PRIMARY KEY,
 event_key VARCHAR(140) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
 event_type VARCHAR(40) CHARACTER SET ascii NOT NULL,
 channel_id CHAR(36) CHARACTER SET ascii NOT NULL,
 resource_id CHAR(36) CHARACTER SET ascii NOT NULL,
 recipient_id CHAR(36) CHARACTER SET ascii NULL,
 created_at DATETIME NOT NULL,
 expires_at DATETIME NOT NULL,
 delivered_at DATETIME NULL,
 attempts INT UNSIGNED NOT NULL DEFAULT 0,
 next_attempt_at DATETIME NOT NULL,
 INDEX(delivered_at,next_attempt_at,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
