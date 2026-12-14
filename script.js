/* ==========================================================================
   Поцелуи — главная («зимний вечер»). Оглавление:
   1. Настройки и хелперы
   2. Сцена: звёзды → приближение к окну-логотипу → вспышка → форма
   3. Параллакс фона
   4. Снег
   5. Искры и «вихрь» курсором
   6. Форма заявки
   7. Футер: закрашивание названия
   ========================================================================== */

/* 1. Настройки и хелперы */
const CONFIG = {
    // Заявки уходят на send.php (лежит рядом с index.html), он шлёт письмо через SMTP.
    // Почта и пароль ящика задаются в config.php, а НЕ здесь (код страницы видят все посетители).
    endpoint: 'send.php',
    consentVersion: '2026-11-21', // версия текста согласия (см. consent.html)
    minFillMs: 2500,              // быстрее — считаем ботом
    timeoutMs: 10000,             // таймаут отправки
    toastMs: 6500,                // сколько висит уведомление
};
// Лёгкий режим: телефоны (≤ 800px) и горизонтальные телефоны. Те же условия, что в style.css (раздел 11б)
const LITE = matchMedia('(max-width: 800px), (pointer: coarse) and (max-height: 520px)').matches;
const SCENE = {
    loaderMinMs: LITE ? 2200 : 3000,            // минимум, сколько показываем градиент со звёздами и центральную звезду
    igniteMs: 800,                // вспышка центральной звезды: лучи собираются в точку света
    openMs: 650,                  // логотип «раскрывается» из этой точки до стартового размера
    loaderMaxMs: 6000,            // страховка: начинаем в любом случае
    zoomMs: 4200,                 // приближение к «замочной скважине»
    liteZoomMs: 3200,             // на телефоне то же приближение в окно-логотип, но окно рисуется на холсте (clip-path на весь сайт слишком тяжёл) и чуть короче
    zoomStartWidth: 56,           // стартовая ширина логотипа-окна, px
    flashOutMs: 1300,             // за сколько гаснет вспышка
    formDelayMs: 700,             // через сколько после вспышки всплывает форма
};
const SPARK_SIZE = 1.45;                                                    // размер огоньков (1 — как раньше)
const SPARK_COLORS = [[245, 141, 56], [236, 82, 157], [61, 140, 242]];     // Искра, Импульс, Воздух
const IMG = { w: 2048, h: 1152 };                                          // размер фоновой картинки
const HOME = { x: 560, y: 640 };                                           // где летают искорки (в координатах картинки)
const SIL = { x: 250, y: 210, w: 678, h: 800, src: 'mascot-sil.png' };     // силуэт для «вихря» (в координатах картинки)

const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (id) => document.getElementById(id);
// высота «большого» экрана: не меняется от адресной строки и клавиатуры (зонд .vh-probe в style.css)
const probe = $('vhProbe');
const viewH = () => (probe && probe.offsetHeight) || innerHeight;
// раскладка сцены на узком экране: промежуток между логотипом и формой, где живут огоньки (считает initScene)
const LAYOUT = { narrow: false, gapTop: 0, gapBottom: 0 };
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const TAU = Math.PI * 2;

/** Холст на весь экран с учётом плотности пикселей; вызывает onResize после каждого изменения размера.
    maxDpr: мягким холстам (снег, свет) хватает 1; по умолчанию 2 (на телефоне 1.5). Если размер не изменился — ничего не делаем */
function fitCanvas(cv, ctx, onResize, maxDpr) {
    let cw = 0, ch = 0;
    const apply = () => {
        const W = innerWidth, H = viewH();
        if (W === cw && H === ch) return;
        cw = W; ch = H;
        const dpr = Math.min(devicePixelRatio || 1, maxDpr || (LITE ? 1.5 : 2));
        cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        onResize(W, H);
    };
    addEventListener('resize', apply);
    apply();
}

/** Запускает анимационный цикл с момента «scene:start» (до этого холсты всё равно невидимы).
    Когда экран с формой прокручен и не виден, цикл спит — телефон не греется зря. */
