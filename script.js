/* ==========================================================================
   Поцелуи — лендинг. Оглавление:
   1. Настройки
   2. Заставка (запускается жестом вниз, анимацию ведёт CSS)
   3. Форма: слоган, уведомления, валидация, отправка
   ========================================================================== */

/* 1. Настройки */
const CONFIG = {
    endpoint: '',                 // адрес приёма заявок; пусто = демо-режим
    consentVersion: '2026-11-21', // версия текста согласия (см. consent.html)
    minFillMs: 2500,              // быстрее — считаем ботом
    timeoutMs: 10000,             // таймаут отправки
    toastMs: 6500,                // сколько висит уведомление
    introAutoStartMs: 6000,       // сам запускает заставку, если пользователь ничего не делает
    introSafetyMs: 3500           // страховка, если animationend не придёт (длительность — --intro-dur в CSS)
};

/* 2. Заставка */
(function initIntro() {
    const root = document.documentElement;
    const intro = document.getElementById('intro');
    if (!intro || !root.classList.contains('js-intro')) return;

    let started = false;
    let finished = false;

    // Всегда начинаем сверху и блокируем скролл с первой секунды
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    window.scrollTo(0, 0);
    root.classList.add('intro-lock');

    function finish() {
        if (finished) return;
        finished = true;
        root.classList.remove('intro-lock');
        root.classList.add('intro-done'); // убирает облака и подсказку, hero остаётся в потоке
        removeListeners();
    }

    function start() {
        if (started) return;
        started = true;
        removeListeners();
        root.classList.add('intro-run');
        intro.querySelector('.intro__clouds--l').addEventListener('animationend', (e) => {
            if (e.animationName === 'cloudL') finish();
        });
        setTimeout(finish, CONFIG.introSafetyMs);
    }

    // Намерение «листать вниз»: колесо, свайп вверх, клавиши
    let touchY = null;
    const onWheel = (e) => { if (e.deltaY > 0) start(); };
    const onTouchStart = (e) => { touchY = e.touches[0].clientY; };
    const onTouchMove = (e) => { if (touchY !== null && touchY - e.touches[0].clientY > 10) start(); };
    const onKey = (e) => {
        if (['ArrowDown', 'PageDown', 'End', ' ', 'Tab'].includes(e.key)) {
            e.preventDefault();
            start();
        }
    };
    const listeners = [
        ['wheel', onWheel, { passive: true }],
        ['touchstart', onTouchStart, { passive: true }],
        ['touchmove', onTouchMove, { passive: true }],
        ['keydown', onKey]
    ];
    listeners.forEach(([type, fn, opts]) => window.addEventListener(type, fn, opts));
    function removeListeners() {
        listeners.forEach(([type, fn]) => window.removeEventListener(type, fn));
    }

    // Показываем облака, когда картинка загружена И раскодирована (без подвисания на первом кадре)
    const ready = () => root.classList.add('intro-ready');
    const img = new Image();
    img.src = matchMedia('(max-width: 800px)').matches ? 'assets/intro-clouds-m.webp' : 'assets/intro-clouds.webp';
    (img.decode ? img.decode() : Promise.reject()).then(ready, ready);
    setTimeout(ready, 2500);

    setTimeout(start, CONFIG.introAutoStartMs);
})();

