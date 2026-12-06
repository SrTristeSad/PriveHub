<?php
declare(strict_types=1);
// Copy to config.php (outside the public directory). Never commit real secrets.
return [
    'dsn' => 'mysql:host=localhost;dbname=privehub;charset=utf8mb4',
    'db_user' => 'privehub',
    'db_password' => 'CHANGE_ME',
    'storage' => __DIR__ . '/storage',
    'setup_key' => 'CHANGE_ME_TO_A_RANDOM_SECRET_AT_LEAST_32_CHARACTERS',
    'timezone' => 'America/Bahia',
    'require_https' => true,
    // Dacast User Signed Security secret, optional. Never enter it in the panel.
    'dacast_signing_key' => '',
    'max_upload_bytes' => 100 * 1024 * 1024,
];