function startOnScene(loop) {
    document.addEventListener('scene:start', () => {
        let last = performance.now(), raf = 0, visible = true;
        const frame = (now) => {
            raf = 0;
            if (!visible) return;
            const dt = Math.min(0.04, (now - last) / 1000);
            last = now;
            loop(dt, now);
            raf = requestAnimationFrame(frame);
        };
        raf = requestAnimationFrame(frame);
        const hero = document.querySelector('.hero');
        if (hero && 'IntersectionObserver' in window) {
            new IntersectionObserver(([e]) => {
                visible = e.isIntersecting;
                if (visible && !raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
            }).observe(hero);
        }
    }, { once: true });
}

/* 2. Сцена: звёздный градиент → сайт проявляется в окне-логотипе, которое растёт из центра
      (ощущение, что приближаешься к замочной скважине) → ускорение → вспышка → сайт */

/** Мигающие звёзды на градиенте. Возвращает { setZoom(0…1), stop() }: при приближении звёзды разлетаются от центра. */
function startStars(cv) {
    const ctx = cv.getContext('2d');
    let W, H, stars = [], zoom = 0, running = true, win = null;   // win — окно-логотип на холсте (телефон)

    // Центральная звезда: появляется, мерцает белым, затем переливается цветами проекта; ignite() — вспышка, после неё появляется логотип
    const WHITE = [255, 255, 255];
    const hero = { born: performance.now(), igStart: 0, cb: null, fadeAt: 0, fired: false };
    const mix = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k));
    const smoothstep = (v) => v * v * (3 - 2 * v);
    const HERO = { appearAt: 0.4, whiteS: 1.0, stepS: 0.7, size: 34 };
    function heroColor(t) {                                         // t — секунды с момента появления
        if (t < HERO.whiteS) return WHITE;
        const k = (t - HERO.whiteS) / HERO.stepS, i = Math.floor(k), f = smoothstep(k - i);
        return mix(i === 0 ? WHITE : SPARK_COLORS[(i - 1) % 3], SPARK_COLORS[i % 3], f);
    }
    function drawHero(now, t) {
        const ht = t - HERO.appearAt;
        if (ht <= 0) return;
        const ig = hero.igStart ? clamp01((now - hero.igStart) / SCENE.igniteMs) : 0;
        if (ig >= 1 && !hero.fired) { hero.fired = true; hero.fadeAt = now; hero.cb && hero.cb(); }
        const fade = hero.fadeAt ? clamp01((now - hero.fadeAt) / 350) : 0;
        const alpha = smoothstep(clamp01(ht / 0.8)) * (1 - fade);
        if (alpha <= 0) return;
        const igE = ig * ig * (3 - 2 * ig);
        const col = mix(heroColor(ht), WHITE, igE);
        const sc = (1 + 0.07 * Math.sin(t * 3.1) + 0.04 * Math.sin(t * 9.3)) * (1 + 1.4 * igE);       // лёгкая пульсация + рост при вспышке
        const L = HERO.size * sc, cx = W / 2, cy = H / 2, rgb = col.join(',');
        const collapse = Math.pow(clamp01((ig - 0.5) / 0.5), 2);                                       // во второй половине вспышки лучи втягиваются в центр
        const Lr = L * (1 - 0.85 * collapse);

        ctx.globalAlpha = 1;
        let g = ctx.createRadialGradient(cx, cy, 0, cx, cy, L * 3.2);                                    // цветное свечение вокруг
        g.addColorStop(0, `rgba(${rgb},${0.85 * alpha})`); g.addColorStop(0.3, `rgba(${rgb},${0.35 * alpha})`); g.addColorStop(1, `rgba(${rgb},0)`);
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, L * 3.2, 0, TAU); ctx.fill();
        if (ig > 0) {                                                                                    // белая вспышка
            g = ctx.createRadialGradient(cx, cy, 0, cx, cy, L * 4.5);
            g.addColorStop(0, `rgba(255,255,255,${0.9 * igE * (1 - fade)})`); g.addColorStop(1, 'rgba(255,255,255,0)');
            ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, L * 4.5, 0, TAU); ctx.fill();
        }
        ctx.save();
        ctx.lineCap = 'round';
        const path = () => { ctx.beginPath(); ray(cx, cy, Lr, 0); ray(cx, cy, Lr, Math.PI / 2); ray(cx, cy, Lr * 0.62, Math.PI / 4); ray(cx, cy, Lr * 0.62, -Math.PI / 4); };
        ctx.globalAlpha = alpha * 0.6; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3.6 + 1.4 * igE; path(); ctx.stroke();   // белая подложка: цветной луч виден на цветном фоне
        ctx.globalAlpha = alpha; ctx.strokeStyle = `rgb(${mix(col, WHITE, 0.25).join(',')})`; ctx.shadowColor = `rgb(${rgb})`; ctx.shadowBlur = LITE ? 0 : 16;
        ctx.lineWidth = 1.8 + 1.2 * igE; path(); ctx.stroke();
        const core = L * 0.16 + 30 * collapse;                                                           // ядро раздувается
        ctx.shadowColor = '#fff'; ctx.shadowBlur = LITE ? 0 : 20 + 40 * collapse; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(cx, cy, core, 0, TAU); ctx.fill();
        ctx.shadowBlur = 0; ctx.strokeStyle = `rgba(${rgb},${1 - collapse})`; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(cx, cy, core, 0, TAU); ctx.stroke();
        ctx.restore();
    }

    function build(w, h) {
        W = w; H = h; stars = [];
        const area = W * H, add = (n, kind, size) => {
            for (let i = 0; i < n; i++) {
                stars.push({ x: rnd(0, W), y: rnd(0, H), kind, size: size(), ph: rnd(0, TAU), sp: rnd(0.8, 2.4), fl: rnd(5, 12), ph2: rnd(0, TAU), a: rnd(0.6, 1) });
            }
        };
        add(Math.round(area / 11000), 0, () => rnd(1, 2.4));        // точки
        add(Math.round(area / 60000), 1, () => rnd(6, 11));         // малые четырёхлучевые
        add(Math.round(area / 330000), 2, () => rnd(22, 42));       // крупные восьмилучевые
    }
    fitCanvas(cv, ctx, build, LITE ? 1.5 : 2);

    function ray(x, y, len, rot) {
        ctx.moveTo(x - Math.cos(rot) * len, y - Math.sin(rot) * len);
        ctx.lineTo(x + Math.cos(rot) * len, y + Math.sin(rot) * len);
    }
    (function frame(now) {
        if (!running) return;
        ctx.clearRect(0, 0, W, H);
        const t = (now - hero.born) / 1000, z = 1 + 1.3 * zoom * zoom, cx = W / 2, cy = H / 2;
        ctx.lineCap = 'round'; ctx.strokeStyle = '#fff'; ctx.fillStyle = '#fff';
        for (const s of stars) {
            const x = cx + (s.x - cx) * z, y = cy + (s.y - cy) * z;
            if (x < -60 || x > W + 60 || y < -60 || y > H + 60) continue;
            const tw = 0.5 + 0.5 * Math.sin(t * s.sp + s.ph);          // медленное «дыхание»
            const fl = 0.5 + 0.5 * Math.sin(t * s.fl + s.ph2);         // быстрое лёгкое мерцание
            ctx.globalAlpha = Math.min(1, s.a * (0.3 + 0.55 * tw + 0.25 * fl));
            if (s.kind === 0) { ctx.beginPath(); ctx.arc(x, y, s.size * (0.8 + 0.25 * tw + 0.1 * fl), 0, TAU); ctx.fill(); continue; }
            const L = s.size * (0.8 + 0.3 * tw + 0.12 * fl);
            ctx.shadowColor = 'rgba(255,255,255,.9)'; ctx.shadowBlur = LITE ? 0 : s.kind === 2 ? 10 : 5;
            ctx.lineWidth = s.kind === 2 ? 1.3 : 1;
            ctx.beginPath(); ray(x, y, L, 0); ray(x, y, L, Math.PI / 2);
            if (s.kind === 2) { ray(x, y, L * 0.62, Math.PI / 4); ray(x, y, L * 0.62, -Math.PI / 4); }
            ctx.stroke();
            ctx.beginPath(); ctx.arc(x, y, Math.max(1.4, L * 0.1), 0, TAU); ctx.fill();
            ctx.shadowBlur = 0;
        }
        ctx.globalAlpha = 1;
        drawHero(now, t);
        drawWindow();
        requestAnimationFrame(frame);
    })(performance.now());

    // Телефон: окно-логотип рисуем здесь же, на холсте: готовая картинка сцены обрезается контуром знака (clip по Path2D) — один drawImage за кадр
    function drawWindow() {
        if (!win || win.s < 1e-4) return;
        ctx.save();
        ctx.globalAlpha = 1; ctx.shadowBlur = 0;
        ctx.translate(W / 2, H / 2); ctx.scale(win.s, win.s); ctx.translate(-win.px, -win.py);
        ctx.clip(win.path);
        ctx.setTransform(1, 0, 0, 1, 0, 0);                         // дальше — пиксели холста: сцена собрана в его разрешении
        ctx.drawImage(win.bg, 0, 0);
        ctx.restore();
    }

    return {
        setZoom: (v) => { zoom = v; },
        ignite: (cb) => { hero.igStart = performance.now(); hero.cb = cb; },   // вспышка звезды; по её окончании вызывается cb
        stop: () => { running = false; },
        openWindow: (bg, path) => { win = { bg, path, s: 0, px: 0, py: 0 }; },
        setWindow: (s, px, py) => { if (win) { win.s = s; win.px = px; win.py = py; } },
    };
}

