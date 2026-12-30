// ============================================
// ARCADE - shared engine used by every game
// Fixed 60Hz loop, crisp canvas, sound + music, pause menu, effects, scores
// ============================================
(function () {
    'use strict';

    const STEP = 1000 / 60;

    // ---------- Storage (never throws, e.g. in private browsing) ----------
    const store = {
        get(key, fallback = null) {
            try {
                const v = localStorage.getItem(key);
                return v === null ? fallback : v;
            } catch (e) { return fallback; }
        },
        num(key, fallback = 0) {
            const n = parseInt(store.get(key, fallback), 10);
            return Number.isFinite(n) ? n : fallback;
        },
        set(key, value) {
            try { localStorage.setItem(key, String(value)); } catch (e) { /* storage unavailable */ }
        }
    };

    // ---------- Sound ----------
    const NOTE_INDEX = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };

    function noteToFreq(name) {
        const m = /^([a-g])(#|b)?(\d)$/.exec(name);
        if (!m) return 0;
        const semi = NOTE_INDEX[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
        return 440 * Math.pow(2, (semi + (Number(m[3]) - 4) * 12 - 9) / 12);
    }

    const sound = {
        ctx: null,
        sfxBus: null,
        musicBus: null,
        sfxOn: store.get('arcadeSfx', '1') === '1',
        musicOn: store.get('arcadeMusic', '1') === '1',
        song: null,
        songStep: 0,
        songTime: 0,
        tempo: 1,
        lastPlayed: {},

        unlock() {
            if (this.ctx) {
                if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
                return;
            }
            const AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return;
            try {
                this.ctx = new AC();
            } catch (e) { return; }
            const limiter = this.ctx.createDynamicsCompressor();
            limiter.connect(this.ctx.destination);
            this.sfxBus = this.ctx.createGain();
            this.musicBus = this.ctx.createGain();
            this.sfxBus.connect(limiter);
            this.musicBus.connect(limiter);
            this.applyVolumes();
            const len = this.ctx.sampleRate;
            this.noiseBuffer = this.ctx.createBuffer(1, len, len);
            const data = this.noiseBuffer.getChannelData(0);
            for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        },

        applyVolumes() {
            if (!this.ctx) return;
            this.sfxBus.gain.value = this.sfxOn ? 1 : 0;
            this.musicBus.gain.value = this.musicOn ? 0.55 : 0;
        },

        toggleSfx() {
            this.sfxOn = !this.sfxOn;
            store.set('arcadeSfx', this.sfxOn ? '1' : '0');
            this.applyVolumes();
        },

        toggleMusic() {
            this.musicOn = !this.musicOn;
            store.set('arcadeMusic', this.musicOn ? '1' : '0');
            this.applyVolumes();
        },

        // Returns false when the named sound played less than `ms` ago
        limit(name, ms) {
            const now = performance.now();
            if (now - (this.lastPlayed[name] || -1e9) < ms) return false;
            this.lastPlayed[name] = now;
            return true;
        },

        envelope(bus, start, dur, vol) {
            const g = this.ctx.createGain();
            g.gain.setValueAtTime(0.0001, start);
            g.gain.linearRampToValueAtTime(vol, start + 0.005);
            g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
            g.connect(bus);
            return g;
        },

        // opts: to (glide target Hz), delay (seconds)
        tone(freq, dur, type = 'sine', vol = 0.1, opts = {}) {
            if (!this.ctx || !this.sfxOn) return;
            const start = this.ctx.currentTime + (opts.delay || 0);
            const osc = this.ctx.createOscillator();
            osc.type = type;
            osc.frequency.setValueAtTime(freq, start);
            if (opts.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.to), start + dur);
            osc.connect(this.envelope(this.sfxBus, start, dur, vol));
            osc.start(start);
            osc.stop(start + dur + 0.02);
        },

        // Filtered noise: explosions, wind, dust. opts: freq, to, delay, filter
        noise(dur, vol = 0.15, opts = {}) {
            if (!this.ctx || !this.sfxOn) return;
            const start = this.ctx.currentTime + (opts.delay || 0);
            const src = this.ctx.createBufferSource();
            src.buffer = this.noiseBuffer;
            src.loop = true;
            const filter = this.ctx.createBiquadFilter();
            filter.type = opts.filter || 'lowpass';
            filter.frequency.setValueAtTime(opts.freq || 1200, start);
            if (opts.to) filter.frequency.exponentialRampToValueAtTime(Math.max(20, opts.to), start + dur);
            src.connect(filter);
            filter.connect(this.envelope(this.sfxBus, start, dur, vol));
            src.start(start, Math.random() * 0.5);
            src.stop(start + dur + 0.02);
        },

        arp(freqs, gap = 0.08, dur = 0.15, type = 'sine', vol = 0.12) {
            freqs.forEach((f, i) => this.tone(f, dur, type, vol, { delay: i * gap }));
        },

        // song: { bpm, tracks: [{ type, vol, len, notes: 'c3 . e3 .' }] }
        // Notes are sixteenths; '.' is a rest, 'k' a kick and 'h' a hi-hat.
        playSong(song) {
            this.song = song ? {
                bpm: song.bpm,
                tracks: song.tracks.map(t => ({
                    ...t,
                    seq: t.notes.trim().split(/\s+/).map(n => (n === 'k' || n === 'h' ? n : noteToFreq(n)))
                }))
            } : null;
            this.songStep = 0;
            this.songTime = 0;
            this.tempo = 1;
        },

        tickSong() {
            if (!this.ctx || !this.song || this.ctx.state !== 'running') return;
            const now = this.ctx.currentTime;
            if (this.songTime < now) this.songTime = now + 0.05;
            const sixteenth = 15 / (this.song.bpm * this.tempo);
            while (this.songTime < now + 0.15) {
                if (this.musicOn) {
                    for (const t of this.song.tracks) this.playStep(t, t.seq[this.songStep % t.seq.length], sixteenth);
                }
                this.songTime += sixteenth;
                this.songStep++;
            }
        },

        playStep(track, note, sixteenth) {
            if (!note) return;
            const start = this.songTime;
            if (note === 'h') {
                const src = this.ctx.createBufferSource();
                src.buffer = this.noiseBuffer;
                const f = this.ctx.createBiquadFilter();
                f.type = 'highpass';
                f.frequency.value = 7000;
                src.connect(f);
                f.connect(this.envelope(this.musicBus, start, 0.04, track.vol));
                src.start(start);
                src.stop(start + 0.06);
                return;
            }
            const osc = this.ctx.createOscillator();
            const dur = note === 'k' ? 0.12 : sixteenth * (track.len || 1.6);
            osc.type = note === 'k' ? 'sine' : track.type;
            osc.frequency.setValueAtTime(note === 'k' ? 130 : note, start);
            if (note === 'k') osc.frequency.exponentialRampToValueAtTime(40, start + 0.1);
            osc.connect(this.envelope(this.musicBus, start, dur, track.vol));
            osc.start(start);
            osc.stop(start + dur + 0.02);
        }
    };

    function buzz(pattern) {
        if (sound.sfxOn && navigator.vibrate) {
            try { navigator.vibrate(pattern); } catch (e) { /* not allowed yet */ }
        }
    }

    // ---------- Effects ----------
    const fx = {
        particles: [],
        rings: [],
        popups: [],
        banner: null,
        shakeMag: 0,
        flashColor: null,
        flashLife: 0,

        clear() {
            this.particles = [];
            this.rings = [];
            this.popups = [];
            this.banner = null;
            this.shakeMag = 0;
            this.flashLife = 0;
        },

        // opts: speed, gravity, size, life (frames), angle, arc, vx, vy
        burst(x, y, count, color, opts = {}) {
            const { speed = 4, gravity = 0.1, size = 3, life = 35, angle = 0, arc = Math.PI * 2, vx = 0, vy = 0 } = opts;
            if (this.particles.length > 350) count = Math.ceil(count / 4);
            for (let i = 0; i < count; i++) {
                const a = angle + (Math.random() - 0.5) * arc;
                const s = speed * (0.3 + Math.random());
                const l = life * (0.6 + Math.random() * 0.7);
                this.particles.push({
                    x, y, gravity,
                    vx: Math.cos(a) * s + vx,
                    vy: Math.sin(a) * s + vy,
                    size: size * (0.5 + Math.random()),
                    life: l, max: l,
                    color: Array.isArray(color) ? color[i % color.length] : color
                });
            }
        },

        ring(x, y, color, radius = 60, width = 4) {
            this.rings.push({ x, y, color, radius, width, t: 0 });
        },

        popup(x, y, text, color = '#ffd54f', size = 18) {
            this.popups.push({ x, y, text, color, size, life: 1 });
        },

        // Large message across the play area
        say(text, color = '#fff', sub = '', frames = 100) {
            this.banner = { text, color, sub, t: 0, frames };
        },

        shake(mag) { this.shakeMag = Math.min(18, Math.max(this.shakeMag, mag)); },

        flash(color = '#fff', strength = 0.6) {
            this.flashColor = color;
            this.flashLife = strength;
        },

        update() {
            this.particles = this.particles.filter(p => {
                p.x += p.vx;
                p.y += p.vy;
                p.vx *= 0.98;
                p.vy = p.vy * 0.98 + p.gravity;
                return --p.life > 0;
            });
            this.rings = this.rings.filter(r => (r.t += 0.045) < 1);
            this.popups = this.popups.filter(p => {
                p.y -= 0.6 + p.life;
                return (p.life -= 0.02) > 0;
            });
            if (this.banner && ++this.banner.t > this.banner.frames) this.banner = null;
            this.shakeMag = this.shakeMag > 0.3 ? this.shakeMag * 0.88 : 0;
            this.flashLife = Math.max(0, this.flashLife - 0.05);
        },

        // Particles, rings and popups, in whatever space the caller is drawing in
        draw(ctx) {
            for (const r of this.rings) {
                const e = 1 - Math.pow(1 - r.t, 3);
                ctx.globalAlpha = 1 - r.t;
                ctx.strokeStyle = r.color;
                ctx.lineWidth = r.width * (1 - r.t) + 0.5;
                ctx.beginPath();
                ctx.arc(r.x, r.y, r.radius * e, 0, Math.PI * 2);
                ctx.stroke();
            }
            for (const p of this.particles) {
                const k = p.life / p.max;
                ctx.globalAlpha = Math.min(1, k * 1.6);
                ctx.fillStyle = p.color;
                ctx.beginPath();
                ctx.arc(p.x, p.y, Math.max(0.3, p.size * k), 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.lineJoin = 'round';
            for (const p of this.popups) {
                const pop = p.life > 0.85 ? 1 + (1 - p.life) * 2 : 1.3 - (1 - p.life) * 0.35;
                ctx.globalAlpha = Math.min(1, p.life * 2);
                ctx.font = `800 ${p.size * pop}px ${FONT}`;
                ctx.lineWidth = 4;
                ctx.strokeStyle = 'rgba(0,0,0,0.65)';
                ctx.strokeText(p.text, p.x, p.y);
                ctx.fillStyle = p.color;
                ctx.fillText(p.text, p.x, p.y);
            }
            ctx.globalAlpha = 1;
        },

        // Banner and flash, in screen space
        drawOverlay(ctx, w, h) {
            if (this.flashLife > 0) {
                ctx.globalAlpha = this.flashLife;
                ctx.fillStyle = this.flashColor;
                ctx.fillRect(-20, -20, w + 40, h + 40);
                ctx.globalAlpha = 1;
            }
            const b = this.banner;
            if (!b) return;
            const enter = Math.min(1, b.t / 10);
            const leave = Math.min(1, (b.frames - b.t) / 15);
            const scale = 0.6 + 0.4 * (1 + 0.3 * Math.sin(enter * Math.PI)) * enter;
            ctx.save();
            ctx.globalAlpha = Math.max(0, Math.min(enter, leave));
            ctx.translate(w / 2, h * 0.3);
            ctx.scale(scale, scale);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.lineJoin = 'round';
            ctx.strokeStyle = 'rgba(0,0,0,0.7)';
            const size = fitText(ctx, b.text, Math.min(w - 40, 520), 44, 900);
            ctx.lineWidth = 8;
            ctx.strokeText(b.text, 0, 0);
            ctx.fillStyle = b.color;
            ctx.fillText(b.text, 0, 0);
            if (b.sub) {
                fitText(ctx, b.sub, Math.min(w - 40, 520), 18, 700);
                ctx.lineWidth = 5;
                ctx.strokeText(b.sub, 0, size * 0.95);
                ctx.fillStyle = '#fff';
                ctx.fillText(b.sub, 0, size * 0.95);
            }
            ctx.restore();
        }
    };

    const FONT = "'Trebuchet MS', 'Segoe UI', system-ui, sans-serif";

    // Sets ctx.font to the largest size up to `size` that fits `maxW`
    function fitText(ctx, text, maxW, size, weight = 800) {
        ctx.font = `${weight} ${size}px ${FONT}`;
        const w = ctx.measureText(text).width;
        if (w > maxW) {
            size *= maxW / w;
            ctx.font = `${weight} ${size}px ${FONT}`;
        }
        return size;
    }

    // ---------- UI: pause button, pause menu, sound toggles ----------
    const ui = { paused: false, host: null };
    const $ = id => document.getElementById(id);

    function button(cls, label, onClick) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = cls;
        b.textContent = label;
        b.addEventListener('click', e => {
            e.stopPropagation();
            sound.unlock();
            onClick(b);
        });
        return b;
    }

    function soundToggles() {
        const row = document.createElement('div');
        row.className = 'sound-toggles';
        const sfx = button('toggle', '', () => { sound.toggleSfx(); refreshToggles(); sound.tone(660, 0.1, 'sine', 0.12); });
        const music = button('toggle', '', () => { sound.toggleMusic(); refreshToggles(); });
        sfx.dataset.kind = 'sfx';
        music.dataset.kind = 'music';
        row.append(sfx, music);
        return row;
    }

    function refreshToggles() {
        document.querySelectorAll('.toggle').forEach(b => {
            const on = b.dataset.kind === 'sfx' ? sound.sfxOn : sound.musicOn;
            b.textContent = b.dataset.kind === 'sfx' ? (on ? '🔊 Sound' : '🔇 Sound') : '🎵 Music';
            b.classList.toggle('off', !on);
            b.setAttribute('aria-pressed', String(on));
        });
    }

    function setPaused(p) {
        if (p === ui.paused || (p && !ui.host.isActive())) return;
        ui.paused = p;
        $('pause-screen').classList.toggle('hidden', !p);
        if (ui.host.onPause) ui.host.onPause(p);
    }

    function begin() {
        sound.unlock();
        if (document.activeElement) document.activeElement.blur();
        ui.paused = false;
        ['start-screen', 'gameover-screen', 'pause-screen'].forEach(id => $(id).classList.add('hidden'));
        document.body.classList.add('in-game');
        fx.clear();
        tasks.length = 0;
        freezeFrames = 0;
        ui.host.start();
    }

    // host: { isActive(), start(), onPause?(paused) }
    function mountUI(host) {
        ui.host = host;
        const container = $('game-container');

        const pauseBtn = button('', '', () => setPaused(true));
        pauseBtn.id = 'pause-btn';
        pauseBtn.setAttribute('aria-label', 'Pause');
        container.append(pauseBtn);

        const screen = document.createElement('div');
        screen.id = 'pause-screen';
        screen.className = 'screen hidden';
        const title = document.createElement('h1');
        title.textContent = 'PAUSED';
        const menu = document.createElement('a');
        menu.href = 'index.html';
        menu.className = 'back-link';
        menu.textContent = '← Back to Menu';
        screen.append(
            title,
            button('game-btn', 'Resume', () => setPaused(false)),
            button('game-btn secondary', 'Restart', begin),
            soundToggles(),
            menu
        );
        container.append(screen);
        $('start-screen').append(soundToggles());
        refreshToggles();

        $('start-btn').addEventListener('click', begin);
        $('restart-btn').addEventListener('click', begin);

        ['pointerdown', 'touchend', 'keydown'].forEach(ev =>
            window.addEventListener(ev, () => sound.unlock(), { passive: true }));

        document.addEventListener('keydown', e => {
            if (e.repeat) return;
            if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
                e.preventDefault();
                setPaused(!ui.paused);
            } else if (e.key === 'Enter' || e.key === ' ') {
                if (ui.paused) {
                    e.preventDefault();
                    e.stopImmediatePropagation(); // the game must not also act on this key
                    setPaused(false);
                } else if (!$('start-screen').classList.contains('hidden') ||
                           !$('gameover-screen').classList.contains('hidden')) {
                    e.preventDefault();
                    e.stopImmediatePropagation();
                    begin();
                }
            }
        });

        document.addEventListener('visibilitychange', () => { if (document.hidden) setPaused(true); });
        window.addEventListener('blur', () => setPaused(true));
    }

    // Saves the score and fills in the game over screen.
    // opts: { score, key, stats: [[label, value]], note, unit }
    function showGameOver({ score, key, stats = [], note = '', unit = '' }) {
        const prev = store.num(key);
        const isNew = score > prev;
        if (isNew) store.set(key, score);
        $('final-score').textContent = score.toLocaleString() + unit;
        $('high-score').textContent = Math.max(score, prev).toLocaleString() + unit;
        $('new-best').classList.toggle('hidden', !isNew);
        $('final-note').textContent = note;
        $('final-stats').replaceChildren(...stats.map(([label, value]) => {
            const d = document.createElement('div');
            const v = document.createElement('b');
            v.textContent = typeof value === 'number' ? value.toLocaleString() : value;
            d.append(v, label);
            return d;
        }));
        document.body.classList.remove('in-game');
        $('gameover-screen').classList.remove('hidden');
        if (isNew) {
            sound.arp([523, 659, 784, 1047], 0.1, 0.25, 'triangle', 0.14);
            buzz([40, 40, 80]);
        }
        return isNew;
    }

    // ---------- Game loop ----------
    const tasks = [];
    let freezeFrames = 0;
    const view = { w: 0, h: 0, ctx: null, canvas: null };

    // Runs fn after n game frames. Respects pause and is cleared on restart.
    function after(frames, fn) { tasks.push({ frames, fn }); }

    // Brief hit-stop for impact
    function freeze(frames) { freezeFrames = Math.max(freezeFrames, frames); }

    function runTasks() {
        for (const t of tasks) t.frames--;
        const due = tasks.filter(t => t.frames <= 0);
        for (const t of due) {
            const i = tasks.indexOf(t);
            if (i >= 0) { // may have been cleared by an earlier task
                tasks.splice(i, 1);
                t.fn();
            }
        }
    }

    function resize(game) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        view.w = window.innerWidth;
        view.h = window.innerHeight;
        view.canvas.width = Math.round(view.w * dpr);
        view.canvas.height = Math.round(view.h * dpr);
        view.dpr = dpr;
        game.layout(view.w, view.h);
    }

    // game: { isActive(), start(), layout(w, h), update(), draw(ctx) }
    // update() is one 60Hz step, so speed is the same on every display.
    function run(game) {
        Arcade.game = game;
        view.canvas = $('gameCanvas');
        view.ctx = view.canvas.getContext('2d');
        mountUI(game);
        window.addEventListener('resize', () => resize(game));
        resize(game);

        let last = 0;
        let acc = 0;
        const frame = now => {
            requestAnimationFrame(frame);
            let dt = Math.min(now - last, 100);
            last = now;
            // Displays report slightly uneven frames; treat ~60Hz as exactly 60Hz
            if (Math.abs(dt - STEP) < 3) dt = STEP;
            if (!ui.paused) {
                acc = Math.min(acc + dt, STEP * 5);
                while (acc >= STEP - 0.01) {
                    acc -= STEP;
                    step(game);
                }
                sound.tickSong();
            }
            render(game);
        };
        requestAnimationFrame(frame);
    }

    function step(game) {
        fx.update();
        if (freezeFrames > 0) { freezeFrames--; return; }
        runTasks();
        game.update();
    }

    function render(game) {
        const { ctx, w, h, dpr } = view;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.globalAlpha = 1;
        ctx.save();
        if (fx.shakeMag && !ui.paused) {
            ctx.translate((Math.random() - 0.5) * 2 * fx.shakeMag, (Math.random() - 0.5) * 2 * fx.shakeMag);
        }
        game.draw(ctx);
        ctx.restore();
        fx.drawOverlay(ctx, w, h);
    }

    // ---------- Helpers ----------
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const lerp = (a, b, t) => a + (b - a) * t;
    const rand = (lo, hi) => lo + Math.random() * (hi - lo);
    const pick = arr => arr[Math.floor(Math.random() * arr.length)];

    function mix(hexA, hexB, t) {
        const a = parseInt(hexA.slice(1), 16);
        const b = parseInt(hexB.slice(1), 16);
        const c = s => Math.round(lerp((a >> s) & 255, (b >> s) & 255, t));
        return `rgb(${c(16)},${c(8)},${c(0)})`;
    }

    // Emoji drawn once to a small canvas; much faster than fillText every frame
    const sprites = new Map();
    function emoji(ctx, char, x, y, size) {
        let s = sprites.get(char);
        if (!s) {
            s = document.createElement('canvas');
            s.width = s.height = 160;
            const c = s.getContext('2d');
            c.font = '120px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            c.fillStyle = '#fff';
            c.fillText(char, 80, 88);
            sprites.set(char, s);
        }
        const d = size * 160 / 120;
        ctx.drawImage(s, x - d / 2, y - d / 2, d, d);
    }

    window.Arcade = {
        store, sound, fx, buzz, view, ui, run, mountUI, setPaused, after, freeze, showGameOver,
        step: () => step(Arcade.game), // advance one frame by hand (automated play-testing)
        clamp, lerp, rand, pick, mix, emoji, fitText, FONT, game: null
    };
})();
