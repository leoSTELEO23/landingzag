/* ==========================================================================
   Поцелуи — лендинг. Оглавление:
   1. Настройки
   2. Загрузчик, скролл-сцена (логотип → мозаика → форма), курсор, «чмок»
   3. Форма: слоган, уведомления, валидация, отправка
   ========================================================================== */

/* 1. Настройки */
const CONFIG = {
    endpoint: '',                 // адрес приёма заявок; пусто = демо-режим
    consentVersion: '2026-11-21', // версия текста согласия (см. consent.html)
    minFillMs: 2500,              // быстрее — считаем ботом
    timeoutMs: 10000,             // таймаут отправки
    toastMs: 6500,                // сколько висит уведомление
};

/* 2. Загрузчик, скролл-сцена, курсор */
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const INTERACTIVE = 'a, button, input, label, .form-box';

(function initLoader() {
    const root = document.documentElement;
    const loader = document.getElementById('loader');
    if (!loader || !root.classList.contains('loading')) { if (loader) loader.remove(); return; }

    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    window.scrollTo(0, 0);

    const MIN_MS = 2600;           // минимум показа: логотип успевает нарисоваться и стереться
    const t0 = performance.now();
    let loaded = false;
    const ready = () => { loaded = true; };
    Promise.all([
        document.fonts ? document.fonts.ready : 0,
        new Promise((r) => (document.readyState === 'complete' ? r() : addEventListener('load', r)))
    ]).then(ready);
    setTimeout(ready, 6000);       // страховка

    (function tick(now) {
        const t = clamp01((now - t0) / MIN_MS);
        const v = loaded ? t : Math.min(t, 0.92);
        if (v < 1) return requestAnimationFrame(tick);
        loader.classList.add('is-open');
        root.classList.remove('loading');
        setTimeout(() => loader.remove(), 1200);
    })(t0);
})();

