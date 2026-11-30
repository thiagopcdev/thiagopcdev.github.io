/* ==========================================================================
   Thiago Prado de Carvalho — uma história em commits
   Motor de rolagem + campo de partículas que muda de forma a cada capítulo.
   JavaScript puro, sem dependências.
   ========================================================================== */
(() => {
    'use strict';

    const root = document.documentElement;
    const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const FINE = matchMedia('(hover: hover) and (pointer: fine)').matches;
    const GITHUB_USER = 'thiagopcdev';

    // textos gerados pelo script, no idioma da página (<html lang>)
    const EN = (root.lang || '').toLowerCase().startsWith('en');
    const T = EN ? {
        locale: 'en-US',
        updated: (when) => `updated ${when}`,
        allTitle: 'See all repositories',
        allLine: 'The full history, commit by commit.',
        failTitle: 'See it on GitHub',
        failLine: "Couldn't load the list right now, but it's all there, commit by commit.",
    } : {
        locale: 'pt-BR',
        updated: (when) => `atualizado em ${when}`,
        allTitle: 'Ver todos os repositórios',
        allLine: 'O histórico completo, commit a commit.',
        failTitle: 'Veja direto no GitHub',
        failLine: 'Não consegui carregar a lista agora — mas está tudo lá, commit a commit.',
    };

    const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
    const lerp = (a, b, t) => a + (b - a) * t;
    const smooth = (t) => t * t * (3 - 2 * t);
    const $ = (s, el = document) => el.querySelector(s);
    const $$ = (s, el = document) => [...el.querySelectorAll(s)];

    /* ----------------------------------------------------------------------
       Texto: divisão em letras, palavras e caracteres "digitáveis"
       ---------------------------------------------------------------------- */

    $$('[data-chars]').forEach((el) => {
        const text = el.textContent;
        el.textContent = '';
        [...text].forEach((ch, i) => {
            const s = document.createElement('span');
            s.className = 'char';
            s.style.setProperty('--c', i);
            s.textContent = ch === ' ' ? ' ' : ch;
            el.appendChild(s);
        });
    });

    $$('[data-split]').forEach((el) => {
        let n = 0;
        const walk = (node) => {
            [...node.childNodes].forEach((child) => {
                if (child.nodeType === 3) {
                    const frag = document.createDocumentFragment();
                    child.textContent.split(/(\s+)/).forEach((part) => {
                        if (!part) return;
                        if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(' ')); return; }
                        const outer = document.createElement('span');
                        const inner = document.createElement('span');
                        outer.className = 'word';
                        inner.className = 'word__in';
                        inner.style.setProperty('--i', n++);
                        inner.textContent = part;
                        outer.appendChild(inner);
                        frag.appendChild(outer);
                    });
                    child.replaceWith(frag);
                } else if (child.nodeType === 1) {
                    walk(child);
                }
            });
        };
        walk(el);
    });

    const typed = $$('[data-typed]').map((el) => {
        const chars = [];
        const walk = (node) => {
            [...node.childNodes].forEach((child) => {
                if (child.nodeType === 3) {
                    const frag = document.createDocumentFragment();
                    [...child.textContent].forEach((ch) => {
                        const s = document.createElement('span');
                        s.className = 'ch';
                        s.textContent = ch;
                        chars.push(s);
                        frag.appendChild(s);
                    });
                    child.replaceWith(frag);
                } else if (child.nodeType === 1) {
                    walk(child);
                }
            });
        };
        walk(el);
        return { el, chars, shown: -1, term: el.closest('.term') };
    });

    function setTyped(t, amount) {
        const count = Math.round(clamp(amount) * t.chars.length);
        if (count === t.shown) return;
        t.chars.forEach((c, i) => {
            c.classList.toggle('on', i < count);
            c.classList.toggle('cur', i === count - 1 && count < t.chars.length);
        });
        t.shown = count;
    }

    /* ----------------------------------------------------------------------
       Revelações únicas (IntersectionObserver)
       ---------------------------------------------------------------------- */

    // números que contam até o valor final quando entram na tela
    function countUp(el) {
        const target = Number(el.dataset.count);
        const decimals = Number(el.dataset.decimals || 0);
        if (RM || !Number.isFinite(target)) return;
        const t0 = performance.now();
        const tick = (now) => {
            const p = clamp((now - t0) / 1600);
            el.textContent = (target * (1 - Math.pow(1 - p, 4))).toFixed(decimals);
            if (p < 1) requestAnimationFrame(tick);
        };
        el.textContent = (0).toFixed(decimals);
        requestAnimationFrame(tick);
    }

    const revealTargets = $$('.reveal, [data-split]');
    if ('IntersectionObserver' in window) {
        const io = new IntersectionObserver((entries) => {
            entries.forEach((e) => {
                if (!e.isIntersecting) return;
                e.target.classList.add('in');
                $$('[data-count]', e.target).forEach(countUp);
                io.unobserve(e.target);
            });
        }, { rootMargin: '0px 0px -12% 0px', threshold: 0.08 });
        revealTargets.forEach((el) => io.observe(el));
    } else {
        revealTargets.forEach((el) => el.classList.add('in'));
    }

    /* ----------------------------------------------------------------------
       Medidas e progresso de rolagem
       ---------------------------------------------------------------------- */

    let vw = innerWidth;
    let vh = innerHeight;
    let docH = 1;

    const pins = $$('[data-pin]').map((el) => ({ el, top: 0, h: 1, p: -1 }));
    const views = $$('[data-view]').map((el) => ({ el, top: 0, h: 1, p: -1, c: -1 }));
    const scenes = $$('[data-scene]').map((el) => ({
        el,
        anchor: $('[data-anchor]', el),
        shape: el.dataset.shape,
        color: el.dataset.color.split(',').map(Number),
        alpha: Number(el.dataset.alpha || 1),
        msg: el.dataset.msg || '',
        top: 0,
        bottom: 0,
    }));

    const skillsPin = pins.find((p) => p.el.classList.contains('skills'));
    const basePin = pins.find((p) => p.el.classList.contains('base'));
    const track = $('.skills__track');

    function measure() {
        vw = innerWidth;
        vh = innerHeight;
        const sy = scrollY;

        if (track && skillsPin && !RM) {
            const dist = Math.max(0, track.scrollWidth - vw);
            skillsPin.el.style.setProperty('--dist', dist.toFixed(1));
        }

        const rect = (o) => {
            const r = o.el.getBoundingClientRect();
            o.top = r.top + sy;
            o.h = Math.max(1, r.height);
        };
        pins.forEach(rect);
        views.forEach(rect);
        scenes.forEach((s) => {
            const r = s.el.getBoundingClientRect();
            s.top = r.top + sy;
            s.bottom = r.bottom + sy;
        });
        docH = Math.max(1, root.scrollHeight - vh);
        resizeCanvas();
    }

    /* ----------------------------------------------------------------------
       Partículas
       ---------------------------------------------------------------------- */

    const canvas = $('#cosmos');
    const ctx = canvas.getContext('2d');
    const N = RM ? 600 : (Math.min(innerWidth, innerHeight) < 700 ? 900 : 1700);
    let dpr = 1;

    function resizeCanvas() {
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = Math.round(vw * dpr);
        const h = Math.round(vh * dpr);
        if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
        }
    }

    function sortByAngle(arr) {
        const pts = [];
        for (let i = 0; i < arr.length; i += 2) pts.push([arr[i], arr[i + 1]]);
        pts.sort((a, b) => Math.atan2(a[1], a[0]) - Math.atan2(b[1], b[0]));
        pts.forEach((p, i) => { arr[i * 2] = p[0]; arr[i * 2 + 1] = p[1]; });
        return arr;
    }

    // Desenha a forma num canvas fora da tela e sorteia pontos sobre o traço.
    function sampleShape(draw) {
        const S = 240;
        const out = new Float32Array(N * 2);
        let lit = [];
        try {
            const c = document.createElement('canvas');
            c.width = c.height = S;
            const x = c.getContext('2d', { willReadFrequently: true });
            x.scale(S / 200, S / 200);
            x.strokeStyle = x.fillStyle = '#fff';
            x.lineWidth = 5;
            x.lineCap = x.lineJoin = 'round';
            draw(x);
            const data = x.getImageData(0, 0, S, S).data;
            for (let i = 0; i < S * S; i++) if (data[i * 4 + 3] > 110) lit.push(i);
        } catch (err) {
            lit = [];
        }
        for (let k = 0; k < N; k++) {
            if (lit.length) {
                const i = lit[(Math.random() * lit.length) | 0];
                out[k * 2] = ((i % S) + Math.random()) / S * 2 - 1;
                out[k * 2 + 1] = (((i / S) | 0) + Math.random()) / S * 2 - 1;
            } else {
                const a = Math.random() * Math.PI * 2;
                out[k * 2] = Math.cos(a) * 0.8;
                out[k * 2 + 1] = Math.sin(a) * 0.8;
            }
        }
        sortByAngle(out);
        // um pouco de "poeira" em volta, para a forma respirar
        for (let k = 0; k < N; k += 9) {
            const a = Math.random() * Math.PI * 2;
            const r = 0.35 + Math.random() * 0.95;
            out[k * 2] = Math.cos(a) * r;
            out[k * 2 + 1] = Math.sin(a) * r;
        }
        return out;
    }

    function generate(fn) {
        const out = new Float32Array(N * 2);
        for (let k = 0; k < N; k++) {
            const p = fn(k / N);
            out[k * 2] = p[0];
            out[k * 2 + 1] = p[1];
        }
        return out;
    }

    const FULL = { field: true, lanes: true };

    const shapes = {
        // céu aberto: pontos por toda a tela
        field: sortByAngle(generate(() => [Math.random() * 2 - 1, Math.random() * 2 - 1])),

        // auréola em volta do retrato
        halo: sortByAngle(generate(() => {
            const a = Math.random() * Math.PI * 2;
            const u = Math.random();
            const r = u < 0.62 ? 0.8 + (Math.random() - 0.5) * 0.035
                : u < 0.82 ? 0.93 + (Math.random() - 0.5) * 0.02
                    : 0.72 + Math.random() * 0.4;
            return [Math.cos(a) * r, Math.sin(a) * r];
        })),

        // cilindro de banco de dados
        db: sampleShape((x) => {
            x.beginPath(); x.ellipse(100, 48, 64, 22, 0, 0, Math.PI * 2); x.stroke();
            [86, 124, 162].forEach((y) => { x.beginPath(); x.ellipse(100, y, 64, 22, 0, 0, Math.PI); x.stroke(); });
            x.beginPath(); x.moveTo(36, 48); x.lineTo(36, 162); x.moveTo(164, 48); x.lineTo(164, 162); x.stroke();
        }),

        // </>
        code: sampleShape((x) => {
            x.lineWidth = 7;
            x.beginPath();
            x.moveTo(64, 56); x.lineTo(20, 100); x.lineTo(64, 144);
            x.moveTo(136, 56); x.lineTo(180, 100); x.lineTo(136, 144);
            x.moveTo(115, 42); x.lineTo(85, 158);
            x.stroke();
        }),

        // curva que sobe
        rise: sampleShape((x) => {
            x.lineWidth = 6;
            x.beginPath();
            x.moveTo(16, 170); x.lineTo(66, 122); x.lineTo(100, 146); x.lineTo(178, 44);
            x.moveTo(130, 40); x.lineTo(182, 40); x.lineTo(182, 92);
            x.stroke();
        }),

        // faixas horizontais que correm junto com os cartões
        lanes: generate(() => {
            const lane = (Math.random() * 9) | 0;
            return [-1.1 + Math.random() * 2.9, -0.88 + lane * 0.22 + (Math.random() - 0.5) * 0.012];
        }),

        // grade de repositórios
        grid: sampleShape((x) => {
            x.lineWidth = 4;
            for (let r = 0; r < 3; r++) {
                for (let c = 0; c < 3; c++) {
                    x.beginPath();
                    x.roundRect(24 + c * 54, 24 + r * 54, 44, 44, 9);
                    if (r === 1 && c === 1) x.fill(); else x.stroke();
                }
            }
        }),

        // dado de vinte lados: o jogo de RPG
        d20: sampleShape((x) => {
            const hex = [[100, 14], [174.5, 57], [174.5, 143], [100, 186], [25.5, 143], [25.5, 57]];
            const tri = [[100, 50], [143, 125], [57, 125]];
            const line = (a, b) => { x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); };
            x.lineWidth = 5;
            x.beginPath();
            hex.forEach((p, i) => line(p, hex[(i + 1) % 6]));
            tri.forEach((p, i) => line(p, tri[(i + 1) % 3]));
            x.stroke();
            x.lineWidth = 3;
            x.beginPath();
            line(tri[0], hex[0]); line(tri[0], hex[1]); line(tri[0], hex[5]);
            line(tri[1], hex[1]); line(tri[1], hex[2]); line(tri[1], hex[3]);
            line(tri[2], hex[5]); line(tri[2], hex[4]); line(tri[2], hex[3]);
            x.stroke();
        }),

        // rede de nós: IA generativa
        network: sampleShape((x) => {
            const layers = [
                [[30, 50], [30, 100], [30, 150]],
                [[100, 30], [100, 77], [100, 123], [100, 170]],
                [[170, 70], [170, 130]],
            ];
            x.lineWidth = 1.6;
            x.beginPath();
            for (let l = 0; l < layers.length - 1; l++) {
                layers[l].forEach((a) => layers[l + 1].forEach((b) => { x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); }));
            }
            x.stroke();
            layers.flat().forEach((p) => { x.beginPath(); x.arc(p[0], p[1], 10, 0, Math.PI * 2); x.fill(); });
        }),

        // espiral: a história continua
        spiral: sortByAngle(generate(() => {
            const t = Math.pow(Math.random(), 0.75);
            const arm = Math.random() < 0.5 ? 0 : Math.PI;
            const a = t * Math.PI * 3.1 + arm;
            const r = 0.06 + t * 0.98;
            const j = (Math.random() - 0.5) * 0.16 * (0.3 + t);
            return [Math.cos(a) * (r + j), Math.sin(a) * (r + j) * 0.72];
        })),
    };

    const px = new Float32Array(N);
    const py = new Float32Array(N);
    const pvx = new Float32Array(N);
    const pvy = new Float32Array(N);
    const seed = new Float32Array(N);
    const stiff = new Float32Array(N);
    const size = new Float32Array(N);
    const alpha = new Float32Array(N);
    for (let i = 0; i < N; i++) {
        px[i] = Math.random() * vw;
        py[i] = Math.random() * vh;
        seed[i] = Math.random() * Math.PI * 2;
        stiff[i] = 0.035 + Math.random() * 0.06;
        size[i] = Math.random() < 0.12 ? 2.4 : 1 + Math.random() * 0.9;
        alpha[i] = 0.35 + Math.random() * 0.65;
    }

    const pointer = { x: -9999, y: -9999, gx: -9999, gy: -9999, active: false };

    function frameOf(scene) {
        if (FULL[scene.shape] || !scene.anchor) {
            return { cx: vw / 2, cy: vh / 2, hx: vw / 2, hy: vh / 2 };
        }
        const r = scene.anchor.getBoundingClientRect();
        const half = Math.min(r.width, r.height) / 2;
        return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, hx: half, hy: half };
    }

    function drawParticles(time, s) {
        const a = Math.min(scenes.length - 1, Math.floor(s));
        const b = Math.min(scenes.length - 1, a + 1);
        const t = s - a;
        const A = scenes[a];
        const B = scenes[b];
        const fa = frameOf(A);
        const fb = frameOf(B);
        const sa = shapes[A.shape];
        const sb = shapes[B.shape];
        const lanesShift = skillsPin ? clamp(skillsPin.p) * 0.9 : 0;
        const offA = A.shape === 'lanes' ? lanesShift : 0;
        const offB = B.shape === 'lanes' ? lanesShift : 0;
        const burst = RM ? 0 : Math.pow(Math.sin(Math.PI * t), 2);
        const wob = RM ? 0 : 1;
        const tt = time * 0.001;

        const r = Math.round(lerp(A.color[0], B.color[0], t));
        const g = Math.round(lerp(A.color[1], B.color[1], t));
        const bl = Math.round(lerp(A.color[2], B.color[2], t));
        const sceneAlpha = lerp(A.alpha, B.alpha, t);

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, vw, vh);
        ctx.fillStyle = `rgb(${r},${g},${bl})`;

        for (let i = 0; i < N; i++) {
            const i2 = i * 2;
            const ax = fa.cx + (sa[i2] - offA) * fa.hx;
            const ay = fa.cy + sa[i2 + 1] * fa.hy;
            const bx = fb.cx + (sb[i2] - offB) * fb.hx;
            const by = fb.cy + sb[i2 + 1] * fb.hy;
            const ph = seed[i];

            let tx = ax + (bx - ax) * t;
            let ty = ay + (by - ay) * t;

            // redemoinho durante a troca de capítulo
            const sw = burst * (24 + (ph * 31 % 1) * 120);
            tx += Math.cos(ph + t * 4) * sw;
            ty += Math.sin(ph + t * 4) * sw;

            // respiração
            tx += Math.sin(tt * 0.7 + ph * 3) * 3.2 * wob;
            ty += Math.cos(tt * 0.55 + ph * 5) * 3.2 * wob;

            if (RM) {
                px[i] = tx;
                py[i] = ty;
            } else {
                pvx[i] = (pvx[i] + (tx - px[i]) * stiff[i]) * 0.8;
                pvy[i] = (pvy[i] + (ty - py[i]) * stiff[i]) * 0.8;

                if (pointer.active) {
                    const dx = px[i] - pointer.x;
                    const dy = py[i] - pointer.y;
                    const d2 = dx * dx + dy * dy;
                    if (d2 < 14400 && d2 > 0.01) {
                        const d = Math.sqrt(d2);
                        const f = (1 - d / 120) * 2.4;
                        pvx[i] += (dx / d) * f;
                        pvy[i] += (dy / d) * f;
                    }
                }
                px[i] += pvx[i];
                py[i] += pvy[i];
            }

            const x = px[i];
            const y = py[i];
            if (x < -4 || y < -4 || x > vw + 4 || y > vh + 4) continue;
            const sz = size[i];
            ctx.globalAlpha = alpha[i] * sceneAlpha;
            ctx.fillRect(x - sz / 2, y - sz / 2, sz, sz);
        }
        ctx.globalAlpha = 1;

        return `${r}, ${g}, ${bl}`;
    }

    /* ----------------------------------------------------------------------
       HUD, grafo de capítulos e efeito de "embaralhar" texto
       ---------------------------------------------------------------------- */

    const hudCount = $('.hud__count');
    const hudMsg = $('.hud__msg');
    const navLinks = $$('.graph a');
    const GLYPHS = '!<>-_\\/[]{}=+*^?#01';

    function scramble(el, text) {
        cancelAnimationFrame(el._raf);
        if (RM) { el.textContent = text; return; }
        const from = el.textContent;
        const len = Math.max(from.length, text.length);
        const total = 26;
        let f = 0;
        const tick = () => {
            let out = '';
            for (let i = 0; i < len; i++) {
                const start = (i / len) * total * 0.6;
                if (f >= start + 7) out += text[i] || '';
                else if (f >= start) out += GLYPHS[(Math.random() * GLYPHS.length) | 0];
                else out += from[i] || '';
            }
            el.textContent = out;
            if (f++ < total + 7) el._raf = requestAnimationFrame(tick);
            else el.textContent = text;
        };
        tick();
    }

    let activeScene = -1;
    function setActiveScene(i) {
        if (i === activeScene) return;
        activeScene = i;
        const last = String(scenes.length - 1).padStart(2, '0');
        hudCount.textContent = `${String(i).padStart(2, '0')}/${last}`;
        scramble(hudMsg, scenes[i].msg);
        navLinks.forEach((a, k) => {
            a.classList.toggle('is-active', k === i);
            a.classList.toggle('is-past', k < i);
            if (k === i) a.setAttribute('aria-current', 'step'); else a.removeAttribute('aria-current');
        });
    }

    /* ----------------------------------------------------------------------
       Laço principal
       ---------------------------------------------------------------------- */

    let ssy = scrollY;
    let vel = 0;
    let lastAccent = '';
    let lastTotal = -1;
    let lastVel = '';
    const glow = $('.glow');

    function frame(time) {
        const sy = scrollY;
        const prev = ssy;
        ssy = RM ? sy : lerp(ssy, sy, 0.16);
        if (Math.abs(sy - ssy) < 0.1) ssy = sy;
        vel = lerp(vel, ssy - prev, 0.18);

        if (!RM) {
            // seções fixadas: progresso 0 → 1 enquanto a seção está presa na tela
            for (const o of pins) {
                const p = clamp((ssy - o.top) / Math.max(1, o.h - vh));
                if (Math.abs(p - o.p) > 0.0004) {
                    o.p = p;
                    o.el.style.setProperty('--p', p.toFixed(4));
                }
            }
            // elementos em fluxo: progresso enquanto atravessam a tela
            for (const o of views) {
                if (ssy + vh < o.top - vh || ssy > o.top + o.h + vh) continue;
                const p = clamp((ssy + vh - o.top) / (vh + o.h));
                const c = clamp((ssy + vh * 0.62 - o.top) / o.h);
                if (Math.abs(p - o.p) > 0.0004 || Math.abs(c - o.c) > 0.0004) {
                    o.p = p;
                    o.c = c;
                    o.el.style.setProperty('--p', p.toFixed(4));
                    o.el.style.setProperty('--c', c.toFixed(4));
                }
            }

            if (basePin) {
                const t = typed[0];
                if (t) {
                    setTyped(t, (basePin.p - 0.1) / 0.5);
                    t.term.classList.toggle('is-done', basePin.p > 0.66);
                }
            }

            if (track) {
                const v = clamp(vel / 70, -1, 1).toFixed(3);
                if (v !== lastVel) { lastVel = v; track.style.setProperty('--v', v); }
            }
        }

        const total = clamp(sy / docH);
        if (Math.abs(total - lastTotal) > 0.0005) {
            lastTotal = total;
            root.style.setProperty('--total', total.toFixed(4));
        }

        // em que capítulo estamos (valor contínuo: 2.4 = entre o 2 e o 3)
        const center = sy + vh / 2;
        let s = 0;
        for (let k = 0; k < scenes.length - 1; k++) {
            s += smooth(clamp((center - (scenes[k].bottom - vh * 0.36)) / (vh * 0.6)));
        }
        setActiveScene(Math.round(s));

        const accent = drawParticles(time, s);
        if (accent !== lastAccent) {
            lastAccent = accent;
            root.style.setProperty('--accent-rgb', accent);
        }

        if (pointer.active && glow) {
            pointer.gx = lerp(pointer.gx, pointer.x, 0.12);
            pointer.gy = lerp(pointer.gy, pointer.y, 0.12);
            glow.style.transform = `translate3d(${pointer.gx.toFixed(1)}px, ${pointer.gy.toFixed(1)}px, 0)`;
        }

        requestAnimationFrame(frame);
    }

    /* ----------------------------------------------------------------------
       Ponteiro: brilho, cartões com inclinação 3D, botões magnéticos
       ---------------------------------------------------------------------- */

    if (FINE && !RM) {
        addEventListener('pointermove', (e) => {
            if (!pointer.active) {
                pointer.gx = e.clientX;
                pointer.gy = e.clientY;
                glow.classList.add('is-on');
            }
            pointer.active = true;
            pointer.x = e.clientX;
            pointer.y = e.clientY;
        }, { passive: true });
        document.addEventListener('pointerleave', () => {
            pointer.active = false;
            glow.classList.remove('is-on');
        });

        const spotlight = (el, tilt) => {
            el.addEventListener('pointermove', (e) => {
                const r = el.getBoundingClientRect();
                const x = (e.clientX - r.left) / r.width;
                const y = (e.clientY - r.top) / r.height;
                el.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`);
                el.style.setProperty('--my', `${(y * 100).toFixed(1)}%`);
                if (tilt) {
                    el.style.setProperty('--ry', `${((x - 0.5) * 9).toFixed(2)}deg`);
                    el.style.setProperty('--rx', `${((0.5 - y) * 9).toFixed(2)}deg`);
                }
            });
            el.addEventListener('pointerleave', () => {
                el.style.removeProperty('--rx');
                el.style.removeProperty('--ry');
            });
        };
        $$('.card').forEach((el) => spotlight(el, false));
        window.__spotlight = spotlight;

        $$('.btn').forEach((el) => {
            el.addEventListener('pointermove', (e) => {
                const r = el.getBoundingClientRect();
                el.style.setProperty('--tx', `${((e.clientX - r.left - r.width / 2) * 0.28).toFixed(1)}px`);
                el.style.setProperty('--ty', `${((e.clientY - r.top - r.height / 2) * 0.4).toFixed(1)}px`);
            });
            el.addEventListener('pointerleave', () => {
                el.style.removeProperty('--tx');
                el.style.removeProperty('--ty');
            });
        });
    }

    /* ----------------------------------------------------------------------
       Digitação: comando do início e frase do final
       ---------------------------------------------------------------------- */

    const cmd = $('[data-type]');
    if (cmd && !RM) {
        const text = cmd.dataset.type;
        cmd.textContent = '';
        let i = 0;
        setTimeout(function type() {
            cmd.textContent = text.slice(0, ++i);
            if (i < text.length) setTimeout(type, 28 + Math.random() * 40);
        }, 500);
    }

    const next = $('#next');
    if (next && !RM) {
        const phrases = next.dataset.phrases.split('|');
        let pi = 0;
        let ci = phrases[0].length;
        let dir = -1;
        const step = () => {
            if (document.hidden) { setTimeout(step, 600); return; }
            const phrase = phrases[pi];
            ci += dir;
            next.textContent = phrase.slice(0, ci);
            let wait = dir > 0 ? 70 : 34;
            if (dir > 0 && ci === phrase.length) { dir = -1; wait = 2200; }
            else if (dir < 0 && ci === 0) { dir = 1; pi = (pi + 1) % phrases.length; wait = 350; }
            setTimeout(step, wait);
        };
        setTimeout(step, 2600);
    }

    /* ----------------------------------------------------------------------
       Projetos: repositórios públicos, ao vivo, pela API do GitHub
       ---------------------------------------------------------------------- */

    const LANG = {
        JavaScript: '#f1e05a', TypeScript: '#3178c6', HTML: '#e34c26', CSS: '#663399',
        Python: '#3572a5', Java: '#b07219', 'C#': '#178600', PHP: '#4f5d95', Go: '#00add8',
        Shell: '#89e051', Ruby: '#701516', Vue: '#41b883', Dockerfile: '#384d54', PLpgSQL: '#336790',
    };

    function el(tag, cls, text) {
        const node = document.createElement(tag);
        if (cls) node.className = cls;
        if (text != null) node.textContent = text;
        return node;
    }

    function repoCard(repo, i) {
        const li = el('li', 'repo repo--in');
        li.style.setProperty('--i', i);
        const a = el('a');
        a.href = repo.html_url;
        a.target = '_blank';
        a.rel = 'noopener';

        const top = el('div', 'repo__top');
        top.append(el('span', '', `repo ${String(i + 1).padStart(2, '0')}`), el('span', 'repo__arrow', '↗'));
        top.lastChild.setAttribute('aria-hidden', 'true');

        const meta = el('div', 'repo__meta');
        if (repo.language) {
            const lang = el('span', 'repo__lang');
            const dot = el('i');
            dot.style.setProperty('--dot', LANG[repo.language] || '');
            lang.append(dot, document.createTextNode(repo.language));
            meta.append(lang);
        }
        if (repo.stargazers_count) meta.append(el('span', '', `★ ${repo.stargazers_count}`));
        if (repo.pushed_at) {
            const when = new Intl.DateTimeFormat(T.locale, { month: 'short', year: 'numeric' }).format(new Date(repo.pushed_at));
            meta.append(el('span', '', T.updated(when)));
        }

        a.append(top, el('h3', 'repo__name', repo.name));
        if (repo.description) a.append(el('p', 'repo__desc', repo.description));
        a.append(meta);
        li.append(a);
        return li;
    }

    function ctaCard(i, title, line) {
        const li = el('li', 'repo repo--cta repo--in');
        li.style.setProperty('--i', i);
        const a = el('a');
        a.href = `https://github.com/${GITHUB_USER}?tab=repositories`;
        a.target = '_blank';
        a.rel = 'noopener';
        const top = el('div', 'repo__top');
        top.append(el('span', '', `github.com/${GITHUB_USER}`), el('span', 'repo__arrow', '↗'));
        top.lastChild.setAttribute('aria-hidden', 'true');
        a.append(top, el('h3', 'repo__name', title), el('p', 'repo__desc', line));
        li.append(a);
        return li;
    }

    async function loadRepos() {
        const list = $('#repos');
        if (!list) return;
        const KEY = `repos:${GITHUB_USER}`;
        let repos = null;

        try {
            const cached = JSON.parse(sessionStorage.getItem(KEY) || 'null');
            if (cached && Date.now() - cached.at < 36e5) repos = cached.data;
        } catch (err) { /* sem cache, segue o jogo */ }

        if (!repos) {
            try {
                const res = await fetch(`https://api.github.com/users/${GITHUB_USER}/repos?per_page=100&sort=pushed`, {
                    headers: { Accept: 'application/vnd.github+json' },
                });
                if (!res.ok) throw new Error(String(res.status));
                const all = await res.json();
                repos = all
                    .filter((r) => !r.fork && !r.archived)
                    .sort((a, b) => new Date(b.pushed_at) - new Date(a.pushed_at))
                    .slice(0, 5)
                    .map((r) => ({
                        name: r.name,
                        html_url: r.html_url,
                        description: r.description,
                        language: r.language,
                        stargazers_count: r.stargazers_count,
                        pushed_at: r.pushed_at,
                    }));
                try { sessionStorage.setItem(KEY, JSON.stringify({ at: Date.now(), data: repos })); } catch (err) { /* ok */ }
            } catch (err) {
                repos = null;
            }
        }

        list.textContent = '';
        if (repos && repos.length) {
            repos.forEach((r, i) => list.append(repoCard(r, i)));
            list.append(ctaCard(repos.length, T.allTitle, T.allLine));
        } else {
            list.append(ctaCard(0, T.failTitle, T.failLine));
        }
        if (window.__spotlight) $$('.repo', list).forEach((card) => window.__spotlight(card, true));
        measure();
    }

    /* ----------------------------------------------------------------------
       Partida
       ---------------------------------------------------------------------- */

    if (RM) {
        typed.forEach((t) => { setTyped(t, 1); if (t.term) t.term.classList.add('is-done'); });
    }

    let resizeTimer = 0;
    const remeasure = () => {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(measure, 120);
    };
    addEventListener('resize', remeasure);
    addEventListener('load', measure);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure);
    if ('ResizeObserver' in window) new ResizeObserver(remeasure).observe(document.body);

    measure();
    requestAnimationFrame(frame);

    const projects = $('#projetos');
    if (projects && 'IntersectionObserver' in window) {
        const io = new IntersectionObserver((entries) => {
            if (entries.some((e) => e.isIntersecting)) { io.disconnect(); loadRepos(); }
        }, { rootMargin: '100% 0px' });
        io.observe(projects);
    } else {
        loadRepos();
    }
})();
