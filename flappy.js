// ============================================
// FLAPPY SANDAL - A Greek Mythology Flappy Game
// The world is always 760 units tall and is scaled to the screen.
// ============================================
(function () {
    const { fx, sound, store, clamp, lerp, rand, mix, view } = Arcade;

    const WORLD_H = 760;
    const GROUND_H = 84;
    const FLOOR = WORLD_H - GROUND_H;
    const GRAVITY = 0.46;
    const FLAP = -8.2;
    const MAX_FALL = 11;
    const PILLAR_W = 78;
    const FLARE = 10;            // how far capitals stick out past the shaft
    const PILLAR_SPACING = 330;
    const PERFECT_ZONE = 24;
    const THEME_EVERY = 12;      // points between changes in time of day

    const THEMES = [
        { top: '#4fb4e8', mid: '#a5dcf0', low: '#fdf0c0', hill: '#8fb8b4', near: '#6f9c74', grass: '#79bd5c', soil: '#3f6f2c', star: 0 },
        { top: '#3b3f86', mid: '#e0708a', low: '#ffc06a', hill: '#8a5a80', near: '#6a4468', grass: '#a8864c', soil: '#5a3f2c', star: 0.15 },
        { top: '#070b26', mid: '#1c2658', low: '#40508e', hill: '#232c5c', near: '#182046', grass: '#33596a', soil: '#16293a', star: 1 },
        { top: '#5468b0', mid: '#f0a6a0', low: '#ffe2b0', hill: '#8c88ac', near: '#6c7c90', grass: '#7aa864', soil: '#415f38', star: 0.1 }
    ];

    const SKINS = [
        { id: 'leather', name: 'Leather', cost: 0, sole: '#8b4a1f', strap: '#c9823e', wing: '#ffffff', trail: '#ffffff' },
        { id: 'hermes', name: 'Gold of Hermes', cost: 30, sole: '#c98a00', strap: '#ffd84a', wing: '#fff6cf', trail: '#ffe27a' },
        { id: 'poseidon', name: 'Tide of Poseidon', cost: 90, sole: '#0b6a80', strap: '#38d6d0', wing: '#c9fbff', trail: '#63e6ff' },
        { id: 'phoenix', name: 'Phoenix', cost: 180, sole: '#8e1408', strap: '#ff6a2a', wing: '#ffb648', trail: '#ff7a2a' },
        { id: 'hades', name: 'Shade of Hades', cost: 320, sole: '#1d1430', strap: '#7a4bd8', wing: '#b69cff', trail: '#9a6bff' }
    ];

    const SONG = {
        bpm: 104,
        tracks: [
            { type: 'triangle', vol: 0.14, len: 2.4, notes: 'd4 . a4 . d5 . c5 a4 . . g4 . a4 . . . d4 . a4 . d5 . e5 f5 . . e5 . c5 . . . f4 . c5 . f5 . e5 c5 . . a4 . c5 . . . g4 . a4 . c5 . a4 g4 . . e4 . d4 . . .' },
            { type: 'sine', vol: 0.22, len: 3, notes: 'd2 . . . a2 . . . d2 . . . a2 . . . bb1 . . . f2 . . . c2 . . . g2 . . .' },
            { type: 'sine', vol: 0.05, notes: '. . h . . . h . . . h . . h h .' }
        ]
    };

    const sfx = {
        flap() { sound.noise(0.12, 0.12, { freq: 900, to: 2600, filter: 'bandpass' }); sound.tone(340, 0.1, 'sine', 0.08, { to: 560 }); },
        score() { sound.arp([660, 880], 0.07, 0.14, 'sine', 0.12); },
        perfect(n) { const f = 700 * Math.pow(1.06, Math.min(n, 12)); sound.arp([f, f * 1.25, f * 1.5], 0.05, 0.16, 'triangle', 0.13); },
        coin() { sound.arp([988, 1319], 0.06, 0.16, 'square', 0.05); },
        shield() { sound.arp([440, 554, 659, 880], 0.06, 0.2, 'sine', 0.13); },
        save() { sound.noise(0.3, 0.2, { freq: 3000, to: 400 }); sound.tone(880, 0.3, 'triangle', 0.12, { to: 220 }); },
        crash() { sound.noise(0.35, 0.35, { freq: 1600, to: 120 }); sound.tone(180, 0.4, 'sawtooth', 0.14, { to: 50 }); }
    };

    // ---------- Sandal art (also used for the skin picker) ----------
    function drawSandal(ctx, skin, wing) {
        const drawWing = (x, y, scale, shade) => {
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(1.0 - wing * 1.5);
            ctx.scale(scale, scale);
            for (let i = 3; i >= 0; i--) {
                ctx.save();
                ctx.rotate(-i * 0.3);
                ctx.fillStyle = shade ? mix(skin.wing, '#6d6d85', 0.35) : skin.wing;
                ctx.strokeStyle = 'rgba(70,60,90,0.35)';
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.ellipse(-15 + i * 1.5, 0, 17 - i * 2, 5, 0, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
                ctx.restore();
            }
            ctx.restore();
        };
        drawWing(-6, -7, 0.85, true);

        // Sole
        ctx.fillStyle = skin.sole;
        ctx.beginPath();
        ctx.moveTo(-23, 6);
        ctx.quadraticCurveTo(-25, 13, -17, 13);
        ctx.quadraticCurveTo(-4, 9, 6, 13);
        ctx.quadraticCurveTo(24, 16, 25, 8);
        ctx.quadraticCurveTo(10, 8, 2, 5);
        ctx.quadraticCurveTo(-10, 1, -23, 6);
        ctx.fill();
        ctx.strokeStyle = 'rgba(30,12,0,0.55)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // Straps
        ctx.lineCap = 'round';
        const strap = (path, width) => {
            ctx.beginPath();
            path();
            ctx.strokeStyle = 'rgba(30,12,0,0.45)';
            ctx.lineWidth = width + 2;
            ctx.stroke();
            ctx.strokeStyle = skin.strap;
            ctx.lineWidth = width;
            ctx.stroke();
        };
        strap(() => { ctx.moveTo(-21, 5); ctx.quadraticCurveTo(-24, -7, -14, -14); }, 5);
        strap(() => { ctx.moveTo(-15, -13); ctx.quadraticCurveTo(-6, -17, -1, -10); }, 4);
        strap(() => { ctx.moveTo(-1, -10); ctx.quadraticCurveTo(4, -3, 1, 5); }, 4);
        strap(() => { ctx.moveTo(-2, -9); ctx.quadraticCurveTo(12, -6, 18, 8); }, 4);
        strap(() => { ctx.moveTo(7, 6); ctx.quadraticCurveTo(13, -6, 21, 8); }, 4);

        drawWing(-13, -6, 1, false);
    }

    // ---------- Pillar sprite: capital at the top, long shaft below ----------
    let pillarSprite = null;
    function buildPillarSprite(res) {
        const w = PILLAR_W + FLARE * 2;
        const h = WORLD_H;
        const c = document.createElement('canvas');
        c.width = Math.ceil(w * res);
        c.height = Math.ceil(h * res);
        const g = c.getContext('2d');
        g.scale(res, res);

        const marble = g.createLinearGradient(FLARE, 0, FLARE + PILLAR_W, 0);
        marble.addColorStop(0, '#a99873');
        marble.addColorStop(0.25, '#efe5d0');
        marble.addColorStop(0.45, '#fffaf0');
        marble.addColorStop(0.75, '#dccdae');
        marble.addColorStop(1, '#94835f');
        g.fillStyle = marble;
        g.fillRect(FLARE, 30, PILLAR_W, h);

        for (let i = 1; i < 7; i++) {
            const x = FLARE + (PILLAR_W / 7) * i;
            g.fillStyle = 'rgba(110,90,55,0.28)';
            g.fillRect(x - 1.5, 44, 2.5, h);
            g.fillStyle = 'rgba(255,255,255,0.4)';
            g.fillRect(x + 1, 44, 1, h);
        }

        // Abacus, volutes and acanthus leaves
        g.fillStyle = marble;
        g.strokeStyle = '#7d6b48';
        g.lineWidth = 1.5;
        g.beginPath();
        g.moveTo(1, 1);
        g.lineTo(w - 1, 1);
        g.lineTo(w - 1, 11);
        g.quadraticCurveTo(w - 6, 26, w - FLARE, 44);
        g.lineTo(FLARE, 44);
        g.quadraticCurveTo(6, 26, 1, 11);
        g.closePath();
        g.fill();
        g.stroke();
        g.beginPath();
        g.moveTo(1, 11);
        g.lineTo(w - 1, 11);
        g.stroke();
        g.fillStyle = '#d0bf98';
        for (let i = 0; i < 5; i++) {
            const x = FLARE + 7 + i * 16;
            g.beginPath();
            g.moveTo(x - 8, 43);
            g.quadraticCurveTo(x - 8, 24, x, 19);
            g.quadraticCurveTo(x + 8, 24, x + 8, 43);
            g.closePath();
            g.fill();
            g.stroke();
        }
        for (const x of [12, w - 12]) {
            g.beginPath();
            g.fillStyle = '#eadfc4';
            g.arc(x, 18, 8, 0, Math.PI * 2);
            g.fill();
            g.stroke();
            g.beginPath();
            g.arc(x, 18, 3.5, 0, Math.PI * 1.5);
            g.stroke();
        }
        g.fillStyle = '#cbb98f';
        g.fillRect(FLARE - 3, 43, PILLAR_W + 6, 5);
        g.strokeRect(FLARE - 3, 43, PILLAR_W + 6, 5);
        return c;
    }

    // ---------- Game ----------
    const game = {
        state: 'menu', // menu, ready, playing, dying, over
        W: 400,
        scale: 1,
        time: 0,
        scroll: 0,
        phase: 0,
        score: 0,
        pillars: [],
        coins: [],
        clouds: [],
        stars: [],
        sandal: { x: 100, y: WORLD_H / 2, vy: 0, rot: 0, wing: 0, shield: false, safe: 0 },
        totalCoins: store.num('flappyDrachmas'),
        skin: SKINS[0],

        isActive() { return this.state === 'ready' || this.state === 'playing'; },

        layout(w, h) {
            this.scale = h / WORLD_H;
            this.W = w / this.scale;
            this.sandal.x = Math.min(this.W * 0.28, 260);
            pillarSprite = buildPillarSprite(this.scale * view.dpr);
            this.clouds = Array.from({ length: 7 }, () => ({
                x: rand(0, this.W), y: rand(40, 330), size: rand(50, 120), depth: rand(0.12, 0.35)
            }));
            this.stars = Array.from({ length: 70 }, () => ({ x: Math.random(), y: rand(0, 420), r: rand(0.6, 1.8), p: rand(0, 6) }));
        },

        start() {
            this.state = 'ready';
            this.score = 0;
            this.runCoins = 0;
            this.perfects = 0;
            this.streak = 0;
            this.bestStreak = 0;
            this.pillars = [];
            this.coins = [];
            this.sinceShield = 0;
            Object.assign(this.sandal, { y: WORLD_H * 0.45, vy: 0, rot: 0, shield: false, safe: 0 });
            document.getElementById('big-score').classList.remove('hidden');
            this.updateHUD();
            sound.playSong(SONG);
        },

        flap() {
            if (this.state === 'ready') this.state = 'playing';
            if (this.state !== 'playing') return;
            const s = this.sandal;
            s.vy = FLAP;
            s.wing = 1;
            sfx.flap();
            fx.burst(s.x - 14, s.y + 8, 5, this.skin.trail, { speed: 2, angle: Math.PI * 0.7, arc: 1, size: 3, life: 24, gravity: 0.02 });
        },

        get speed() { return 3.1 + Math.min(1.9, this.score * 0.028); },
        get gap() { return Math.max(152, 214 - this.score * 1.1); },

        spawnPillar() {
            const last = this.pillars[this.pillars.length - 1];
            const x = last ? last.x + PILLAR_W + PILLAR_SPACING : this.W + 120;
            if (x > this.W + 120) return;
            const gap = this.gap;
            const margin = 70 + gap / 2;
            const prevY = last ? last.baseY : WORLD_H * 0.45;
            // Keep consecutive gaps within comfortable reach of each other
            const y = clamp(prevY + rand(-230, 230), margin, FLOOR - margin);
            const moving = this.score >= 14 && Math.random() < 0.35;
            this.pillars.push({ x, baseY: y, gapY: y, gap, sway: moving ? 34 : 0, phase: rand(0, 6), passed: false });

            if (!last) return;
            this.sinceShield++;
            const midX = x - PILLAR_SPACING / 2;
            if (!this.sandal.shield && this.sinceShield > 9 && Math.random() < 0.4) {
                this.sinceShield = 0;
                this.coins.push({ x: midX, y: (prevY + y) / 2, kind: 'shield' });
            } else if (Math.random() < 0.65) {
                for (let i = -1; i <= 1; i++) {
                    const t = 0.5 + i * 0.16;
                    this.coins.push({ x: x - PILLAR_SPACING * (1 - t), y: lerp(prevY, y, t * t * (3 - 2 * t)), kind: 'coin' });
                }
            }
        },

        update() {
            this.time++;
            const s = this.sandal;
            s.wing *= 0.9;
            if (this.state === 'menu') this.scroll += 1.2;
            if (this.state === 'over') return;

            if (this.state === 'ready') {
                this.scroll += this.speed;
                s.y = WORLD_H * 0.45 + Math.sin(this.time * 0.07) * 10;
                s.wing = 0.5 + Math.sin(this.time * 0.25) * 0.5;
                return;
            }
            if (this.state === 'dying') {
                s.vy += GRAVITY;
                s.y += s.vy;
                s.rot += 0.16;
                if (s.y > FLOOR - 12) {
                    s.y = FLOOR - 12;
                    if (s.vy > 3) fx.burst(s.x, FLOOR, 10, ['#d8c9a0', '#fff'], { speed: 3, angle: -Math.PI / 2, arc: 2 });
                    s.vy *= -0.35;
                }
                return;
            }
            if (this.state !== 'playing') return;

            const v = this.speed;
            this.scroll += v;
            this.phase = Math.min(this.phase + 0.006, Math.floor(this.score / THEME_EVERY));

            s.vy = Math.min(MAX_FALL, s.vy + GRAVITY);
            s.y += s.vy;
            if (s.y < 22) { s.y = 22; s.vy = Math.max(0, s.vy); }
            s.rot = lerp(s.rot, s.vy < 1 ? -0.35 : Math.min(1.1, (s.vy - 1) * 0.14), 0.18);
            if (s.safe > 0) s.safe--;

            this.spawnPillar();
            for (const p of this.pillars) {
                p.x -= v;
                if (p.sway) p.gapY = p.baseY + Math.sin(this.time * 0.03 + p.phase) * p.sway;
                if (!p.passed && p.x + PILLAR_W / 2 < s.x) this.passPillar(p);
            }
            this.pillars = this.pillars.filter(p => p.x > -PILLAR_W - 40);

            this.coins = this.coins.filter(c => {
                c.x -= v;
                if (Math.hypot(c.x - s.x, c.y - s.y) < 36) { this.collect(c); return false; }
                return c.x > -30;
            });

            this.checkCrash();
        },

        passPillar(p) {
            p.passed = true;
            const s = this.sandal;
            const perfect = Math.abs(s.y - p.gapY) < PERFECT_ZONE;
            this.score += perfect ? 2 : 1;
            if (perfect) {
                this.perfects++;
                this.streak++;
                this.bestStreak = Math.max(this.bestStreak, this.streak);
                fx.popup(s.x + 10, s.y - 40, this.streak > 1 ? `PERFECT ×${this.streak}` : 'PERFECT', '#ffe45c', 21);
                fx.ring(s.x, s.y, '#ffe45c', 70);
                sfx.perfect(this.streak);
                Arcade.buzz(12);
            } else {
                this.streak = 0;
                fx.popup(s.x + 10, s.y - 36, '+1', '#fff', 20);
                sfx.score();
            }
            const el = document.getElementById('big-score');
            el.classList.remove('bump');
            void el.offsetWidth; // restart the animation
            el.classList.add('bump');
            this.updateHUD();
        },

        collect(c) {
            if (c.kind === 'shield') {
                this.sandal.shield = true;
                fx.popup(c.x, c.y - 30, 'AMBROSIA!', '#9ff3ff', 20);
                fx.ring(c.x, c.y, '#9ff3ff', 80);
                sfx.shield();
            } else {
                this.runCoins++;
                this.totalCoins++;
                fx.burst(c.x, c.y, 7, ['#ffe45c', '#fff3b0'], { speed: 3, life: 22 });
                sfx.coin();
                const unlocked = SKINS.find(k => k.cost === this.totalCoins);
                if (unlocked) {
                    fx.say('NEW SANDAL!', '#ffe45c', unlocked.name);
                    sound.arp([523, 659, 784, 1047], 0.08, 0.25, 'triangle', 0.14);
                }
            }
            this.updateHUD();
        },

        checkCrash() {
            const s = this.sandal;
            const onFloor = s.y > FLOOR - 14;
            let hit = onFloor;
            if (!hit && s.safe <= 0) {
                // Slightly forgiving box around the shoe itself
                const l = s.x - 17, r = s.x + 18, t = s.y - 11, b = s.y + 11;
                hit = this.pillars.some(p => {
                    if (r < p.x || l > p.x + PILLAR_W) return false;
                    return t < p.gapY - p.gap / 2 || b > p.gapY + p.gap / 2;
                });
            }
            if (!hit) return;

            if (s.shield) {
                s.shield = false;
                s.safe = 100;
                s.vy = onFloor ? -11 : -5;
                if (onFloor) s.y = FLOOR - 15;
                fx.burst(s.x, s.y, 22, ['#9ff3ff', '#fff'], { speed: 6 });
                fx.ring(s.x, s.y, '#9ff3ff', 110);
                fx.popup(s.x, s.y - 40, 'SAVED!', '#9ff3ff', 22);
                fx.shake(6);
                sfx.save();
                Arcade.buzz(40);
                return;
            }
            this.crash();
        },

        crash() {
            const s = this.sandal;
            this.state = 'dying';
            s.vy = -7;
            sfx.crash();
            sound.playSong(null);
            fx.flash('#fff', 0.7);
            fx.shake(12);
            fx.burst(s.x, s.y, 26, [this.skin.wing, this.skin.strap, '#fff'], { speed: 6, life: 50 });
            Arcade.buzz(90);
            Arcade.freeze(5);
            store.set('flappyDrachmas', this.totalCoins);
            Arcade.after(55, () => {
                this.state = 'over';
                document.getElementById('big-score').classList.add('hidden');
                const medals = [[80, '🏆 Champion of Olympus'], [50, '🥇 Gold laurel'], [25, '🥈 Silver laurel'], [10, '🥉 Bronze laurel']];
                const got = medals.find(m => this.score >= m[0]);
                const next = medals.filter(m => this.score < m[0]).pop();
                Arcade.showGameOver({
                    score: this.score,
                    key: 'flappySandalHighScore',
                    note: got ? got[1] : `${next[0] - this.score} more for a bronze laurel`,
                    stats: [['Perfects', this.perfects], ['Best streak', this.bestStreak], ['Drachmas', `+${this.runCoins}`]]
                });
                renderSkins();
            });
        },

        updateHUD() {
            document.getElementById('big-score').textContent = this.score;
            document.getElementById('coins').textContent = `🪙 ${this.totalCoins}`;
        },

        // ---------- Drawing ----------
        theme() {
            const i = Math.floor(this.phase);
            const a = THEMES[i % THEMES.length];
            const b = THEMES[(i + 1) % THEMES.length];
            const t = this.phase - i;
            const out = { star: lerp(a.star, b.star, t), cycle: (i + t) % THEMES.length };
            for (const k of ['top', 'mid', 'low', 'hill', 'near', 'grass', 'soil']) out[k] = mix(a[k], b[k], t);
            return out;
        },

        draw(ctx) {
            const th = this.theme();
            ctx.scale(this.scale, this.scale);
            this.drawSky(ctx, th);

            for (const p of this.pillars) {
                const x = p.x - FLARE;
                const w = PILLAR_W + FLARE * 2;
                const bottom = p.gapY + p.gap / 2;
                const top = p.gapY - p.gap / 2;
                ctx.drawImage(pillarSprite, x, bottom, w, WORLD_H);
                ctx.save();
                ctx.translate(x, top);
                ctx.scale(1, -1);
                ctx.drawImage(pillarSprite, 0, 0, w, WORLD_H);
                ctx.restore();
            }

            for (const c of this.coins) this.drawPickup(ctx, c);
            this.drawGround(ctx, th);
            if (this.state !== 'menu') this.drawPlayer(ctx);
            fx.draw(ctx);

            if (this.state === 'ready') {
                ctx.globalAlpha = 0.65 + Math.sin(this.time * 0.1) * 0.35;
                Arcade.fitText(ctx, 'TAP TO FLY', this.W - 60, 34, 900);
                ctx.textAlign = 'center';
                ctx.lineWidth = 7;
                ctx.lineJoin = 'round';
                ctx.strokeStyle = 'rgba(60,30,0,0.75)';
                ctx.strokeText('TAP TO FLY', this.W / 2, WORLD_H * 0.62);
                ctx.fillStyle = '#fff';
                ctx.fillText('TAP TO FLY', this.W / 2, WORLD_H * 0.62);
                ctx.globalAlpha = 1;
            }
        },

        drawSky(ctx, th) {
            const W = this.W;
            const sky = ctx.createLinearGradient(0, 0, 0, FLOOR);
            sky.addColorStop(0, th.top);
            sky.addColorStop(0.6, th.mid);
            sky.addColorStop(1, th.low);
            ctx.fillStyle = sky;
            ctx.fillRect(-20, -20, W + 40, WORLD_H + 40);

            if (th.star > 0.05) {
                ctx.fillStyle = '#fff';
                for (const st of this.stars) {
                    ctx.globalAlpha = th.star * (0.5 + 0.5 * Math.sin(this.time * 0.04 + st.p));
                    ctx.fillRect(st.x * W, st.y, st.r, st.r);
                }
                ctx.globalAlpha = 1;
            }

            // Sun by day, moon by night
            const night = th.star;
            const sx = W * 0.76, sy = 130 + night * 10;
            const glow = ctx.createRadialGradient(sx, sy, 20, sx, sy, 130);
            glow.addColorStop(0, night > 0.5 ? 'rgba(210,220,255,0.35)' : 'rgba(255,230,140,0.6)');
            glow.addColorStop(1, 'rgba(255,230,140,0)');
            ctx.fillStyle = glow;
            ctx.fillRect(sx - 130, sy - 130, 260, 260);
            ctx.fillStyle = night > 0.5 ? '#e8ecff' : '#fff1a8';
            ctx.beginPath();
            ctx.arc(sx, sy, 34, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = '#fff';
            for (const c of this.clouds) {
                const span = W + 300;
                const x = ((c.x - this.scroll * c.depth) % span + span) % span - 150;
                ctx.globalAlpha = 0.65 - night * 0.45;
                ctx.beginPath();
                ctx.ellipse(x, c.y, c.size * 0.75, c.size * 0.16, 0, 0, Math.PI * 2);
                ctx.ellipse(x - c.size * 0.2, c.y - c.size * 0.14, c.size * 0.3, c.size * 0.2, 0, 0, Math.PI * 2);
                ctx.ellipse(x + c.size * 0.2, c.y - c.size * 0.2, c.size * 0.36, c.size * 0.26, 0, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.globalAlpha = 1;

            // Mount Olympus and nearer hills, each scrolling at its own depth
            this.drawRidge(ctx, th.hill, this.scroll * 0.15, 470, 90, 0.006);
            this.drawTemples(ctx, th);
            this.drawRidge(ctx, th.near, this.scroll * 0.4, 590, 36, 0.011);
        },

        drawRidge(ctx, color, off, base, amp, freq) {
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.moveTo(-20, FLOOR);
            for (let x = -20; x <= this.W + 30; x += 14) {
                const u = (x + off) * freq;
                ctx.lineTo(x, base - Math.sin(u) * amp - Math.sin(u * 2.3 + 1) * amp * 0.45);
            }
            ctx.lineTo(this.W + 30, FLOOR);
            ctx.fill();
        },

        drawTemples(ctx, th) {
            const span = 620;
            const off = this.scroll * 0.27;
            ctx.fillStyle = th.low;
            ctx.globalAlpha = 0.5;
            for (let i = -1; i < this.W / span + 1; i++) {
                const x = i * span + 300 - (off % span);
                const y = 540;
                ctx.beginPath();
                ctx.moveTo(x - 58, y - 52);
                ctx.lineTo(x, y - 80);
                ctx.lineTo(x + 58, y - 52);
                ctx.fill();
                ctx.fillRect(x - 54, y - 50, 108, 7);
                for (let c = 0; c < 6; c++) ctx.fillRect(x - 50 + c * 18.5, y - 43, 8, 60);
                ctx.fillRect(x - 60, y + 15, 120, 80);
            }
            ctx.globalAlpha = 1;
        },

        drawGround(ctx, th) {
            ctx.fillStyle = th.soil;
            ctx.fillRect(-20, FLOOR, this.W + 40, GROUND_H + 40);
            ctx.fillStyle = th.grass;
            ctx.fillRect(-20, FLOOR, this.W + 40, 20);
            ctx.fillStyle = 'rgba(255,255,255,0.28)';
            ctx.fillRect(-20, FLOOR, this.W + 40, 4);
            ctx.fillStyle = 'rgba(0,0,0,0.13)';
            // Greek key pattern
            const off = this.scroll % 44;
            for (let x = -44 - off; x < this.W + 44; x += 44) {
                ctx.fillRect(x, FLOOR + 32, 34, 5);
                ctx.fillRect(x + 29, FLOOR + 32, 5, 28);
                ctx.fillRect(x + 11, FLOOR + 55, 23, 5);
                ctx.fillRect(x + 11, FLOOR + 43, 5, 17);
            }
        },

        drawPickup(ctx, c) {
            const y = c.y + Math.sin(this.time * 0.09 + c.x * 0.01) * 3;
            if (c.kind === 'shield') {
                ctx.fillStyle = 'rgba(159,243,255,0.35)';
                ctx.beginPath();
                ctx.arc(c.x, y, 25 + Math.sin(this.time * 0.12) * 3, 0, Math.PI * 2);
                ctx.fill();
                Arcade.emoji(ctx, '🏺', c.x, y, 30);
                return;
            }
            const squash = Math.abs(Math.cos(this.time * 0.07 + c.x * 0.004)) * 0.75 + 0.25;
            ctx.fillStyle = '#b97800';
            ctx.beginPath();
            ctx.ellipse(c.x, y, 13 * squash, 13, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#ffd84a';
            ctx.beginPath();
            ctx.ellipse(c.x, y, 10.5 * squash, 10.5, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = 'rgba(255,255,255,0.75)';
            ctx.beginPath();
            ctx.ellipse(c.x - 3 * squash, y - 3, 2.5 * squash, 4, 0, 0, Math.PI * 2);
            ctx.fill();
        },

        drawPlayer(ctx) {
            const s = this.sandal;
            ctx.save();
            ctx.translate(s.x, s.y);
            if (s.shield) {
                const r = 36 + Math.sin(this.time * 0.1) * 2;
                ctx.fillStyle = 'rgba(159,243,255,0.22)';
                ctx.strokeStyle = 'rgba(200,250,255,0.9)';
                ctx.lineWidth = 2.5;
                ctx.beginPath();
                ctx.arc(0, 0, r, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
            }
            if (s.safe > 0 && s.safe % 10 < 5) ctx.globalAlpha = 0.4;
            ctx.rotate(s.rot);
            ctx.scale(1.12, 1.12);
            drawSandal(ctx, this.skin, s.wing);
            ctx.restore();
        }
    };

    // ---------- Skin picker ----------
    function renderSkins() {
        const saved = store.get('flappySkin', 'leather');
        game.skin = SKINS.find(k => k.id === saved && k.cost <= game.totalCoins) || SKINS[0];
        const box = document.getElementById('skins');
        const info = document.getElementById('skin-info');
        const next = SKINS.find(k => k.cost > game.totalCoins);
        info.textContent = next ? `🪙 ${game.totalCoins} / ${next.cost} for ${next.name}` : `🪙 ${game.totalCoins} · all sandals unlocked`;
        box.replaceChildren(...SKINS.map(skin => {
            const b = document.createElement('button');
            const locked = skin.cost > game.totalCoins;
            b.type = 'button';
            b.className = `skin${locked ? ' locked' : ''}${skin === game.skin ? ' selected' : ''}`;
            b.setAttribute('aria-label', locked ? `${skin.name}, locked` : skin.name);
            const c = document.createElement('canvas');
            c.width = c.height = 156;
            const g = c.getContext('2d');
            g.translate(80, 100);
            g.scale(2.3, 2.3);
            drawSandal(g, skin, 0);
            b.append(c);
            b.addEventListener('click', () => {
                if (locked) {
                    info.textContent = `${skin.name}: collect ${skin.cost - game.totalCoins} more drachmas`;
                    return;
                }
                store.set('flappySkin', skin.id);
                sfx.coin();
                renderSkins();
                info.textContent = skin.name;
            });
            return b;
        }));
    }

    Arcade.run(game);
    renderSkins();

    const canvas = view.canvas;
    canvas.addEventListener('pointerdown', e => { e.preventDefault(); game.flap(); });
    document.addEventListener('keydown', e => {
        if (e.repeat || Arcade.ui.paused) return;
        if (e.code === 'Space' || e.key === 'ArrowUp' || e.key === 'w') { e.preventDefault(); game.flap(); }
    });
})();