(function initScene() {
    const root = document.documentElement;
    const stage = document.getElementById('stage');
    const word = document.getElementById('word');
    const box = document.getElementById('formBox');
    const note = document.getElementById('note');
    const section = document.getElementById('form');
    const tilesEl = document.getElementById('tiles');
    if (!stage || !word || !box) return;

    const form = box.querySelector('form');
    [...form.children].forEach((el, i) => el.style.setProperty('--k', i));

    if (REDUCED) {                 // без анимации: сразу итоговое состояние
        stage.classList.add('static');
        box.classList.add('is-solid');
        return;
    }

    // мозаика: плитки разного размера и цвета летят из разных мест и собираются в блок формы
    const mobile = innerWidth < 600;
    const cols = mobile ? 4 : 6, rows = mobile ? 6 : 5;
    tilesEl.style.setProperty('--cols', cols);
    tilesEl.style.setProperty('--rows', rows);
    const PALETTE = ['#f58d38', '#ec529d', '#3d8cf2', '#f6f2ee', '#2c2a32'];
    const rnd = (a, b) => a + Math.random() * (b - a);
    const taken = Array.from({ length: rows }, () => Array(cols).fill(false));
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        if (taken[r][c]) continue;
        const w = c + 1 < cols && !taken[r][c + 1] && Math.random() < 0.4 ? 2 : 1;
        const h = r + 1 < rows && !taken[r + 1][c] && (w === 1 || !taken[r + 1][c + 1]) && Math.random() < 0.35 ? 2 : 1;
        for (let i = 0; i < h; i++) for (let k = 0; k < w; k++) taken[r + i][c + k] = true;
        const t = document.createElement('i');
        t.style.gridColumn = `${c + 1} / span ${w}`;
        t.style.gridRow = `${r + 1} / span ${h}`;
        if (Math.random() < 0.62) {            // кусок общего градиента — соседние плитки стыкуются цветом
            t.style.backgroundImage = 'linear-gradient(160deg, #f58d38, #ec529d)';
            t.style.backgroundSize = `${(cols / w) * 100}% ${(rows / h) * 100}%`;
            t.style.backgroundPosition = `${(c / (cols - w)) * 100}% ${(r / (rows - h)) * 100}%`;
        } else {
            t.style.backgroundColor = PALETTE[Math.floor(Math.random() * PALETTE.length)];
            if (w === h && Math.random() < 0.3) t.style.borderRadius = '50%';   // круг — как в знаке
        }
        t.style.setProperty('--o', rnd(0, 0.7).toFixed(2));
        t.style.setProperty('--dx', rnd(-45, 45).toFixed(0) + 'vw');
        t.style.setProperty('--dy', (Math.random() < 0.8 ? rnd(25, 80) : -rnd(20, 50)).toFixed(0) + 'vh');
        t.style.setProperty('--rot', rnd(-14, 14).toFixed(0) + 'deg');
        tilesEl.appendChild(t);
    }

    // геометрия логотипа: из центра экрана в левый верхний угол
    let W0, x0, y0, s1, w1, x1, y1, n0, n1;
    function measure() {
        const vw = innerWidth, vh = word.parentElement.clientHeight || innerHeight;
        W0 = Math.min(vw * 0.8, vh * 0.9);
        const H0 = W0 / 1.5;                         // пропорции логотипа 211 × 141
        x0 = (vw - W0) / 2; y0 = (vh - H0) / 2;
        w1 = vw < 600 ? 110 : Math.min(240, Math.max(150, vw * 0.12));
        s1 = w1 / W0;
        x1 = vw < 600 ? 16 : Math.max(24, vw * 0.05);
        y1 = vw < 600 ? 16 : 28;
        word.style.width = W0 + 'px';
        const pinTop = word.parentElement.getBoundingClientRect().top;
        n0 = y0 + H0 + 24;                                              // под большим логотипом
        n1 = section.getBoundingClientRect().top - pinTop - note.offsetHeight - 20;   // над формой
        n1 = Math.max(n1, y1 + (w1 / 1.5) + 12);
    }
    const ease = (t) => 1 - Math.pow(1 - t, 3);
    // Инерция: анимация идёт не за колесом, а догоняет его — плавно и чуть дольше самой прокрутки
    const EASE_K = 0.05;          // меньше = плавнее и дольше (0.04–0.1)
    const targetP = () => clamp01(scrollY / (stage.offsetHeight - (word.parentElement.clientHeight || innerHeight)));
    let target = targetP(), cur = target, raf = 0;
    function render(p) {
        const e = ease(clamp01(p / 0.25));
        const x = x0 + (x1 - x0) * e, y = y0 + (y1 - y0) * e, s = 1 + (s1 - 1) * e;
        word.style.transform = `translate(${x}px, ${y}px) scale(${s})`;
        note.style.transform = `translateY(${n0 + (n1 - n0) * e}px)`;
        stage.style.setProperty('--m', clamp01((p - 0.22) / 0.4).toFixed(3));
        const solid = p > 0.68;
        box.classList.toggle('is-solid', solid);
        section.classList.toggle('is-solid', solid);
    }
    function frame() {
        cur += (target - cur) * EASE_K;
        if (Math.abs(target - cur) < 0.0004) cur = target;
        render(cur);
        raf = cur === target ? 0 : requestAnimationFrame(frame);
    }
    function update() {
        target = targetP();
        root.classList.toggle('scrolled', target > 0.02);
        if (!raf) raf = requestAnimationFrame(frame);
    }
    const request = update;
    addEventListener('scroll', request, { passive: true });
    let lastW = innerWidth, lastH = word.parentElement.clientHeight;
    addEventListener('resize', () => {      // на мобильных resize приходит при скрытии адресной строки — его игнорируем
        const h = word.parentElement.clientHeight;
        if (innerWidth === lastW && h === lastH) return;
        lastW = innerWidth; lastH = h;
        measure(); update();
    });
    measure(); root.classList.toggle('scrolled', target > 0.02); render(cur);
})();