(function initScene() {
    const root = document.documentElement;
    const loader = $('loader'), site = $('site'), flash = $('flash'), burst = $('burst'), word = $('word'), box = $('formBox'), section = $('form');
    const hero = document.querySelector('.hero');
    const stages = document.querySelectorAll('.stage');
    const clearStages = () => stages.forEach((s) => s.classList.add('is-clear'));
    const showForm = () => { box.classList.add('is-solid'); section.classList.add('is-solid'); word.classList.add('is-lit'); };   // с формой логотип начинает светиться

    const LOGO_RATIO = 211 / 141;                                   // пропорция логотипа (ширина / высота)
    const CLEAR = 80 / 141;                                         // охранное поле = высота знака (80 из 141 единиц высоты логотипа)

    // Итоговое место логотипа: над формой по центру, сверху и снизу — охранные поля, равные высоте знака
    let x1, y1;
    function measure() {
        const vw = innerWidth, vh = viewH();
        LAYOUT.narrow = vw <= 800;
        if (LAYOUT.narrow) {                                                                // телефон: логотип сверху, форма — карточка внизу, между ними сцена
            const w1 = Math.round(Math.min(136, vw * 0.35)), h1 = w1 / LOGO_RATIO, clear = h1 * CLEAR;
            hero.style.setProperty('--hero-top', Math.round(clear * 2 + h1) + 'px');
            const f = section.getBoundingClientRect(), h = hero.getBoundingClientRect();
            word.style.width = w1 + 'px';
            x1 = f.left - h.left + f.width / 2 - w1 / 2;
            y1 = clear;
            // промежуток между логотипом и формой (в координатах экрана при прокрутке 0): тут летают огоньки и появляется «Ещё не время»
            LAYOUT.gapTop = clear * 2 + h1;
            LAYOUT.gapBottom = Math.max(LAYOUT.gapTop + 120, f.top + scrollY);
            document.documentElement.style.setProperty('--note-y', Math.round((LAYOUT.gapTop + LAYOUT.gapBottom) / 2) + 'px');
            return;
        }
        const room = Math.max(0, vh - section.offsetHeight - 40);                          // место над формой
        const w1 = Math.min(260, Math.max(110, (room / (1 + 2 * CLEAR)) * LOGO_RATIO));
        const h1 = w1 / LOGO_RATIO, clear = h1 * CLEAR;
        hero.style.setProperty('--hero-top', Math.round(clear * 2 + h1) + 'px');          // форма опускается, освобождая место
        const f = section.getBoundingClientRect(), h = hero.getBoundingClientRect();
        word.style.width = w1 + 'px';
        x1 = f.left - h.left + f.width / 2 - w1 / 2;
        y1 = f.top - h.top - clear - h1;
    }
    const place = () => { word.style.transform = `translate(${x1}px, ${y1}px)`; };
    measure(); place();
    addEventListener('resize', () => { measure(); place(); });

    if (REDUCED) word.querySelector('svg').pauseAnimations();       // без переливания знака

    if (REDUCED || !root.classList.contains('loading')) {          // без анимации: сразу итоговое состояние
        loader.remove(); flash.remove(); burst.remove();
        clearStages();
        showForm();
        return;
    }

    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    scrollTo(0, 0);
    clearStages();                                                  // сайт под окном уже «чистый» (пока скрыт, переходы доиграют)

    /* Окно-логотип: clip-path по контуру знака. pivot — точка знака, которая стоит в центре экрана:
       сначала центр логотипа, потом центр большого круга — так круг в итоге заливает весь экран */
    const SIGN = { cx: 105.3, cy: 40, bigX: 133.9, bigY: 40, bigR: 40, w: 136.6 };
    const clipPath = $('siteClipPath');
    const SIGN_D = word.querySelectorAll('svg path')[1].getAttribute('d');
    clipPath.setAttribute('d', SIGN_D);
    const smooth = (v) => v * v * (3 - 2 * v);
    const lerp = (a, b, k) => a + (b - a) * k;

    function setWindow(u, open = 1) {                               // u: 0…1 — прогресс приближения; open: 0…1 — раскрытие из точки света
        const half = Math.hypot(innerWidth, LITE ? viewH() : innerHeight) / 2;
        const s0 = SCENE.zoomStartWidth / SIGN.w, s1 = (half * 1.08) / SIGN.bigR;           // конечный масштаб: круг покрывает экран с запасом
        const e = Math.pow(u, 1.3);                                // ускорение к концу
        const grow = 0.04 + 0.96 * (1 - Math.pow(1 - clamp01(open), 3));                 // логотип «выплёскивается» из точки
        const s = Math.exp(lerp(Math.log(s0), Math.log(s1), e)) * grow;   // рост по экспоненте: выглядит как равномерное приближение
        const p = smooth(clamp01((u - 0.3) / 0.7));
        const px = lerp(SIGN.cx, SIGN.bigX, p), py = lerp(SIGN.cy, SIGN.bigY, p);
        if (LITE) stars.setWindow(s, px, py);                       // телефон: окно рисуется на холсте загрузчика
        else clipPath.setAttribute('transform', `translate(${innerWidth / 2} ${innerHeight / 2}) scale(${s}) translate(${-px} ${-py})`);
    }

    /* Телефон: картинка сцены для окна. Собираем один раз в разрешении холста из тех же слоёв фона, что и на странице
       (положение каждого слоя берём из вёрстки, поэтому окно совпадает с сайтом, который появится после вспышки) */
    function buildWindowBg() {
        const cv = $('loaderStars'), k = cv.width / innerWidth, w = cv.width / k, h = cv.height / k;
        const off = document.createElement('canvas'); off.width = cv.width; off.height = cv.height;
        const g = off.getContext('2d');
        g.scale(k, k);
        g.fillStyle = '#1b1233'; g.fillRect(0, 0, w, h);
        const draw = (img) => {
            const iw = img.naturalWidth, ih = img.naturalHeight;
            if (!iw) return;
            const bx = img.offsetLeft, by = img.offsetTop, bw = img.offsetWidth, bh = img.offsetHeight;
            if (getComputedStyle(img).objectFit === 'cover') {       // как object-fit: cover; object-position: 50% 100%
                const sc = Math.max(bw / iw, bh / ih), dw = iw * sc, dh = ih * sc;
                g.drawImage(img, bx + (bw - dw) / 2, by + bh - dh, dw, dh);
            } else g.drawImage(img, bx, by, bw, bh);
        };
        document.querySelectorAll('.bg .plx img').forEach(draw);
        const gr = g.createLinearGradient(0, 0, 0, h);              // то же затемнение сверху и снизу, что .bg::after на телефоне
        gr.addColorStop(0, 'rgba(27,18,51,.3)'); gr.addColorStop(0.26, 'rgba(27,18,51,0)'); gr.addColorStop(0.6, 'rgba(27,18,51,0)'); gr.addColorStop(1, 'rgba(27,18,51,.3)');
        g.fillStyle = gr; g.fillRect(0, 0, w, h);
        document.querySelectorAll('.bg-front .plx img').forEach(draw);
        return off;
    }

    const stars = startStars($('loaderStars'));

    // ждём шрифты и загрузку страницы, но не меньше loaderMinMs
    const t0 = performance.now();
    let loaded = false;
    Promise.all([
        document.fonts ? document.fonts.ready : 0,
        new Promise((r) => (document.readyState === 'complete' ? r() : addEventListener('load', r))),
    ]).then(() => { loaded = true; });
    setTimeout(() => { loaded = true; }, SCENE.loaderMaxMs);

    function zoom() {
        burst.animate([{ opacity: 1, transform: 'translate(-50%, -50%) scale(.7)' }, { opacity: 0, transform: 'translate(-50%, -50%) scale(2.4)' }],
            { duration: SCENE.openMs + 250, easing: 'ease-out', fill: 'forwards' });                 // свет, из которого выходит логотип
        if (LITE) {
            stars.openWindow(buildWindowBg(), new Path2D(SIGN_D));  // телефон: окно-логотип на холсте, сама страница остаётся скрытой до вспышки (см. finish)
            setWindow(0, 0);
        } else {
            setWindow(0, 0);
            site.style.clipPath = 'url(#siteClip)';                 // перебивает html.loading .site
            document.dispatchEvent(new CustomEvent('scene:start')); // снег и искры начинают работать уже внутри окна
        }
        const dur = LITE ? SCENE.liteZoomMs : SCENE.zoomMs, from = 0.78;
        const z0 = performance.now();
        (function frame(now) {
            const u = clamp01((now - z0) / dur);
            setWindow(u, (now - z0) / SCENE.openMs);
            stars.setZoom(u);
            flash.style.opacity = u > from ? Math.pow((u - from) / (1 - from), 1.7) : 0;            // вспышка нарастает к концу до полной белизны
            if (u < 1) return requestAnimationFrame(frame);
            finish();
        })(z0);
    }

    function finish() {                                             // экран залит окном и вспышкой: убираем декорации
        measure(); place();                                         // шрифты уже есть → высота формы точная
        site.style.clipPath = 'none';
        root.classList.remove('loading');                           // логотип плавно появляется над формой
        loader.remove(); burst.remove(); stars.stop();
        flash.animate([{ opacity: 1 }, { opacity: 1, offset: 0.2 }, { opacity: 0 }], { duration: SCENE.flashOutMs, easing: 'ease-out', fill: 'forwards' })   // немного держится и гаснет
            .onfinish = () => flash.remove();
        if (LITE) document.dispatchEvent(new CustomEvent('scene:start'));   // на телефоне снег и искры включаем, когда сайт уже виден
        setTimeout(showForm, SCENE.formDelayMs);
    }

    (function wait(now) {
        if (loaded && now - t0 >= SCENE.loaderMinMs) return stars.ignite(zoom);   // звезда вспыхивает — и из неё вырастает логотип
        requestAnimationFrame(wait);
    })(t0);
})();

