<?php
// Настройки почты для приёма заявок. ЗАПОЛНИТЬ ПЕРЕД ЗАПУСКОМ.
// Этот файл не отдаётся из браузера (закрыт в .htaccess), но всё равно не выкладывайте его в публичные репозитории.
return [
    // Почтовый сервер ящика (берётся из справки почтовика, примеры ниже)
    //   Яндекс:   smtp.yandex.ru       порт 465, secure 'ssl'
    //   Mail.ru:  smtp.mail.ru         порт 465, secure 'ssl'
    //   Timeweb:  smtp.timeweb.ru      порт 465, secure 'ssl'
    //   Gmail:    smtp.gmail.com       порт 465, secure 'ssl' (нужен пароль приложения)
    'smtp_host'   => 'smtp.yandex.ru',
    'smtp_port'   => 465,
    'smtp_secure' => 'ssl',            // 'ssl' для порта 465, 'tls' для порта 587

    'smtp_user'   => 'pocelui.promo@yandex.ru',   // логин = полный адрес ящика
    'smtp_pass'   => 'edpgusdamvtaeloi',      // у Яндекса/Mail.ru нужен «пароль для внешних приложений»

    // Куда приходят заявки (можно тот же ящик, можно несколько адресов через запятую)
    'mail_to'     => 'pocelui.promo@yandex.ru',

    // Адрес «от кого» должен совпадать с smtp_user, иначе письма уходят в спам
    'mail_from'   => 'zayavki@example.ru',
    'mail_from_name' => 'Сайт Поцелуи',

    // Защита от флуда: не больше N заявок с одного IP за час
    'rate_limit_per_hour' => 5,
];