(function initPointer() {
    const cursor = document.getElementById('cursor');
    const PUSH = 150;              // на сколько пикселей цвета отъезжают от курсора (максимум)
    const blobs = [...document.querySelectorAll('.glow i')].map((el, i) => ({ el, x: 0, y: 0, fx: [0.32, 0.68, 0.5][i], fy: [0.4, 0.64, 1.15][i] }));
    if (!matchMedia('(pointer: fine)').matches || REDUCED) return;

    let tx = innerWidth / 2, ty = innerHeight / 2, x = -100, y = -100;
    addEventListener('pointermove', (e) => {
        tx = e.clientX; ty = e.clientY;
        if (cursor) cursor.classList.toggle('is-off', !!e.target.closest(INTERACTIVE));
    });
    (function loop() {
        x += (tx - x) * 0.1; y += (ty - y) * 0.1;
        if (cursor) cursor.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
        // цвета свечения «разъезжаются» от курсора: чем ближе курсор, тем сильнее отталкивание
        blobs.forEach((g) => {
            const vx = g.fx * innerWidth - tx, vy = g.fy * innerHeight - ty;
            const d = Math.max(1, Math.hypot(vx, vy));
            const push = PUSH * Math.max(0, 1 - d / 1000);
            g.x += (vx / d * push - g.x) * 0.06; g.y += (vy / d * push - g.y) * 0.06;
            g.el.style.transform = `translate(-50%, -50%) translate3d(${g.x.toFixed(1)}px, ${g.y.toFixed(1)}px, 0)`;
        });
        requestAnimationFrame(loop);
    })();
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

/* 4. Футер: название можно закрасить курсором (два цвета, краска не исчезает).
      Закрашено целиком → вспышка, по слову пробегает градиент, слово снова белое — можно красить заново */
(function initFooterPaint() {
    const wrap = document.getElementById('footMark');
    const canvas = document.getElementById('fmPaint');
    const sweep = document.getElementById('fmSweep');
    const base = wrap && wrap.querySelector('.fm-base');
    if (!wrap || !canvas || !sweep || !base || REDUCED) return;

    const BRUSH = 0.03;            // радиус кисти в долях ширины слова (меньше = точнее)
    const DONE = 0.999;              // доля закрашенных букв, после которой срабатывает финал
    const W = 211, H = 41, CELL = 0.5;
    const C1 = [245, 141, 56], C2 = [236, 82, 157];    // оранжевый и розовый — только два цвета
    const d = base.getAttribute('d');
    const cursor = document.getElementById('cursor');
    const label = cursor && cursor.querySelector('.cursor__label');
    const labelText = label ? label.textContent : '';

    // маска по форме букв (для холста и пробега градиента)
    const maskSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 100 ${W} ${H}" preserveAspectRatio="none"><path d="${d}"/></svg>`;
    wrap.style.setProperty('--fm-mask', `url("data:image/svg+xml,${encodeURIComponent(maskSvg)}")`);

    // сетка учёта: какие клетки лежат внутри букв и какие уже закрашены
    const gw = Math.round(W / CELL), gh = Math.round(H / CELL);
    const inside = new Uint8Array(gw * gh), painted = new Uint8Array(gw * gh);
    let total = 0, done = 0;
    (function rasterize() {
        const cv = document.createElement('canvas'); cv.width = gw; cv.height = gh;
        const cx = cv.getContext('2d');
        cx.scale(gw / W, gh / H); cx.translate(0, -100);
        cx.fill(new Path2D(d));
        const px = cx.getImageData(0, 0, gw, gh).data;
        for (let i = 0; i < gw * gh; i++) if (px[i * 4 + 3] > 128) { inside[i] = 1; total++; }
    })();

    const ctx = canvas.getContext('2d');
    let cw = 0, ch = 0, dpr = 1, locked = false, started = false, last = null;

    function resize() {
        const r = wrap.getBoundingClientRect();
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        cw = Math.round(r.width * dpr); ch = Math.round(r.height * dpr);
        canvas.width = cw; canvas.height = ch;
        painted.fill(0); done = 0; last = null;
    }
    resize();
    if ('ResizeObserver' in window) {
        let w0 = wrap.clientWidth;
        new ResizeObserver(() => { if (wrap.clientWidth !== w0) { w0 = wrap.clientWidth; resize(); } }).observe(wrap);
    }

    function stamp(x, y, t) {
        const R = cw * BRUSH;
        const m = 0.5 + 0.5 * Math.sin((x / cw) * 3.2 + t * 0.0012);      // плавное перетекание оранжевый ↔ розовый
        const col = C1.map((v, i) => Math.round(v + (C2[i] - v) * m)).join(',');
        const g = ctx.createRadialGradient(x, y, 0, x, y, R);
        g.addColorStop(0, `rgba(${col},1)`); g.addColorStop(0.55, `rgba(${col},.9)`); g.addColorStop(1, `rgba(${col},0)`);
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.fill();
        // учёт покрытия
        const ux = (x / cw) * W, uy = (y / ch) * H, ru = BRUSH * W * 0.85;
        const c0 = Math.max(0, Math.floor((ux - ru) / CELL)), c1 = Math.min(gw - 1, Math.ceil((ux + ru) / CELL));
        const r0 = Math.max(0, Math.floor((uy - ru) / CELL)), r1 = Math.min(gh - 1, Math.ceil((uy + ru) / CELL));
        for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
            const i = r * gw + c;
            if (painted[i] || !inside[i]) continue;
            if (Math.hypot((c + 0.5) * CELL - ux, (r + 0.5) * CELL - uy) < ru) { painted[i] = 1; done++; }
        }
    }
    function paintTo(clientX, clientY) {
        const r = wrap.getBoundingClientRect();
        const x = (clientX - r.left) * dpr, y = (clientY - r.top) * dpr, t = performance.now();
        if (last) {                                           // сплошной мазок: ставим кисть по всему отрезку
            const dist = Math.hypot(x - last.x, y - last.y), step = cw * BRUSH * 0.35;
            for (let s = step; s < dist; s += step) stamp(last.x + ((x - last.x) * s) / dist, last.y + ((y - last.y) * s) / dist, t);
        }
        stamp(x, y, t);
        last = { x, y };
        if (done / total >= DONE) win();
    }

    function setHint(on) {
        if (!cursor || !label) return;
        cursor.classList.toggle('is-paint', on);
        label.textContent = on ? 'Закрасьте слово' : labelText;
    }
    wrap.addEventListener('pointerenter', () => { if (!started && !locked) setHint(true); });
    wrap.addEventListener('pointerleave', () => { last = null; setHint(false); });
    wrap.addEventListener('pointerdown', (e) => { last = null; if (!locked) { started = true; setHint(false); paintTo(e.clientX, e.clientY); } });
    wrap.addEventListener('pointermove', (e) => {
        if (locked) return;
        if (e.pointerType !== 'mouse' && e.buttons === 0 && e.pressure === 0) return;
        started = true; setHint(false);
        paintTo(e.clientX, e.clientY);
    });

    // финал: мерцание светом → по слову пробегает градиент → краска растворяется, слово снова белое
    function win() {
        locked = true;
        const glow = (b, c) => `brightness(${b}) drop-shadow(0 0 ${b > 1 ? 28 : 0}px rgba(${c},.9))`;
        wrap.animate([
            { filter: glow(1, '245,141,56') },
            { filter: glow(1.9, '245,141,56'), offset: 0.12 }, { filter: glow(1, '245,141,56'), offset: 0.24 },
            { filter: glow(1.6, '236,82,157'), offset: 0.38 }, { filter: glow(1, '236,82,157'), offset: 0.52 },
            { filter: glow(2.1, '236,82,157'), offset: 0.7 }, { filter: glow(1, '236,82,157') }
        ], { duration: 1700, easing: 'ease-in-out' });
        const run = sweep.animate(
            [{ opacity: 1, backgroundPosition: '90% 0' }, { opacity: 1, backgroundPosition: '10% 0' }],
            { duration: 1500, delay: 600, easing: 'cubic-bezier(.6,0,.3,1)', fill: 'both' });
        setTimeout(() => canvas.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 900, easing: 'ease-in-out', fill: 'forwards' }), 1800);
        setTimeout(() => {
            canvas.getAnimations().forEach((a) => a.cancel());
            run.cancel();
            ctx.clearRect(0, 0, cw, ch);
            painted.fill(0); done = 0; last = null; started = false; locked = false;
        }, 2800);
    }
})();