/* 3. Параллакс фона: слои сдвигаются за курсором тем сильнее, чем они ближе; в покое — лёгкий «дрейф камеры».
      У каждого слоя своя инерция: дальние запаздывают, ближние отзываются быстрее — отсюда ощущение глубины */
(function initParallax() {
    const layers = [...document.querySelectorAll('.plx')].map((el) => ({
        el, img: el.querySelector('img'), depth: Number(el.dataset.depth), cx: 0, cy: 0, mx: 0, my: 0, scale: 1,
    }));
    if (!layers.length || REDUCED) return;
    layers.forEach((l) => l.el.style.setProperty('--d', l.depth));
    if (LITE) return;                       // на телефоне слои статичны (качается только ветка — CSS @keyframes sway): без JS-цикла на каждый кадр

    const RANGE = { x: 0.05, y: 0.035 };    // сдвиг ближнего слоя на краю экрана, доля ширины/высоты
    const DRIFT = 0.2;                      // сила дрейфа в покое (0 — выключить)
    let W, H, px = 0, py = 0;               // px, py — курсор в диапазоне -1…1

    function fit() {
        W = innerWidth; H = viewH();
        for (const l of layers) {
            l.el.style.setProperty('--d', l.depth);
            l.mx = W * RANGE.x * l.depth; l.my = H * RANGE.y * l.depth;
            l.scale = 1 + Math.max((2 * l.mx) / W, (2 * l.my) / H) + 0.01;      // запас, чтобы края не показывались
        }
    }
    fit();
    addEventListener('resize', fit);

    addEventListener('pointermove', (e) => {
        if (e.pointerType === 'touch') return;
        px = (e.clientX / W - 0.5) * 2; py = (e.clientY / H - 0.5) * 2;
    }, { passive: true });
    document.documentElement.addEventListener('mouseleave', () => { px = 0; py = 0; });

    const clamp = (v) => Math.max(-1, Math.min(1, v));
    let last = performance.now();
    (function frame(now) {
        const dt = Math.min(0.05, (now - last) / 1000); last = now;
        const t = now / 1000;
        const tx = clamp(px + DRIFT * (Math.sin(t * 0.23) * 0.9 + Math.sin(t * 0.11 + 1) * 0.5));
        const ty = clamp(py + DRIFT * Math.cos(t * 0.19) * 0.6);
        for (const l of layers) {
            const k = 1 - Math.exp(-dt * (1.6 + l.depth * 2.4));
            l.cx += (tx - l.cx) * k; l.cy += (ty - l.cy) * k;
            l.img.style.transform = `translate3d(${(-l.cx * l.mx).toFixed(2)}px, ${(-l.cy * l.my).toFixed(2)}px, 0) scale(${l.scale.toFixed(4)})`;
        }
        requestAnimationFrame(frame);
    })(last);
})();

