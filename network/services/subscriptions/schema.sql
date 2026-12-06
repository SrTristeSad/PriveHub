CREATE TABLE IF NOT EXISTS subscriptions (
 id CHAR(36) CHARACTER SET ascii PRIMARY KEY,
 account_id CHAR(36) CHARACTER SET ascii NOT NULL,
 channel_id CHAR(36) CHARACTER SET ascii NOT NULL,
 plan_id CHAR(36) CHARACTER SET ascii NULL,
 level_rank TINYINT UNSIGNED NULL,
 plan_name VARCHAR(80) NULL,
 price_cents INT UNSIGNED NULL,
 currency CHAR(3) CHARACTER SET ascii NULL,
 source ENUM('FREE','COMPLIMENTARY') NULL,
 status ENUM('INACTIVE','ACTIVE','REVOKED') NOT NULL DEFAULT 'INACTIVE',
 starts_at DATETIME NULL,
 expires_at DATETIME NULL,
 cancelled_at DATETIME NULL,
 revision INT UNSIGNED NOT NULL DEFAULT 0,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(account_id,channel_id),
 INDEX(channel_id,status,expires_at), INDEX(account_id,status,expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS subscription_events (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 subscription_id CHAR(36) CHARACTER SET ascii NOT NULL,
 actor_id CHAR(36) CHARACTER SET ascii NOT NULL,
 request_id CHAR(36) CHARACTER SET ascii NOT NULL,
 action ENUM('FREE_START','GRANT','CANCEL','REVOKE') NOT NULL,
 plan_id CHAR(36) CHARACTER SET ascii NULL,
 duration_days SMALLINT UNSIGNED NULL,
 reason VARCHAR(120) NOT NULL,
 revision INT UNSIGNED NOT NULL,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(actor_id,request_id),
 FOREIGN KEY(subscription_id) REFERENCES subscriptions(id) ON DELETE RESTRICT,
 INDEX(subscription_id,id)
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