/* 3. Форма */
(function initLeadForm() {
    const form = document.getElementById('leadForm');
    if (!form) return; // на страницах документов формы нет

    const els = {
        consent: document.getElementById('consentCheckbox'),
        submit: form.querySelector('.btn-submit'),
        status: document.getElementById('formStatus'),
        toast: document.getElementById('toast'),
        box: form.closest('.form-box'),
        done: document.getElementById('formDone'),
        phone: form.elements['phone'],
        name: form.elements['name'],
        honeypot: form.elements['website']
    };
    const pageLoadedAt = Date.now();
    let isSending = false;
    let toastTimer;

    /* 3.1 Слоган: слова и буквы получают индекс для поочерёдного появления */
    function splitSlogan() {
        const line = els.done && els.done.querySelector('.fd-line');
        const word = els.done && els.done.querySelector('.fd-word');
        if (!line || !word) return;
        const words = line.textContent.trim().split(/\s+/);
        line.innerHTML = words.map((w, i) => `<span class="w" style="--i:${i}">${w}</span>`).join(' ');
        const letters = [...word.textContent.trim()];
        word.innerHTML = letters.map((ch, i) =>
            `<span class="l" style="--i:${words.length + i};--t:${(i / (letters.length - 1)).toFixed(2)};--r:${i % 2 ? 6 : -6}deg">${ch}</span>`
        ).join('');
    }

    // Форма плавно исчезает, на её месте всплывает слоган
    function showDone() {
        if (!els.box || !els.done) return;
        els.done.style.minHeight = els.box.offsetHeight + 'px'; // чтобы страница не прыгала
        els.box.classList.add('is-leaving');
        setTimeout(() => {
            els.box.hidden = true;
            els.done.hidden = false;
            void els.done.offsetWidth; // перезапуск анимации
            els.done.classList.add('is-in');
        }, 500);
    }

    /* 3.2 Уведомление */
    const TOAST_TITLES = { success: 'Заявка принята', warning: 'Нужно согласие', error: 'Что-то пошло не так' };

    function showToast(message, type = 'success', title) {
        clearTimeout(toastTimer);
        els.toast.dataset.type = type;
        els.toast.querySelector('.toast__title').textContent = title || TOAST_TITLES[type] || TOAST_TITLES.success;
        els.toast.querySelector('.toast__text').textContent = message;
        els.toast.classList.remove('toast--visible');
        void els.toast.offsetWidth; // перезапуск анимации
        els.toast.classList.add('toast--visible');
        toastTimer = setTimeout(() => els.toast.classList.remove('toast--visible'), CONFIG.toastMs);
    }

    /* 3.3 Валидация */
    // Телефон: только цифры, пробелы, дефисы, скобки и «+» в начале; от 10 до 15 цифр
    function isValidPhone(value) {
        if (!/^\+?[\d\s\-()]+$/.test(value)) return false;
        const digits = value.replace(/\D/g, '');
        return digits.length >= 10 && digits.length <= 15;
    }

    function markInvalid(input) {
        input.setAttribute('aria-invalid', 'true');
        input.focus();
    }

    // Нельзя ввести буквы и прочий мусор (в том числе вставкой и автозаполнением)
    els.phone.addEventListener('input', () => {
        let v = els.phone.value.replace(/[^\d+\s\-()]/g, '');
        v = v.replace(/(?!^)\+/g, ''); // «+» только в начале
        if (v !== els.phone.value) els.phone.value = v;
        els.phone.removeAttribute('aria-invalid');
    });

    function updateButton() {
        els.submit.disabled = isSending || !els.consent.checked;
    }
    els.consent.addEventListener('change', updateButton);
    updateButton();

    /* 3.4 Отправка */
    async function sendLead(payload) {
        if (!CONFIG.endpoint) {
            console.warn('Демо-режим: заявка не отправлена.');
            await new Promise((resolve) => setTimeout(resolve, 800));
            return;
        }
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), CONFIG.timeoutMs);
        try {
            const response = await fetch(CONFIG.endpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
                signal: controller.signal
            });
            if (!response.ok) throw new Error('HTTP ' + response.status);
        } finally {
            clearTimeout(timeoutId);
        }
    }

    // Общий «успех»: и для настоящей заявки, и для отсеянной бота (он не должен понять, что его отсекли)
    function completeSuccess() {
        showToast('Спасибо! Вы в списке.');
        form.reset();
        showDone();
    }

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (isSending) return;

        if (!els.consent.checked) {
            showToast('Пожалуйста, дайте согласие на обработку данных', 'warning');
            return;
        }

        const phone = els.phone.value.trim();
        if (!isValidPhone(phone)) {
            els.status.textContent = 'Проверьте номер телефона.';
            markInvalid(els.phone);
            showToast('Введите номер в формате +7 900 123-45-67', 'error', 'Проверьте номер');
            return;
        }
        els.status.textContent = '';

        const isBot = (els.honeypot && els.honeypot.value.trim() !== '') || Date.now() - pageLoadedAt < CONFIG.minFillMs;
        if (isBot) {
            completeSuccess();
            updateButton();
            return;
        }

        const payload = {
            phone,
            name: els.name.value.trim(),
            consent: {
                given: true,
                version: CONFIG.consentVersion,
                givenAt: new Date().toISOString(),
                pageUrl: location.href
            }
        };

        isSending = true;
        updateButton();
        els.submit.textContent = 'Отправляем...';

        try {
            await sendLead(payload);
            completeSuccess();
        } catch (error) {
            els.status.textContent = 'Не удалось отправить заявку. Попробуйте ещё раз позже.';
            showToast('Ошибка. Попробуйте ещё раз.', 'error');
        } finally {
            isSending = false;
            els.submit.textContent = 'Отправить заявку';
            updateButton();
        }
    });

    splitSlogan();
})();