/* 4. Снег: падает по всему экрану; форма при отправке рассыпается на снежинки */
(function initSnow() {
    const cv = $('snow');
    if (!cv || REDUCED) return;
    const ctx = cv.getContext('2d');
    const flakes = [], bits = [];
    let W, H;

    function make(anywhere) {
        const near = Math.random() < 0.2, r = near ? rnd(3.2, 6) : rnd(1.1, 3.1);
        return {
            x: rnd(0, W), y: anywhere ? rnd(-20, H) : rnd(-30, -5), r, near,
            vy: rnd(21, 39) * (near ? 1.7 : 0.8 + r * 0.2),
            ph: rnd(0, 6.28), sw: rnd(0.3, 0.9), amp: rnd(8, 24), vx: 0, a: near ? rnd(0.32, 0.55) : rnd(0.6, 1),
        };
    }
    fitCanvas(cv, ctx, (w, h) => {
        W = w; H = h;
        const n = LITE ? Math.round(Math.min(80, Math.max(48, W / 6))) : Math.round(Math.min(290, Math.max(110, W / 6.5)));
        while (flakes.length < n) flakes.push(make(true));
        flakes.length = n;
    }, LITE ? 1.25 : 2);                                            // снег мягкий — на телефоне хватает 1.25 пикселя на пиксель экрана

    // мягкая точка: один раз рисуем размытый кружок и потом только масштабируем (края без «зубцов», дешевле градиентов)
    const dot = document.createElement('canvas'); dot.width = dot.height = 64;
    (function () {
        const g = dot.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
        gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,.92)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    })();

    function star(x, y, r, rot) {                                   // шестилучевая снежинка
        ctx.beginPath();
        for (let i = 0; i < 3; i++) {
            const a = rot + i * Math.PI / 3;
            ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
            ctx.lineTo(x - Math.cos(a) * r, y - Math.sin(a) * r);
        }
        ctx.stroke();
    }

    // форма рассыпается: частицы вылетают из площади блока, замедляются и потом падают как обычный снег
    function burst(rect) {
        const cx = (rect.left + rect.right) / 2, cy = (rect.top + rect.bottom) / 2;
        for (let i = 0; i < (LITE ? 90 : 150); i++) {
            const x = rnd(rect.left, rect.right), y = rnd(rect.top, rect.bottom);
            const ang = Math.atan2(y - cy, x - cx) + rnd(-0.8, 0.8), sp = rnd(8, 60);       // лёгкий разлёт, без «взрыва»
            const d = ((y - rect.top) / rect.height) * 0.7 + rnd(0, 0.5);                  // волна сверху вниз: у каждой своя задержка
            bits.push({
                x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp * 0.5 + rnd(5, 20),
                r: rnd(2, 6), rot: rnd(0, 3), vr: rnd(-1, 1), life: 0, max: rnd(3.2, 5.5), d,
                col: Math.random() < 0.75 ? '255,255,255' : SPARK_COLORS[Math.floor(Math.random() * 3)].join(','),
            });
        }
    }
    document.addEventListener('form:shatter', (e) => burst(e.detail));
    document.addEventListener('scene:start', () => cv.classList.add('is-on'));

    startOnScene((dt, now) => {
        const wind = Math.sin(now / 5200) * 14;
        ctx.clearRect(0, 0, W, H);

        for (const f of flakes) {
            f.y += f.vy * dt; f.ph += f.sw * dt;
            f.vx += ((Math.sin(f.ph) * f.amp * 0.5 + wind) - f.vx) * Math.min(1, dt * 1.6);   // боковой снос с инерцией — без рывков
            f.x += f.vx * dt;
            if (f.y > H + 12) Object.assign(f, make(false));
            if (f.x < -20) f.x = W + 10; else if (f.x > W + 20) f.x = -10;
            const d = f.near ? f.r * 4.6 : f.r * 3.4;                 // близкие снежинки — крупные и размытые
            ctx.globalAlpha = f.a;
            ctx.drawImage(dot, f.x - d / 2, f.y - d / 2, d, d);
        }
        ctx.globalAlpha = 1;

        ctx.lineWidth = 1.3; ctx.lineCap = 'round';
        for (let i = bits.length - 1; i >= 0; i--) {
            const b = bits[i]; b.life += dt;
            if (b.life > b.max) { bits.splice(i, 1); continue; }
            const k = Math.exp(-0.9 * dt);
            b.vx *= k; b.vy = b.vy * k + 22 * dt;                   // плавно тормозят и медленно опускаются
            b.x += b.vx * dt + Math.sin(b.life * 1.6 + b.rot * 3) * 0.25; b.y += b.vy * dt; b.rot += b.vr * dt;
            const t = b.life / b.max, a = b.life < b.d ? 0 : Math.min(1, (b.life - b.d) * 1.8) * (1 - t * t * t);
            ctx.strokeStyle = `rgba(${b.col},${a.toFixed(2)})`; ctx.shadowColor = `rgba(${b.col},.9)`; ctx.shadowBlur = LITE ? 0 : 8;
            star(b.x, b.y, b.r, b.rot);
        }
        ctx.shadowBlur = 0;
    });
})();

/* 5. Искры: три светящихся огонька. Курсор рядом — свечение ярче, огоньки уклоняются.
      «Вихрь» курсором — кружатся быстрее, сливаются в свет, на миг проявляется силуэт, затем «Ещё не время» */
