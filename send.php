<?php
// Приём заявок с формы: проверяет данные и отправляет письмо через SMTP. Настройки — в config.php.
declare(strict_types=1);

use PHPMailer\PHPMailer\Exception;
use PHPMailer\PHPMailer\PHPMailer;

require __DIR__ . '/phpmailer/Exception.php';
require __DIR__ . '/phpmailer/PHPMailer.php';
require __DIR__ . '/phpmailer/SMTP.php';

date_default_timezone_set('Europe/Moscow');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

function reply(int $code, array $body): void
{
    http_response_code($code);
    echo json_encode($body, JSON_UNESCAPED_UNICODE);
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    header('Allow: POST');
    reply(405, ['ok' => false, 'error' => 'method']);
}

$config = require __DIR__ . '/config.php';

// --- Читаем тело запроса (JSON), ограничиваем размер ---
$raw = file_get_contents('php://input', false, null, 0, 10240);
$data = json_decode((string) $raw, true);
if (!is_array($data)) {
    reply(400, ['ok' => false, 'error' => 'bad_json']);
}

// Убираем управляющие символы и переводы строк (защита от подмены заголовков письма)
function clean($value, int $max): string
{
    $value = is_string($value) ? $value : '';
    $value = preg_replace('/[\x00-\x1F\x7F]+/u', ' ', $value) ?? '';
    preg_match('/^.{0,' . $max . '}/us', trim($value), $m); // обрезка по символам без mbstring
    return $m[0] ?? '';
}

$name  = clean($data['name'] ?? '', 100);
$phone = clean($data['phone'] ?? '', 30);
$consent = is_array($data['consent'] ?? null) ? $data['consent'] : [];

// --- Проверки ---
$digits = preg_replace('/\D+/', '', $phone) ?? '';
if (strlen($digits) < 10 || strlen($digits) > 15 || !preg_match('/^[\d+\s\-()]+$/', $phone)) {
    reply(422, ['ok' => false, 'error' => 'phone']);
}
if (($consent['given'] ?? false) !== true) {
    reply(422, ['ok' => false, 'error' => 'consent']);
}
$consentVersion = clean($consent['version'] ?? '', 40);
$consentAt      = clean($consent['givenAt'] ?? '', 40);
$pageUrl        = clean($consent['pageUrl'] ?? '', 300);

// --- Лимит заявок с одного IP в час ---
$ip = $_SERVER['REMOTE_ADDR'] ?? 'unknown';
$limit = (int) ($config['rate_limit_per_hour'] ?? 5);
if ($limit > 0) {
    $file = sys_get_temp_dir() . '/lead_rl_' . hash('sha256', $ip) . '.json';
    $now = time();
    $hits = [];
    if (is_file($file)) {
        $hits = json_decode((string) file_get_contents($file), true);
        $hits = is_array($hits) ? array_filter($hits, fn($t) => is_int($t) && $t > $now - 3600) : [];
    }
    if (count($hits) >= $limit) {
        reply(429, ['ok' => false, 'error' => 'rate_limit']);
    }
    $hits[] = $now;
    @file_put_contents($file, json_encode(array_values($hits)), LOCK_EX);
}

// --- Письмо ---
$body = "Новая заявка с сайта\n\n"
    . "Имя: " . ($name !== '' ? $name : '— не указано —') . "\n"
    . "Телефон: $phone\n\n"
    . "Время (МСК): " . date('d.m.Y H:i:s') . "\n"
    . "Страница: $pageUrl\n\n"
    . "Согласие на обработку данных: дано\n"
    . "Версия текста согласия: $consentVersion\n"
    . "Время согласия (UTC, из браузера): $consentAt\n"
    . "IP: $ip\n";

try {
    $mail = new PHPMailer(true);
    $mail->isSMTP();
    $mail->Host       = $config['smtp_host'];
    $mail->Port       = (int) $config['smtp_port'];
    $mail->SMTPAuth   = ($config['smtp_user'] ?? '') !== '';
    $mail->Username   = $config['smtp_user'];
    $mail->Password   = $config['smtp_pass'];
    $mail->SMTPSecure = $config['smtp_secure'] === 'tls'
        ? PHPMailer::ENCRYPTION_STARTTLS
        : ($config['smtp_secure'] === 'ssl' ? PHPMailer::ENCRYPTION_SMTPS : '');
    $mail->SMTPAutoTLS = $config['smtp_secure'] !== '';
    $mail->Timeout    = 8;
    $mail->CharSet    = 'UTF-8';

    $mail->setFrom($config['mail_from'], $config['mail_from_name']);
    foreach (explode(',', $config['mail_to']) as $to) {
        if (trim($to) !== '') {
            $mail->addAddress(trim($to));
        }
    }
    $mail->Subject = 'Новая заявка: ' . ($name !== '' ? $name . ', ' : '') . $phone;
    $mail->Body    = $body;
    $mail->isHTML(false);
    $mail->send();
} catch (Exception $e) {
    error_log('lead mail failed: ' . $e->getMessage());
    reply(500, ['ok' => false, 'error' => 'mail']);
}

reply(200, ['ok' => true]);