(function initSparks() {
    const cv = $('sparks');
    if (!cv || REDUCED) return;
    const ctx = cv.getContext('2d');
    let W, H, S, S2, hx, hy;
    // координаты картинки → экран (cover по центру)
    const toX = (x) => (W - IMG.w * S) / 2 + x * S;
    const toY = (y) => (H - IMG.h * S) / 2 + y * S;
    // где летают огоньки: на десктопе — на месте маскота в картинке, на телефоне — в промежутке между логотипом и формой
    const placeHome = () => {
        if (LAYOUT.narrow) { hx = W / 2; hy = (LAYOUT.gapTop + LAYOUT.gapBottom) / 2; }
        else { hx = toX(HOME.x); hy = toY(HOME.y); }
    };
    fitCanvas(cv, ctx, (w, h) => {
        W = w; H = h;
        S = Math.max(W / IMG.w, H / IMG.h); S2 = Math.min(1.35, Math.max(0.7, S));
        placeHome();
    }, LITE ? 1 : 2);                                               // свет мягкий — на телефоне 1 пиксель на пиксель экрана
    document.addEventListener('scene:start', () => cv.classList.add('is-on'));

    const sparks = SPARK_COLORS.map((rgb, i) => ({
        rgb, i, x: hx + rnd(-60, 60), y: hy + rnd(-60, 60), vx: 0, vy: 0, boost: 0,
        f1: rnd(0.35, 0.6), f2: rnd(0.5, 0.9), f3: rnd(0.3, 0.55), ph: i * 2.094, ra: rnd(0.9, 1.15), tr: [], tw: rnd(0, 6),
    }));
    const dust = [];
    const P = { x: -1e4, y: -1e4, on: false };                      // курсор
    const NEED = TAU * 0.85;                                         // сколько оборотов курсора считается «вихрем»
    let lastAng = null, vort = 0, swirl = 0, spin = 0, t = 0;

    // силуэт: белая картинка красится градиентом цветов проекта; точки для рассыпания берём из неё же
    const sil = { img: new Image(), c: null, pts: [], ok: false };
    sil.img.onload = () => {
        const c = document.createElement('canvas'); c.width = sil.img.width; c.height = sil.img.height;
        const g = c.getContext('2d'); g.drawImage(sil.img, 0, 0);
        try {                                                       // при открытии с диска (file://) пиксели читать нельзя — берём общую форму
            const px = g.getImageData(0, 0, c.width, c.height).data;
            for (let y = 0; y < c.height; y += 6) for (let x = 0; x < c.width; x += 6) if (px[(y * c.width + x) * 4 + 3] > 140) sil.pts.push([x / c.width, y / c.height]);
        } catch (e) {
            for (let i = 0; i < 400; i++) { const a = rnd(0, TAU), r = Math.sqrt(Math.random()); sil.pts.push([0.5 + Math.cos(a) * r * 0.45, 0.5 + Math.sin(a) * r * 0.45]); }
        }
        g.globalCompositeOperation = 'source-in';
        const gr = g.createLinearGradient(0, 0, c.width, c.height);
        gr.addColorStop(0, '#f58d38'); gr.addColorStop(0.5, '#ec529d'); gr.addColorStop(1, '#7aa8ff');
        g.fillStyle = gr; g.fillRect(0, 0, c.width, c.height);
        sil.c = c; sil.ok = true;
    };
    sil.img.src = SIL.src;

    // рамка и центр силуэта (ширина берётся из пропорций картинки — так, как он рисуется)
    const silBox = () => {
        if (LAYOUT.narrow) {                                        // телефон: силуэт по центру промежутка, высотой с него
            const h = Math.max(170, Math.min(300, (LAYOUT.gapBottom - LAYOUT.gapTop) * 0.95)), w = sil.ok ? h * (sil.c.width / sil.c.height) : h;
            return { x: hx - w / 2, y: hy - h / 2, w, h };
        }
        const h = SIL.h * S, w = sil.ok ? h * (sil.c.width / sil.c.height) : SIL.w * S;
        return { x: toX(SIL.x), y: toY(SIL.y), w, h };
    };
    const silCenter = () => { const b = silBox(); return { x: b.x + b.w / 2, y: b.y + b.h / 2 }; };

    // сценарий «вихря»: слияние → силуэт → удержание → рассыпание; cooldown — чтобы не срабатывало подряд
    const note = $('nottime');
    let T = -1, cooldown = 0, bloom = 0, silA = 0, said = false;
    function trigger() { T = 0; said = false; vort = 0; lastAng = null; }
    function dissolve() {
        const { x: x0, y: y0, w, h } = silBox(), c = silCenter();
        const pts = sil.ok && sil.pts.length ? sil.pts : [[0.5, 0.5]];
        for (let i = 0; i < (LITE ? 130 : 260); i++) {
            const p = pts[Math.floor(Math.random() * pts.length)];
            const x = x0 + p[0] * w, y = y0 + p[1] * h, a = Math.atan2(y - c.y, x - c.x) + rnd(-0.6, 0.6), sp = rnd(30, 260) * S2;
            dust.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 20, life: 0, max: rnd(1.2, 2.6), r: rnd(1.5, 4.2), rgb: SPARK_COLORS[Math.floor(Math.random() * 3)] });
        }
        sparks.forEach((s) => { const a = rnd(0, TAU), sp = rnd(500, 800) * S2; s.vx = Math.cos(a) * sp; s.vy = Math.sin(a) * sp; s.x = c.x; s.y = c.y; s.tr.length = 0; });
    }

    // курсор мыши или палец: огоньки уклоняются; круговое движение копит «вихрь»
    function pointAt(x, y) {
        P.x = x; P.y = y; P.on = true;
        if (T >= 0 || cooldown > 0) { lastAng = null; return; }
        const dx = P.x - hx, dy = P.y - hy, r = Math.hypot(dx, dy);
        if (r > 40 * S2 && r < 460 * S2) {                          // круговое движение вокруг искорок копит «вихрь»
            const a = Math.atan2(dy, dx);
            if (lastAng !== null) { let d = a - lastAng; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; vort += d; }
            lastAng = a;
        } else lastAng = null;
    }
    const pointOff = () => { P.on = false; P.x = P.y = -1e4; lastAng = null; };
    addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch') pointAt(e.clientX, e.clientY); }, { passive: true });
    document.documentElement.addEventListener('mouseleave', pointOff);
    // палец: touch-события пассивные — прокрутке страницы не мешают (pointermove у пальца обрывается, как только начинается скролл)
    const onTouch = (e) => { const t = e.touches[0]; if (t) pointAt(t.clientX, t.clientY); };
    addEventListener('touchstart', onTouch, { passive: true });
    addEventListener('touchmove', onTouch, { passive: true });
    addEventListener('touchend', pointOff, { passive: true });
    addEventListener('touchcancel', pointOff, { passive: true });

    // Свечение: градиент рисуется один раз на цвет, потом только масштабируется (drawImage) —
    // сотни createRadialGradient за кадр (хвосты, пыль) убивали телефон. Вид тот же: белое ядро → цвет → прозрачность.
    const glowCache = {};
    function glowSprite(rgb) {
        const key = rgb.join();
        if (glowCache[key]) return glowCache[key];
        const c = document.createElement('canvas'); c.width = c.height = 128;
        const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
        gr.addColorStop(0, 'rgba(255,255,255,1)');
        gr.addColorStop(0.18, `rgba(${key},.95)`);
        gr.addColorStop(0.55, `rgba(${key},.22)`);
        gr.addColorStop(1, `rgba(${key},0)`);
        g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
        return (glowCache[key] = c);
    }
    function glowAt(x, y, r, rgb, a) {
        ctx.globalAlpha = Math.min(1, a);
        ctx.drawImage(glowSprite(rgb), x - r, y - r, r * 2, r * 2);
    }

    function drawSilhouette(now) {
        const { x: x0, y: y0, w, h } = silBox();
        ctx.save();
        ctx.globalAlpha = silA * (0.24 + 0.05 * Math.sin(now / 90));
        ctx.shadowColor = 'rgba(255,140,200,.8)'; ctx.shadowBlur = 34 * S2;
        ctx.drawImage(sil.c, x0, y0, w, h);
        ctx.globalAlpha = silA * 0.1; ctx.shadowBlur = 70 * S2; ctx.drawImage(sil.c, x0, y0, w, h);
        ctx.restore();
    }

    function stepSpark(s, dt) {
        // цель: плавная «восьмёрка» вокруг HOME; при вихре — кольцо, которое крутится и сжимается; при слиянии — центр
        let rx = 150 * S * s.ra, ry = 120 * S * s.ra;
        if (LAYOUT.narrow) { rx = Math.min(rx, W * 0.3); ry = Math.min(ry, (LAYOUT.gapBottom - LAYOUT.gapTop) * 0.3); }   // не вылетаем за экран и не лезем под логотип и форму
        const fx = hx + rx * Math.cos(t * s.f1 + s.ph) + rx * 0.35 * Math.cos(t * s.f2 * 2.3 + s.ph * 2);
        const fy = hy + ry * Math.sin(t * s.f3 + s.ph * 1.3) + ry * 0.3 * Math.sin(t * s.f2 * 1.7);
        const rr = (190 - 90 * swirl) * S * s.ra, ang = spin + s.ph + s.i * 0.4;
        let tx = fx + (hx + Math.cos(ang) * rr - fx) * swirl, ty = fy + (hy + Math.sin(ang) * rr * 0.8 - fy) * swirl;
        let k = 7, c = 3.4;
        if (T >= 0 && T < 2.6) { const m = clamp01(T / 0.9), c0 = silCenter(); tx += (c0.x - tx) * m; ty += (c0.y - ty) * m; k = 14; c = 6; }

        let ax = (tx - s.x) * k - s.vx * c, ay = (ty - s.y) * k - s.vy * c, hov = 0;
        if (P.on) {                                                 // курсор: свечение ярче, искорка уклоняется
            const dx = s.x - P.x, dy = s.y - P.y, d = Math.hypot(dx, dy), R = 190 * S2;
            if (d < R) { hov = 1 - d / R; const push = 5200 * hov * hov * (1 - swirl) * S2; ax += (dx / (d || 1)) * push; ay += (dy / (d || 1)) * push; }
        }
        s.boost += (hov - s.boost) * Math.min(1, dt * 6);
        s.vx += ax * dt; s.vy += ay * dt; s.x += s.vx * dt; s.y += s.vy * dt;
        s.tw += dt * 5;

        s.tr.push({ x: s.x, y: s.y }); if (s.tr.length > (LITE ? 14 + Math.round(10 * swirl) : 34 + Math.round(34 * swirl))) s.tr.shift();      // при вихре хвосты длиннее
        const lit = 1 + 0.55 * s.boost + 1.0 * swirl + 0.35 * bloom;
        for (let j = 0; j < s.tr.length; j++) {                     // мерцающий хвост
            const p = s.tr[j], q = j / s.tr.length;
            glowAt(p.x, p.y, (8 + 22 * q) * S2 * SPARK_SIZE * lit * 0.8, s.rgb, 0.1 + 0.34 * q * lit * 0.6);
        }
        glowAt(s.x, s.y, 170 * S2 * SPARK_SIZE * lit, s.rgb, 0.24 + 0.14 * s.boost + 0.32 * swirl + 0.2 * bloom);                              // мягкий свет вокруг
        glowAt(s.x, s.y, (30 + 7 * Math.sin(s.tw)) * S2 * SPARK_SIZE * (1 + 0.35 * s.boost + 0.8 * swirl), s.rgb, 1);          // ядро
        if (Math.random() < (0.5 + 2.2 * swirl) * (LITE ? 0.5 : 1)) dust.push({ x: s.x + rnd(-4, 4), y: s.y + rnd(-4, 4), vx: rnd(-30, 30), vy: rnd(-40, 10), life: 0, max: rnd(0.7, 1.6), r: rnd(1, 2.6), rgb: s.rgb });
    }

    startOnScene((dt, now) => {
        placeHome();                                                // макет мог поменяться (шрифты, поворот экрана)
        t += dt;
        if (cooldown > 0) cooldown -= dt;
        vort *= Math.exp(-0.32 * dt);                                // вихрь затухает, если кружить лениво
        swirl += ((T >= 0 ? 1 : clamp01(Math.abs(vort) / NEED)) - swirl) * Math.min(1, dt * 4);
        if (T < 0 && swirl > 0.04) spin += Math.sign(vort || 1) * swirl * 11 * dt;
        if (T < 0 && Math.abs(vort) > NEED) trigger();

        if (T >= 0) {
            T += dt;
            bloom = T < 1.1 ? Math.pow(T / 1.1, 2) : T < 2.6 ? 1 : Math.max(0, 1 - (T - 2.6) / 0.7);
            silA = T < 1.0 ? 0 : T < 1.45 ? (T - 1.0) / 0.45 : T < 2.6 ? 1 : Math.max(0, 1 - (T - 2.6) / 0.5);
            if (T > 2.6 && !said) {
                said = true; dissolve();
                if (note) { note.classList.add('is-on'); setTimeout(() => note.classList.remove('is-on'), 3600); }
            }
            if (T > 3.4) { T = -1; cooldown = 7; swirl = 0; vort = 0; silA = 0; bloom = 0; }
        } else bloom *= Math.exp(-3 * dt);

        ctx.clearRect(0, 0, W, H);
        ctx.globalCompositeOperation = 'lighter';
        if (silA > 0.01 && sil.ok) drawSilhouette(now);
        for (const s of sparks) stepSpark(s, dt);
        if (swirl > 0.05) glowAt(hx, hy, (70 + 150 * swirl) * S2, [255, 170, 210], 0.28 * swirl * swirl);   // в центре вихря разгорается свет
        if (bloom > 0.02) { const c = silCenter(); glowAt(c.x, c.y, (90 + 110 * bloom) * S2, [255, 170, 210], Math.min(0.45, bloom * 0.4)); }   // яркое свечение слияния

        for (let i = dust.length - 1; i >= 0; i--) {                // пылинки
            const d = dust[i]; d.life += dt;
            if (d.life > d.max || dust.length > (LITE ? 200 : 520)) { dust.splice(i, 1); continue; }
            d.vx *= Math.exp(-1.2 * dt); d.vy = d.vy * Math.exp(-1.2 * dt) + 12 * dt;
            d.x += d.vx * dt; d.y += d.vy * dt;
            glowAt(d.x, d.y, d.r * 4 * S2, d.rgb, Math.pow(1 - d.life / d.max, 1.5) * 0.9);
        }
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
    });
})();

/* 6. Форма заявки */
(function initLeadForm() {
    const form = $('leadForm');
    const els = {
        consent: $('consentCheckbox'),
        submit: form.querySelector('.btn-submit'),
        status: $('formStatus'),
        toast: $('toast'),
        box: $('formBox'),
        done: $('formDone'),
        name: form.elements['name'],
        phone: form.elements['phone'],
        honeypot: form.elements['website'],
    };
    const pageLoadedAt = Date.now();
    let isSending = false;
    let toastTimer;

    [...form.children].forEach((el, i) => el.style.setProperty('--k', i));   // порядок поэтапного появления полей

    /* 6.1 Слоган: слова и буквы получают индекс для поочерёдного появления */
    function splitSlogan() {
        const line = els.done.querySelector('.fd-line');
        const word = els.done.querySelector('.fd-word');
        const words = line.textContent.trim().split(/\s+/);
        line.innerHTML = words.map((w, i) => `<span class="w" style="--i:${i}">${w}</span>`).join(' ');
        const letters = [...word.textContent.trim()];
        word.innerHTML = letters.map((ch, i) =>
            `<span class="l" style="--i:${words.length + i};--t:${(i / (letters.length - 1)).toFixed(2)};--r:${i % 2 ? 6 : -6}deg">${ch}</span>`
        ).join('');
    }

    // форма рассыпается на снежинки, на её месте всплывает слоган
    function showDone() {
        els.done.style.minHeight = els.box.offsetHeight + 'px';                              // чтобы страница не прыгала
        document.dispatchEvent(new CustomEvent('form:shatter', { detail: els.box.getBoundingClientRect() }));
        els.box.classList.add('is-leaving');
        setTimeout(() => {
            els.box.hidden = true;
            els.done.hidden = false;
            void els.done.offsetWidth;                                                       // перезапуск анимации
            els.done.classList.add('is-in');
        }, 1100);
    }

    /* 6.2 Уведомление */
    const TOAST_TITLES = { success: 'Заявка принята', warning: 'Нужно согласие', error: 'Что-то пошло не так' };

    function showToast(message, type = 'success', title) {
        clearTimeout(toastTimer);
        els.toast.dataset.type = type;
        els.toast.querySelector('.toast__title').textContent = title || TOAST_TITLES[type];
        els.toast.querySelector('.toast__text').textContent = message;
        els.toast.classList.remove('toast--visible');
        void els.toast.offsetWidth;                                                          // перезапуск анимации
        els.toast.classList.add('toast--visible');
        toastTimer = setTimeout(() => els.toast.classList.remove('toast--visible'), CONFIG.toastMs);
    }

    /* 6.3 Валидация */
    // Телефон: только цифры, пробелы, дефисы, скобки и «+» в начале; от 10 до 15 цифр
    function isValidPhone(value) {
        if (!/^\+?[\d\s\-()]+$/.test(value)) return false;
        const digits = value.replace(/\D/g, '');
        return digits.length >= 10 && digits.length <= 15;
    }

    // Нельзя ввести буквы и прочий мусор (в том числе вставкой и автозаполнением)
    els.phone.addEventListener('input', () => {
        let v = els.phone.value.replace(/[^\d+\s\-()]/g, '');
        v = v.replace(/(?!^)\+/g, '');                                                       // «+» только в начале
        if (v !== els.phone.value) els.phone.value = v;
        els.phone.removeAttribute('aria-invalid');
    });

    // кнопка всегда активна; без согласия нажатие покажет уведомление. Блокируем только на время отправки
    const updateButton = () => { els.submit.disabled = isSending; };

    /* 6.4 Отправка */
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
                headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
                body: JSON.stringify(payload),
                signal: controller.signal,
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
            els.phone.setAttribute('aria-invalid', 'true');
            els.phone.focus();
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
            consent: { given: true, version: CONFIG.consentVersion, givenAt: new Date().toISOString(), pageUrl: location.href },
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

/* 7. Футер: название можно закрасить курсором (два цвета, краска не исчезает).
      Закрашено целиком → вспышка, по слову пробегает градиент, слово снова белое — можно красить заново */
(function initFooterPaint() {
    const wrap = $('footMark'), canvas = $('fmPaint'), sweep = $('fmSweep');
    const base = wrap && wrap.querySelector('.fm-base');
    if (!base || REDUCED) return;

    const BRUSH = 0.03;                                             // радиус кисти в долях ширины слова (меньше = точнее)
    const DONE = 0.999;                                             // доля закрашенных клеток, после которой срабатывает финал
    const W = 211, H = 41, CELL = 0.5;
    const C1 = [245, 141, 56], C2 = [236, 82, 157];                 // оранжевый и розовый — только два цвета
    const d = base.getAttribute('d');

    // маска по форме букв (для холста и пробега градиента)
    const maskSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 100 ${W} ${H}" preserveAspectRatio="none"><path d="${d}"/></svg>`;
    wrap.style.setProperty('--fm-mask', `url("data:image/svg+xml,${encodeURIComponent(maskSvg)}")`);

    // сетка учёта: какие клетки лежат внутри букв и какие уже закрашены
    const gw = Math.round(W / CELL), gh = Math.round(H / CELL);
    const inside = new Uint8Array(gw * gh), painted = new Uint8Array(gw * gh);
    let total = 0, covered = 0;
    (function rasterize() {
        const cv = document.createElement('canvas'); cv.width = gw; cv.height = gh;
        const cx = cv.getContext('2d');
        cx.scale(gw / W, gh / H); cx.translate(0, -100);
        cx.fill(new Path2D(d));
        const px = cx.getImageData(0, 0, gw, gh).data;
        for (let i = 0; i < gw * gh; i++) if (px[i * 4 + 3] > 128) { inside[i] = 1; total++; }
    })();

    const ctx = canvas.getContext('2d');
    let cw = 0, ch = 0, dpr = 1, locked = false, last = null;

    function resize() {
        const r = wrap.getBoundingClientRect();
        dpr = Math.min(devicePixelRatio || 1, 2);
        cw = Math.round(r.width * dpr); ch = Math.round(r.height * dpr);
        canvas.width = cw; canvas.height = ch;
        painted.fill(0); covered = 0; last = null;
    }
    resize();
    if ('ResizeObserver' in window) {
        let w0 = wrap.clientWidth;
        new ResizeObserver(() => { if (wrap.clientWidth !== w0) { w0 = wrap.clientWidth; resize(); } }).observe(wrap);
    }

    function stamp(x, y, t) {
        const R = cw * BRUSH;
        const m = 0.5 + 0.5 * Math.sin((x / cw) * 3.2 + t * 0.0012);                         // плавное перетекание оранжевый ↔ розовый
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
            if (Math.hypot((c + 0.5) * CELL - ux, (r + 0.5) * CELL - uy) < ru) { painted[i] = 1; covered++; }
        }
    }
    function paintTo(clientX, clientY) {
        const r = wrap.getBoundingClientRect();
        const x = (clientX - r.left) * dpr, y = (clientY - r.top) * dpr, t = performance.now();
        if (last) {                                                                          // сплошной мазок: ставим кисть по всему отрезку
            const dist = Math.hypot(x - last.x, y - last.y), step = cw * BRUSH * 0.35;
            for (let s = step; s < dist; s += step) stamp(last.x + ((x - last.x) * s) / dist, last.y + ((y - last.y) * s) / dist, t);
        }
        stamp(x, y, t);
        last = { x, y };
        if (covered / total >= DONE) win();
    }

    wrap.addEventListener('pointerleave', () => { last = null; });
    wrap.addEventListener('pointercancel', () => { last = null; });      // телефон: браузер забрал жест под прокрутку — мазок обрывается
    wrap.addEventListener('pointerdown', (e) => { last = null; if (!locked) paintTo(e.clientX, e.clientY); });
    wrap.addEventListener('pointermove', (e) => {
        if (locked) return;
        if (e.pointerType !== 'mouse' && e.buttons === 0 && e.pressure === 0) return;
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
            { filter: glow(2.1, '236,82,157'), offset: 0.7 }, { filter: glow(1, '236,82,157') },
        ], { duration: 1700, easing: 'ease-in-out' });
        const run = sweep.animate(
            [{ opacity: 1, backgroundPosition: '90% 0' }, { opacity: 1, backgroundPosition: '10% 0' }],
            { duration: 1500, delay: 600, easing: 'cubic-bezier(.6,0,.3,1)', fill: 'both' });
        setTimeout(() => canvas.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 900, easing: 'ease-in-out', fill: 'forwards' }), 1800);
        setTimeout(() => {
            canvas.getAnimations().forEach((a) => a.cancel());
            run.cancel();
            ctx.clearRect(0, 0, cw, ch);
            painted.fill(0); covered = 0; last = null; locked = false;
        }, 2800);
    }
})();
