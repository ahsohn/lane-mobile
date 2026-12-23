// ============================================
// ANT SURFER - Subway Surfer Style Game
// Surf on slithering snakes through the garden!
//
// World space: x is sideways, y is height, z is distance ahead of the ant.
// project() turns that into screen space.
// ============================================
(function () {
    const { fx, sound, clamp, lerp, rand, pick, mix, view } = Arcade;

    const CAMERA = 520;           // larger = flatter perspective
    const FAR = 2700;
    const SEG = 44;               // snake band length
    const START_SPEED = 9.5;
    const MAX_SPEED = 23;
    const JUMP = 13.2;
    const GRAVITY = 0.74;
    const DUCK_FRAMES = 36;
    const TREATS_PER_MULT = 25;
    const MAX_MULT = 6;
    const THEME_LENGTH = 26000;
    const POWER = {
        shield: { frames: 720, label: 'SHIELD', color: '#4fe3ff', icon: '🛡️' },
        magnet: { frames: 540, label: 'MAGNET', color: '#ff6b6b', icon: '🧲' },
        double: { frames: 540, label: 'DOUBLE', color: '#ffe45c', icon: '✨' },
        wings: { frames: 330, label: 'WINGS', color: '#d7b6ff', icon: '🪽' }
    };

    // clear: how the ant can get past without leaving the lane
    const OBSTACLES = {
        rock: { clear: 'jump' }, twig: { clear: 'jump' }, beetle: { clear: 'jump' },
        web: { clear: 'duck' }, bird: { clear: 'duck' },
        mushroom: { clear: null }, gnome: { clear: null }
    };
    const LOW = ['rock', 'twig', 'beetle'];
    const HIGH = ['web', 'bird'];
    const TALL = ['mushroom', 'gnome'];
    const TREATS = { sugar: 10, crumb: 5, honeydew: 25 };

    const SNAKES = [
        { body: '#3f9b45', band: '#2a7434', back: '#a4dd6c', edge: '#1b4f25' },
        { body: '#c9743a', band: '#a35427', back: '#ffca80', edge: '#6b3315' },
        { body: '#3b82d6', band: '#285fae', back: '#9cd3ff', edge: '#173c74' }
    ];

    const THEMES = [
        { sky: '#58bdf0', low: '#e3f7d6', grass: '#5cb848', grass2: '#51a93f', far: '#3f8f45', glow: '#fff3b0', dark: 0 },
        { sky: '#ff7f6b', low: '#ffd98a', grass: '#9aa23f', grass2: '#8b9336', far: '#7a6a3a', glow: '#ffd36b', dark: 0 },
        { sky: '#121a48', low: '#3f5a98', grass: '#2a5a55', grass2: '#244e4b', far: '#1a3a48', glow: '#dfe8ff', dark: 1 }
    ];

    const SONG = {
        bpm: 132,
        tracks: [
            { type: 'triangle', vol: 0.12, len: 1.3, notes: 'c5 . e5 g5 . e5 . c5 d5 . f5 a5 . f5 . d5 e5 . g5 c6 . g5 . e5 d5 . b4 g4 . b4 d5 . c5 . e5 g5 . e5 . c5 a4 . c5 f5 . c5 . a4 g4 . b4 d5 . f5 . d5 c5 . . e5 c5 . . .' },
            { type: 'square', vol: 0.045, len: 1, notes: 'c2 . c3 . c2 . c3 . f2 . f3 . f2 . f3 . c2 . c3 . e2 . e3 . g2 . g3 . g2 . b2 . c2 . c3 . c2 . c3 . f2 . f3 . a2 . a3 . g2 . g3 . b2 . g2 . c2 . g2 . c3 . . .' },
            { type: 'sine', vol: 0.34, notes: 'k . . . k . . . k . . . k . k .' },
            { type: 'sine', vol: 0.05, notes: '. . h . . . h . . . h . . h h .' }
        ]
    };

    const sfx = {
        swipe() { sound.noise(0.13, 0.12, { freq: 800, to: 2200, filter: 'bandpass' }); },
        jump() { sound.tone(300, 0.22, 'square', 0.05, { to: 760 }); },
        duck() { sound.tone(420, 0.18, 'square', 0.05, { to: 150 }); },
        land() { sound.noise(0.08, 0.12, { freq: 500, to: 150 }); },
        treat(n) { sound.tone(700 * Math.pow(1.0595, [0, 2, 4, 7, 9, 12][n % 6]), 0.11, 'sine', 0.12); },
        power() { sound.arp([523, 659, 784, 1047, 1319], 0.05, 0.14, 'triangle', 0.13); },
        level() { sound.arp([659, 988, 1319], 0.07, 0.2, 'square', 0.06); },
        smash() { sound.noise(0.25, 0.28, { freq: 2200, to: 200 }); },
        crash() { sound.noise(0.5, 0.36, { freq: 1500, to: 80 }); sound.tone(230, 0.6, 'sawtooth', 0.14, { to: 45 }); }
    };

    const game = {
        state: 'menu', // menu, playing, dying, over
        time: 0,
        travel: 0,
        speed: START_SPEED,
        things: [],
        plants: [],
        ant: null,
        power: {},

        isActive() { return this.state === 'playing'; },

        layout(w, h) {
            this.w = w;
            this.h = h;
            this.horizon = h * 0.25;
            this.groundY = h * 0.8;
            this.lane = Math.min(w * 0.3, h * 0.2, 170);
            this.unit = this.lane / 118; // art is drawn for a 118px lane
            this.plants = [];
            for (let z = -60; z < FAR; z += 75) this.addPlant(z);
        },

        // ---------- Projection ----------
        project(x, y, z) {
            const s = CAMERA / (CAMERA + z);
            const depth = 1 - s;
            const bend = Math.sin(this.travel * 0.00023) * this.w * 0.42;
            return {
                x: this.w / 2 + (x - this.camX()) * s + bend * depth * depth,
                y: this.horizon + (this.groundY - this.horizon) * s - y * s * this.unit,
                s
            };
        },

        camX() { return this.ant ? this.ant.x * 0.35 : 0; },

        // Sideways slither of a snake at distance z
        wave(lane, z) {
            const d = this.travel + z;
            return (Math.sin(d * 0.0052 + lane * 2.1 + this.time * 0.02) + Math.sin(d * 0.0021 + lane)) * this.lane * 0.09;
        },

        laneX(lane) { return (lane - 1) * this.lane; },

        addPlant(z) {
            const side = Math.random() < 0.5 ? -1 : 1;
            this.plants.push({
                z, x: side * this.lane * rand(1.85, 4.2), size: rand(0.8, 1.7), hue: pick(['#ff6fa5', '#ffd23f', '#b18cff', '#ff8f4d', '#ffffff']),
                kind: pick(['grass', 'grass', 'flower', 'flower', 'clover', 'pebble'])
            });
        },

        // ---------- Run ----------
        start() {
            this.state = 'playing';
            this.time = 0;
            this.travel = 0;
            this.speed = START_SPEED;
            this.score = 0;
            this.treats = 0;
            this.mult = 1;
            this.dodged = 0;
            this.things = [];
            this.power = {};
            this.safe = 0;
            this.nextRow = 500;
            this.rowsToPower = 6;
            this.lastFree = 1;
            this.themeIndex = 0;
            this.ant = { lane: 1, x: 0, y: 0, vy: 0, duck: 0, tilt: 0, legs: 0, squash: 0, buffer: 0, spin: 0 };
            this.updateHUD();
            sound.playSong(SONG);
            fx.say('SURF!', '#d9ff9c', 'Swipe ← ↑ → ↓', 100);
        },

        move(dir) {
            if (this.state !== 'playing') return;
            const lane = clamp(this.ant.lane + dir, 0, 2);
            if (lane === this.ant.lane) return;
            this.ant.lane = lane;
            sfx.swipe();
        },

        jump() {
            if (this.state !== 'playing' || this.power.wings) return;
            const a = this.ant;
            if (a.y > 0) { a.buffer = 9; return; } // jump again on landing
            a.vy = JUMP;
            a.y = 0.1;
            a.duck = 0;
            sfx.jump();
        },

        duck() {
            if (this.state !== 'playing' || this.power.wings) return;
            const a = this.ant;
            if (a.y > 0) a.vy = -15; // slam down out of a jump
            a.duck = DUCK_FRAMES;
            a.buffer = 0;
            sfx.duck();
        },

        update() {
            this.time++;
            if (this.state === 'over') return;
            if (this.state === 'dying') {
                this.speed *= 0.93;
                this.ant.spin += 0.22;
                this.ant.y += this.ant.vy;
                this.ant.vy -= GRAVITY;
                if (this.ant.y < 0) { this.ant.y = 0; this.ant.vy *= -0.4; }
            }
            if (this.state === 'playing') this.updateAnt();
            if (this.state === 'menu') this.speed = 5;

            this.travel += this.speed;
            for (const p of this.plants) p.z -= this.speed;
            const gone = this.plants.filter(p => p.z < -260).length;
            this.plants = this.plants.filter(p => p.z >= -260);
            for (let i = 0; i < gone; i++) this.addPlant(FAR + rand(-60, 0));

            for (const t of this.things) t.z -= this.speed + (t.kind === 'beetle' ? 2.2 : t.kind === 'bird' ? 4 : 0);
            this.things = this.things.filter(t => !t.gone && t.z > -240);
            if (this.state === 'playing') {
                this.spawn();
                this.checkThings();
            }
        },

        updateAnt() {
            const a = this.ant;
            this.speed = Math.min(MAX_SPEED, START_SPEED + this.travel * 0.00009);
            sound.tempo = 1 + (this.speed - START_SPEED) * 0.018;

            const goal = this.laneX(a.lane);
            const dx = (goal - a.x) * 0.24;
            a.x += dx;
            a.tilt = lerp(a.tilt, clamp(dx / this.lane * 3.2, -0.5, 0.5), 0.3);
            a.legs += 0.4;
            a.squash *= 0.85;
            if (a.duck > 0) a.duck--;
            if (a.buffer > 0) a.buffer--;
            if (this.safe > 0) this.safe--;

            if (this.power.wings) {
                a.y = lerp(a.y, 165 + Math.sin(this.time * 0.1) * 6, 0.1);
                a.vy = 0;
            } else if (a.y > 0) {
                a.vy -= GRAVITY;
                a.y += a.vy;
                if (a.y <= 0) {
                    a.y = 0;
                    a.vy = 0;
                    a.squash = 1;
                    sfx.land();
                    const p = this.project(a.x + this.wave(a.lane, 0), 0, 0);
                    fx.burst(p.x, p.y, 8, ['#fff', '#d9ff9c'], { speed: 3, angle: -Math.PI / 2, arc: 2.6, life: 18, size: 4 });
                    if (a.buffer > 0) this.jump();
                }
            }

            for (const k of Object.keys(this.power)) {
                if (--this.power[k] > 0) continue;
                delete this.power[k];
                if (k === 'wings') this.safe = 70;
            }

            this.score += this.speed * 0.022 * this.mult * (this.power.double ? 2 : 1);
            const theme = Math.floor(this.travel / THEME_LENGTH);
            if (theme !== this.themeIndex) {
                this.themeIndex = theme;
                fx.say(['MORNING GARDEN', 'GOLDEN HOUR', 'MOONLIT GARDEN'][theme % 3], '#ffe45c', '', 100);
                sfx.level();
            }
            this.updateHUD();
        },

        // ---------- Spawning ----------
        // Every row leaves a way through: an open lane, or something to jump or duck
        spawn() {
            if (this.travel < this.nextRow) return;
            const hard = clamp(this.travel / 60000, 0, 1);
            const z = FAR;
            const lanes = [0, 1, 2].sort(() => Math.random() - 0.5);
            const row = {};
            const roll = Math.random();
            if (this.travel < 2200) {
                row[lanes[0]] = pick(LOW);
            } else if (roll < 0.34 - hard * 0.2) {
                row[lanes[0]] = pick([...LOW, ...TALL, ...HIGH]);
            } else if (roll < 0.8 - hard * 0.12) {
                row[lanes[0]] = pick(TALL);
                row[lanes[1]] = pick([...TALL, ...LOW, ...HIGH]);
            } else {
                // Full row: at least one lane can be jumped or ducked
                const easy = pick([LOW, HIGH]);
                row[lanes[0]] = pick(easy);
                row[lanes[1]] = Math.random() < 0.5 ? pick(easy) : pick(TALL);
                row[lanes[2]] = pick(TALL);
            }
            for (const lane of Object.keys(row)) {
                // Movers start further back so they arrive together with their row
                const lead = row[lane] === 'beetle' ? 2.2 : row[lane] === 'bird' ? 4 : 0;
                this.things.push({ type: 'obstacle', kind: row[lane], lane: +lane, z: z + lead * (z / this.speed), phase: rand(0, 6) });
            }

            const gap = this.speed * lerp(62, 43, hard);
            const free = lanes.filter(l => !row[l]);
            const jumpLane = lanes.find(l => LOW.includes(row[l]) && row[l] !== 'beetle');
            if (--this.rowsToPower <= 0) {
                this.rowsToPower = Math.round(rand(9, 14));
                const lane = free.length ? pick(free) : pick(lanes);
                this.things.push({ type: 'power', kind: pick(Object.keys(POWER)), lane, z: z + gap * 0.5, y: 32 });
            } else if (jumpLane !== undefined && Math.random() < 0.5) {
                for (let i = -2; i <= 2; i++) this.addTreat(jumpLane, z + i * 62, 36 + (4 - i * i) * 22);
            } else if (Math.random() < 0.8) {
                const lane = free.length ? pick(free) : lanes[0];
                const n = free.length ? 6 : 3;
                for (let i = 0; i < n; i++) this.addTreat(lane, z + gap * 0.28 + i * 62, 26);
            }
            this.nextRow = this.travel + gap;
        },

        addTreat(lane, z, y) {
            const r = Math.random();
            this.things.push({ type: 'treat', kind: r < 0.5 ? 'sugar' : r < 0.88 ? 'crumb' : 'honeydew', lane, z, y, dx: 0 });
        },

        // ---------- Collisions ----------
        checkThings() {
            const a = this.ant;
            for (const t of this.things) {
                const tx = this.laneX(t.lane);
                if (t.type !== 'obstacle') {
                    if (this.power.magnet && t.type === 'treat' && t.z < 520 && t.z > -40) {
                        t.dx = lerp(t.dx, a.x - tx, 0.2);
                        t.y = lerp(t.y, a.y + 26, 0.2);
                    }
                    const near = Math.abs(tx + t.dx - a.x) < this.lane * 0.45 && Math.abs(t.z) < 34 + this.speed;
                    if (near && Math.abs(t.y - (a.y + 28)) < 56) this.collect(t);
                    continue;
                }
                if (t.passed || Math.abs(t.z) > 26) {
                    if (!t.passed && t.z < -26) { t.passed = true; this.dodged++; }
                    continue;
                }
                if (Math.abs(tx - a.x) > this.lane * 0.46) continue;
                const { clear } = OBSTACLES[t.kind];
                if (a.y > 120 || (clear === 'jump' && a.y > 26) || (clear === 'duck' && a.duck > 0 && a.y < 30)) continue;
                if (this.safe > 0) continue;
                if (this.power.shield) {
                    delete this.power.shield;
                    this.safe = 60;
                    const p = this.project(a.x, 40, 0);
                    fx.burst(p.x, p.y, 28, ['#4fe3ff', '#fff'], { speed: 8, size: 4 });
                    fx.ring(p.x, p.y, '#4fe3ff', 150, 7);
                    fx.popup(p.x, p.y - 80, 'SHIELD BROKEN', '#4fe3ff', 20);
                    fx.shake(9);
                    sfx.smash();
                    Arcade.buzz(50);
                    t.gone = true;
                    continue;
                }
                this.crash(t);
                return;
            }
        },

        collect(t) {
            t.gone = true;
            const p = this.project(this.laneX(t.lane) + t.dx + this.wave(t.lane, 0), t.y, 0);
            if (t.type === 'power') {
                const def = POWER[t.kind];
                this.power[t.kind] = def.frames;
                fx.say(`${def.label}!`, def.color, '', 60);
                fx.ring(p.x, p.y, def.color, 130, 6);
                fx.burst(p.x, p.y, 20, [def.color, '#fff'], { speed: 6 });
                sfx.power();
                Arcade.buzz(30);
                if (t.kind === 'wings') {
                    this.ant.duck = 0;
                    // A trail of sugar in the sky, weaving between lanes
                    let lane = this.ant.lane;
                    for (let i = 0; i < 40; i++) {
                        if (i % 8 === 7) lane = clamp(lane + pick([-1, 1]), 0, 2);
                        this.addTreat(lane, 500 + i * 95, 192);
                    }
                }
                return;
            }
            const value = TREATS[t.kind] * this.mult * (this.power.double ? 2 : 1);
            this.score += value;
            this.treats++;
            sfx.treat(this.treats);
            fx.burst(p.x, p.y, 5, t.kind === 'honeydew' ? '#b8ff6b' : '#fff6c9', { speed: 3, life: 16 });
            if (t.kind === 'honeydew') fx.popup(p.x, p.y - 30, `+${value}`, '#b8ff6b', 18);
            const mult = Math.min(MAX_MULT, 1 + Math.floor(this.treats / TREATS_PER_MULT));
            if (mult > this.mult) {
                this.mult = mult;
                fx.popup(this.w / 2, this.h * 0.42, `SCORE ×${mult}`, '#ffe45c', 30);
                sfx.level();
            }
        },

        crash(t) {
            this.state = 'dying';
            this.ant.vy = 9;
            this.ant.y = Math.max(1, this.ant.y);
            sound.playSong(null);
            sfx.crash();
            Arcade.freeze(7);
            fx.flash('#fff', 0.6);
            fx.shake(15);
            const p = this.project(this.ant.x, 40, 0);
            fx.burst(p.x, p.y, 34, ['#7a4a34', '#ffe45c', '#fff'], { speed: 8, size: 5, life: 50 });
            Arcade.buzz([80, 40, 120]);
            const notes = {
                rock: 'Stubbed all six toes on a rock', twig: 'Tripped over a twig', beetle: 'Headbutted a beetle',
                web: 'Tangled in a web. Swipe down to duck!', bird: 'Snatched by a bird. Swipe down to duck!',
                mushroom: 'Bonked a mushroom', gnome: 'The gnome was not amused'
            };
            Arcade.after(65, () => {
                this.state = 'over';
                Arcade.showGameOver({
                    score: Math.floor(this.score),
                    key: 'antSurferHighScore',
                    note: notes[t.kind],
                    stats: [['Distance', `${Math.floor(this.travel / 100)} m`], ['Treats', this.treats], ['Dodged', this.dodged]]
                });
            });
        },

        updateHUD() {
            document.getElementById('score').textContent = Math.floor(this.score).toLocaleString();
            document.getElementById('mult').textContent = `×${this.mult * (this.power.double ? 2 : 1)}`;
            document.getElementById('treats').textContent = `🍬 ${this.treats}`;
        },

        // ---------- Drawing ----------
        theme() {
            const p = this.travel / THEME_LENGTH;
            const i = Math.floor(p);
            const t = clamp((p - i - 0.88) / 0.12, 0, 1);
            const a = THEMES[i % 3], b = THEMES[(i + 1) % 3];
            const out = { dark: lerp(a.dark, b.dark, t) };
            for (const k of ['sky', 'low', 'grass', 'grass2', 'far', 'glow']) out[k] = mix(a[k], b[k], t);
            return out;
        },

        draw(ctx) {
            const th = this.theme();
            this.drawBackdrop(ctx, th);
            for (let i = 0; i < 3; i++) this.drawSnake(ctx, i);

            // Haze where the snakes meet the horizon
            const haze = ctx.createLinearGradient(0, this.horizon, 0, this.horizon + this.h * 0.12);
            haze.addColorStop(0, th.low);
            haze.addColorStop(1, 'rgba(255,255,255,0)');
            ctx.globalAlpha = 0.6;
            ctx.fillStyle = haze;
            ctx.fillRect(-20, this.horizon, this.w + 40, this.h * 0.12);
            ctx.globalAlpha = 1;
            for (let i = 0; i < 3; i++) this.drawHead(ctx, i);

            // Far to near, with the ant slotted in at z = 0
            const items = [...this.things, ...this.plants].filter(o => o.z < FAR).sort((p, q) => q.z - p.z);
            let antDrawn = !this.ant || this.state === 'menu';
            for (const o of items) {
                if (!antDrawn && o.z < 0) { this.drawAnt(ctx); antDrawn = true; }
                if (o.type) this.drawThing(ctx, o);
                else this.drawPlant(ctx, o);
            }
            if (!antDrawn) this.drawAnt(ctx);

            if (th.dark > 0.02) this.drawNight(ctx, th.dark);
            fx.draw(ctx);
            if (this.state === 'playing') this.drawPowerBars(ctx);
        },

        drawBackdrop(ctx, th) {
            const { w, h, horizon } = this;
            const sky = ctx.createLinearGradient(0, 0, 0, horizon);
            sky.addColorStop(0, th.sky);
            sky.addColorStop(1, th.low);
            ctx.fillStyle = sky;
            ctx.fillRect(-20, -20, w + 40, horizon + 22);

            ctx.fillStyle = th.glow;
            ctx.globalAlpha = 0.3;
            ctx.beginPath();
            ctx.arc(w * 0.78, horizon * 0.5, 44, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 1;
            ctx.beginPath();
            ctx.arc(w * 0.78, horizon * 0.5, 27, 0, Math.PI * 2);
            ctx.fill();

            // Giant grass and flowers on the skyline
            const drift = Math.sin(this.travel * 0.00023) * w * 0.3;
            for (let i = -4; i < w / 26 + 4; i++) {
                const x = i * 26 + (drift % 26);
                const n = Math.abs(Math.sin((i - Math.floor(drift / 26)) * 12.9898));
                const tall = 26 + n * horizon * 0.42;
                ctx.fillStyle = th.far;
                ctx.beginPath();
                ctx.moveTo(x - 15, horizon + 2);
                ctx.quadraticCurveTo(x - 4, horizon - tall * 0.6, x + (n - 0.5) * 26, horizon - tall);
                ctx.quadraticCurveTo(x + 8, horizon - tall * 0.5, x + 15, horizon + 2);
                ctx.fill();
            }

            ctx.fillStyle = th.grass;
            ctx.fillRect(-20, horizon, w + 40, h - horizon + 20);
            // Mown stripes rushing past give the sense of speed
            ctx.fillStyle = th.grass2;
            const stripe = 260;
            for (let z = -(this.travel % (stripe * 2)) - 200; z < FAR; z += stripe * 2) {
                const near = this.project(0, 0, Math.max(z, -330)).y;
                const far = this.project(0, 0, Math.max(z + stripe, -330)).y;
                ctx.fillRect(-20, far, w + 40, near - far);
            }
        },

        drawSnake(ctx, lane) {
            const c = SNAKES[lane];
            const half = this.lane * 0.4;
            const start = -Math.ceil(330 / SEG) * SEG - (this.travel % SEG);
            const first = Math.floor(this.travel / SEG);
            const pts = [];
            for (let i = 0, z = start; z < FAR; i++, z += SEG) {
                // Long bands are fine far away, where each covers under a pixel or two
                if (z > 1100 && i % 2) continue;
                pts.push({ p: this.project(this.laneX(lane) + this.wave(lane, z), 0, Math.max(z, -330)), i: i + first });
            }
            const strip = (from, to, lift, color) => {
                ctx.fillStyle = color;
                ctx.beginPath();
                for (const { p } of pts) ctx.lineTo(p.x + from * half * p.s, p.y - lift * p.s);
                for (let k = pts.length - 1; k >= 0; k--) ctx.lineTo(pts[k].p.x + to * half * pts[k].p.s, pts[k].p.y - lift * pts[k].p.s);
                ctx.fill();
            };
            strip(-1.12, 1.16, -7, 'rgba(0,0,0,0.22)');
            strip(-1, 1, 0, c.edge);
            strip(-0.9, 0.9, 2, c.body);
            ctx.fillStyle = c.band;
            ctx.beginPath();
            for (let k = 0; k < pts.length - 1; k++) {
                if (((pts[k].i % 6) + 6) % 6 >= 3) continue;
                const a = pts[k].p, b = pts[k + 1].p;
                ctx.moveTo(a.x - half * 0.9 * a.s, a.y - 2);
                ctx.lineTo(a.x + half * 0.9 * a.s, a.y - 2);
                ctx.lineTo(b.x + half * 0.9 * b.s, b.y - 2);
                ctx.lineTo(b.x - half * 0.9 * b.s, b.y - 2);
            }
            ctx.fill();
            strip(-0.2, 0.2, 3, c.back);
            strip(-0.76, -0.62, 3, 'rgba(255,255,255,0.22)');
            // Diamonds down the spine
            ctx.fillStyle = c.edge;
            ctx.beginPath();
            for (const { p, i } of pts) {
                if (p.s < 0.25 || ((i % 6) + 6) % 6 !== 1) continue;
                const r = half * 0.17 * p.s;
                ctx.moveTo(p.x, p.y - r * 1.5);
                ctx.lineTo(p.x + r, p.y - r * 0.4);
                ctx.lineTo(p.x, p.y + r * 0.7);
                ctx.lineTo(p.x - r, p.y - r * 0.4);
            }
            ctx.fill();
        },

        // Heads rear up on the horizon and look back at the ant
        drawHead(ctx, lane) {
            const c = SNAKES[lane];
            const p = this.project(this.laneX(lane) + this.wave(lane, FAR), 0, FAR);
            const r = this.lane * 0.18;
            const x = p.x + (lane - 1) * r * 1.5;
            const y = this.horizon - r * 0.9 + Math.sin(this.time * 0.05 + lane * 2) * 3;
            ctx.strokeStyle = c.body;
            ctx.lineWidth = r * 0.9;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(p.x, p.y + 4);
            ctx.quadraticCurveTo(x, p.y, x, y);
            ctx.stroke();
            if ((this.time + lane * 37) % 110 < 16) {
                ctx.strokeStyle = '#e8304a';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.moveTo(x, y + r * 0.5);
                ctx.lineTo(x, y + r * 1.4);
                ctx.lineTo(x - 4, y + r * 1.75);
                ctx.moveTo(x, y + r * 1.4);
                ctx.lineTo(x + 4, y + r * 1.75);
                ctx.stroke();
            }
            ctx.fillStyle = c.body;
            ctx.beginPath();
            ctx.ellipse(x, y, r * 1.15, r * 0.85, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = c.back;
            ctx.beginPath();
            ctx.ellipse(x, y + r * 0.4, r * 0.8, r * 0.36, 0, 0, Math.PI * 2);
            ctx.fill();
            const blink = (this.time + lane * 53) % 190 < 7 ? 0.15 : 1;
            for (const k of [-1, 1]) {
                ctx.fillStyle = '#fff';
                ctx.beginPath();
                ctx.ellipse(x + k * r * 0.52, y - r * 0.38, r * 0.34, r * 0.34 * blink, 0, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = '#111';
                ctx.beginPath();
                ctx.ellipse(x + k * r * 0.52, y - r * 0.33, r * 0.12, r * 0.24 * blink, 0, 0, Math.PI * 2);
                ctx.fill();
            }
        },

        drawPlant(ctx, o) {
            const p = this.project(o.x, 0, o.z);
            if (p.x < -90 || p.x > this.w + 90) return;
            const k = p.s * o.size * this.unit;
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.scale(k, k);
            const sway = Math.sin(this.time * 0.04 + o.x) * 4;
            switch (o.kind) {
                case 'grass':
                    for (let i = -2; i <= 2; i++) {
                        ctx.fillStyle = i % 2 ? '#3f9a3c' : '#2f8034';
                        ctx.beginPath();
                        ctx.moveTo(i * 8 - 6, 2);
                        ctx.quadraticCurveTo(i * 9, -34, i * 15 + sway, -62 + Math.abs(i) * 13);
                        ctx.quadraticCurveTo(i * 10 + 6, -26, i * 8 + 6, 2);
                        ctx.fill();
                    }
                    break;
                case 'flower':
                    ctx.strokeStyle = '#2f8034';
                    ctx.lineWidth = 6;
                    ctx.beginPath();
                    ctx.moveTo(0, 2);
                    ctx.quadraticCurveTo(-5, -36, sway, -72);
                    ctx.stroke();
                    ctx.fillStyle = o.hue;
                    for (let i = 0; i < 6; i++) {
                        const a = i * Math.PI / 3;
                        ctx.beginPath();
                        ctx.arc(sway + Math.cos(a) * 15, -76 + Math.sin(a) * 14, 11, 0, Math.PI * 2);
                        ctx.fill();
                    }
                    ctx.fillStyle = '#ffb52e';
                    ctx.beginPath();
                    ctx.arc(sway, -76, 9, 0, Math.PI * 2);
                    ctx.fill();
                    break;
                case 'clover':
                    ctx.fillStyle = '#2f8a40';
                    for (const [x, y] of [[-10, -22], [10, -22], [0, -36]]) {
                        ctx.beginPath();
                        ctx.arc(x, y, 12, 0, Math.PI * 2);
                        ctx.fill();
                    }
                    ctx.fillRect(-2, -24, 4, 26);
                    break;
                default:
                    ctx.fillStyle = '#9aa0a4';
                    ctx.beginPath();
                    ctx.ellipse(0, -6, 18, 11, 0, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.fillStyle = 'rgba(255,255,255,0.35)';
                    ctx.beginPath();
                    ctx.ellipse(-5, -10, 7, 4, 0, 0, Math.PI * 2);
                    ctx.fill();
            }
            ctx.restore();
        },

        drawThing(ctx, t) {
            const x = this.laneX(t.lane) + this.wave(t.lane, t.z) + (t.dx || 0);
            const g = this.project(x, 0, t.z);
            const k = g.s * this.unit;
            ctx.save();
            ctx.globalAlpha = clamp((FAR - t.z) / 350, 0, 1);
            ctx.translate(g.x, g.y);
            ctx.scale(k, k);
            ctx.fillStyle = 'rgba(0,0,0,0.25)';
            ctx.beginPath();
            ctx.ellipse(0, 0, t.type === 'obstacle' ? 36 : 13, t.type === 'obstacle' ? 10 : 5, 0, 0, Math.PI * 2);
            ctx.fill();
            if (t.type === 'obstacle') ART[t.kind](ctx, this.time + t.phase * 10);
            else {
                ctx.translate(0, -t.y - Math.sin(this.time * 0.1 + t.z * 0.01) * 3);
                if (t.type === 'power') {
                    const def = POWER[t.kind];
                    ctx.fillStyle = def.color;
                    ctx.globalAlpha *= 0.35;
                    ctx.beginPath();
                    ctx.arc(0, 0, 34 + Math.sin(this.time * 0.15) * 4, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.globalAlpha = 1;
                    Arcade.emoji(ctx, def.icon, 0, 0, 42);
                } else ART[t.kind](ctx, this.time);
            }
            ctx.restore();
        },

        drawAnt(ctx) {
            const a = this.ant;
            const x = a.x + this.wave(a.lane, 0);
            const g = this.project(x, 0, 0);
            const u = this.unit;
            ctx.fillStyle = 'rgba(0,0,0,0.3)';
            const sh = 1 - Math.min(0.5, a.y / 300);
            ctx.beginPath();
            ctx.ellipse(g.x, g.y + 3, 31 * u * sh, 10 * u * sh, 0, 0, Math.PI * 2);
            ctx.fill();

            const duck = clamp(Math.min(a.duck, DUCK_FRAMES - a.duck + 6) / 6, 0, 1);
            ctx.save();
            ctx.translate(g.x, g.y - a.y * u);
            ctx.scale(u, u);
            if (this.safe > 0 && this.time % 8 < 4) ctx.globalAlpha = 0.45;
            ctx.rotate(a.tilt);
            if (this.state === 'dying') { ctx.translate(0, -30); ctx.rotate(a.spin); ctx.translate(0, 30); }

            if (this.power.wings) {
                const flap = Math.sin(this.time * 0.5) * 0.35;
                ctx.fillStyle = 'rgba(235,220,255,0.75)';
                for (const k of [-1, 1]) {
                    ctx.save();
                    ctx.translate(k * 6, -44);
                    ctx.rotate(k * (0.35 + flap));
                    ctx.beginPath();
                    ctx.ellipse(k * 32, -8, 34, 13, k * -0.3, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.restore();
                }
            }

            // Leaf surfboard, seen from behind
            ctx.fillStyle = '#4d8f1f';
            ctx.beginPath();
            ctx.moveTo(0, -11);
            ctx.quadraticCurveTo(62, -8, 0, 11);
            ctx.quadraticCurveTo(-62, -8, 0, -11);
            ctx.fill();
            ctx.fillStyle = '#9fe04a';
            ctx.beginPath();
            ctx.moveTo(0, -13);
            ctx.quadraticCurveTo(59, -11, 0, 6);
            ctx.quadraticCurveTo(-59, -11, 0, -13);
            ctx.fill();
            ctx.strokeStyle = '#5fa52a';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(0, -12);
            ctx.lineTo(0, 3);
            ctx.stroke();

            ctx.translate(0, -5);
            ctx.scale(1 + duck * 0.28 + a.squash * 0.15, 1 - duck * 0.5 - a.squash * 0.18);
            const swing = Math.sin(a.legs) * 3;
            ctx.strokeStyle = '#2c1712';
            ctx.lineWidth = 4;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.beginPath();
            for (const k of [-1, 1]) {
                ctx.moveTo(k * 8, -26); ctx.lineTo(k * 21, -22 + swing * k); ctx.lineTo(k * 16, -2);
                ctx.moveTo(k * 8, -36); ctx.lineTo(k * 25, -40 - swing * k); ctx.lineTo(k * 29, -26 - swing * k);
                ctx.moveTo(k * 7, -44); ctx.lineTo(k * 23, -56 + swing); ctx.lineTo(k * 31, -65 + swing * k);
            }
            ctx.stroke();
            const ball = (x0, y0, rx, ry, color, shine) => {
                ctx.fillStyle = color;
                ctx.beginPath();
                ctx.ellipse(x0, y0, rx, ry, 0, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = shine;
                ctx.beginPath();
                ctx.ellipse(x0 - rx * 0.35, y0 - ry * 0.4, rx * 0.3, ry * 0.25, -0.4, 0, Math.PI * 2);
                ctx.fill();
            };
            // Head first, since we are looking at the ant's back
            const ant = Math.sin(this.time * 0.15) * 3;
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            for (const k of [-1, 1]) { ctx.moveTo(k * 5, -72); ctx.quadraticCurveTo(k * 9, -89, k * 17 + ant, -91); }
            ctx.stroke();
            ball(0, -63, 14, 12, '#5c3022', 'rgba(255,255,255,0.3)');
            ctx.fillStyle = '#ff4d6d'; // headband
            ctx.fillRect(-13.5, -67, 27, 5);
            ctx.beginPath();
            ctx.moveTo(6, -65);
            ctx.lineTo(24, -60 + ant);
            ctx.lineTo(21, -67 + ant);
            ctx.fill();
            ball(0, -44, 11, 10, '#4a2519', 'rgba(255,255,255,0.25)');
            ball(0, -23, 16, 17, '#6b3827', 'rgba(255,255,255,0.35)');
            ctx.strokeStyle = 'rgba(0,0,0,0.25)';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(0, -36, 17, 0.6, Math.PI - 0.6);
            ctx.moveTo(14, -18);
            ctx.arc(0, -30, 18, 0.65, Math.PI - 0.65);
            ctx.stroke();
            ctx.restore();

            if (this.power.shield) {
                const y = g.y - (a.y + 40) * u;
                ctx.fillStyle = 'rgba(79,227,255,0.16)';
                ctx.strokeStyle = `rgba(160,240,255,${0.6 + Math.sin(this.time * 0.15) * 0.3})`;
                ctx.lineWidth = 3;
                ctx.beginPath();
                ctx.arc(g.x, y, 56 * u, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
            }
        },

        drawNight(ctx, dark) {
            const { w, h } = this;
            const g = ctx.createRadialGradient(w / 2, this.groundY - 40, 60, w / 2, this.groundY - 60, h * 0.62);
            g.addColorStop(0, 'rgba(8,12,46,0)');
            g.addColorStop(1, `rgba(8,12,46,${0.5 * dark})`);
            ctx.fillStyle = g;
            ctx.fillRect(-20, -20, w + 40, h + 40);
            for (let i = 0; i < 16; i++) { // fireflies
                const x = (i * 97 + Math.sin(this.time * 0.013 + i) * 50 + w) % w;
                const y = this.horizon * 0.6 + (i * 61 + Math.cos(this.time * 0.017 + i * 2) * 36) % (h * 0.5);
                const a = dark * (0.5 + 0.5 * Math.sin(this.time * 0.07 + i * 1.7));
                ctx.fillStyle = `rgba(225,255,120,${a * 0.25})`;
                ctx.beginPath();
                ctx.arc(x, y, 8, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = `rgba(245,255,190,${a})`;
                ctx.beginPath();
                ctx.arc(x, y, 2, 0, Math.PI * 2);
                ctx.fill();
            }
        },

        drawPowerBars(ctx) {
            let y = 74;
            for (const k of Object.keys(this.power)) {
                const def = POWER[k];
                const left = this.power[k] / def.frames;
                if (left < 0.2 && this.time % 16 < 7) { y += 26; continue; }
                Arcade.emoji(ctx, def.icon, 24, y, 18);
                ctx.fillStyle = 'rgba(0,0,0,0.4)';
                ctx.beginPath();
                ctx.roundRect(40, y - 5, 80, 10, 5);
                ctx.fill();
                ctx.fillStyle = def.color;
                ctx.beginPath();
                ctx.roundRect(40, y - 5, Math.max(8, 80 * left), 10, 5);
                ctx.fill();
                y += 26;
            }
        }
    };

    // ---------- Art: drawn standing on (0, 0), up is negative y ----------
    const oval = (ctx, x, y, rx, ry, color, rot = 0) => {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
        ctx.fill();
    };
    const poly = (ctx, color, pts) => {
        ctx.fillStyle = color;
        ctx.beginPath();
        for (const [x, y] of pts) ctx.lineTo(x, y);
        ctx.fill();
    };

    const ART = {
        rock(ctx) {
            poly(ctx, '#6d7178', [[-38, 2], [-34, -20], [-14, -36], [14, -33], [35, -16], [39, 2]]);
            poly(ctx, '#a3a8b0', [[-34, -20], [-14, -36], [14, -33], [4, -20], [-18, -14]]);
            poly(ctx, '#868b93', [[14, -33], [35, -16], [22, -10], [4, -20]]);
        },
        twig(ctx) {
            ctx.lineCap = 'round';
            for (const [color, width, dy] of [['#5b3a22', 17, 0], ['#8a5a35', 9, -3]]) {
                ctx.strokeStyle = color;
                ctx.lineWidth = width;
                ctx.beginPath();
                ctx.moveTo(-44, -10 + dy);
                ctx.lineTo(44, -13 + dy);
                ctx.stroke();
            }
            ctx.strokeStyle = '#5b3a22';
            ctx.lineWidth = 6;
            ctx.beginPath();
            ctx.moveTo(-18, -14); ctx.lineTo(-28, -33);
            ctx.moveTo(16, -15); ctx.lineTo(27, -35);
            ctx.stroke();
            oval(ctx, 31, -39, 10, 6, '#7cc447', -0.6);
            oval(ctx, 45, -13, 5, 8, '#d9b48a');
        },
        beetle(ctx, time) {
            ctx.strokeStyle = '#1c1326';
            ctx.lineWidth = 4;
            ctx.lineCap = 'round';
            const s = Math.sin(time * 0.4) * 4;
            ctx.beginPath();
            for (const k of [-1, 1]) for (let i = 0; i < 3; i++) {
                ctx.moveTo(k * 20, -14 - i * 3);
                ctx.lineTo(k * (36 + i * 2), -14 + (i % 2 ? s : -s));
                ctx.lineTo(k * (40 + i), 1);
            }
            ctx.stroke();
            oval(ctx, 0, -20, 32, 21, '#7b2fbf');
            oval(ctx, -11, -28, 10, 6, 'rgba(255,255,255,0.35)', -0.4);
            ctx.strokeStyle = '#4c1a7c';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(0, -41);
            ctx.lineTo(0, -16);
            ctx.stroke();
            oval(ctx, 0, -10, 17, 12, '#2b1838');
            for (const k of [-1, 1]) {
                oval(ctx, k * 8, -13, 5, 5, '#ffe45c');
                oval(ctx, k * 7, -12, 2.2, 3, '#16101c');
                ctx.strokeStyle = '#2b1838';
                ctx.beginPath();
                ctx.arc(k * 9, -1, 7, k > 0 ? -1 : 2.4, k > 0 ? 1.4 : 4.2);
                ctx.stroke();
            }
        },
        mushroom(ctx) {
            poly(ctx, '#d8cbb0', [[-15, 2], [-11, -56], [11, -56], [15, 2]]);
            poly(ctx, '#f6eeda', [[-15, 2], [-11, -56], [0, -56], [-2, 2]]);
            oval(ctx, 0, -58, 40, 11, '#b8a98a');
            ctx.fillStyle = '#e2354a';
            ctx.beginPath();
            ctx.moveTo(-47, -58);
            ctx.bezierCurveTo(-46, -124, 46, -124, 47, -58);
            ctx.quadraticCurveTo(0, -44, -47, -58);
            ctx.fill();
            for (const [x, y, r] of [[-20, -84, 9], [12, -93, 8], [27, -70, 7], [-3, -68, 6], [-35, -64, 5]]) oval(ctx, x, y, r, r * 0.85, '#fff');
        },
        gnome(ctx) {
            oval(ctx, 0, -6, 29, 8, '#4b2f1c');
            poly(ctx, '#2f6fd0', [[-27, -4], [-20, -54], [20, -54], [27, -4]]);
            ctx.fillStyle = '#3a2413';
            ctx.fillRect(-25, -26, 50, 8);
            ctx.fillStyle = '#ffd23f';
            ctx.fillRect(-6, -28, 12, 12);
            oval(ctx, 0, -62, 18, 17, '#f3c19c');
            ctx.fillStyle = '#fff';
            ctx.beginPath();
            ctx.moveTo(-19, -62);
            ctx.quadraticCurveTo(-18, -34, 0, -24);
            ctx.quadraticCurveTo(18, -34, 19, -62);
            ctx.quadraticCurveTo(0, -48, -19, -62);
            ctx.fill();
            poly(ctx, '#e2354a', [[-23, -68], [4, -124], [23, -68]]);
            oval(ctx, 0, -68, 24, 6, '#b8203a');
            oval(ctx, -7, -62, 2.6, 3, '#222');
            oval(ctx, 7, -62, 2.6, 3, '#222');
            oval(ctx, 0, -56, 5, 4, '#e59a76');
        },
        // Strung high between two stalks, leaving a gap to slide under
        web(ctx, time) {
            ctx.lineCap = 'round';
            ctx.strokeStyle = '#6b4427';
            ctx.lineWidth = 8;
            ctx.beginPath();
            ctx.moveTo(-50, 2); ctx.lineTo(-46, -128);
            ctx.moveTo(50, 2); ctx.lineTo(46, -128);
            ctx.stroke();
            ctx.fillStyle = 'rgba(255,255,255,0.2)';
            ctx.fillRect(-46, -122, 92, 74);
            ctx.strokeStyle = 'rgba(255,255,255,0.95)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            for (let i = 0; i < 8; i++) {
                const a = i * Math.PI / 4;
                ctx.moveTo(0, -85);
                ctx.lineTo(Math.cos(a) * 47, -85 + Math.sin(a) * 37);
            }
            for (const r of [0.33, 0.66, 1]) for (let i = 0; i <= 8; i++) {
                const a = i * Math.PI / 4;
                ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * 47 * r, -85 + Math.sin(a) * 37 * r);
            }
            ctx.stroke();
            const y = -72 + Math.sin(time * 0.06) * 8;
            ctx.beginPath();
            ctx.moveTo(18, -110);
            ctx.lineTo(18, y);
            ctx.stroke();
            oval(ctx, 18, y, 9, 9, '#33203f');
            oval(ctx, 15, y + 2, 2, 2, '#ff6b6b');
            oval(ctx, 21, y + 2, 2, 2, '#ff6b6b');
        },
        bird(ctx, time) {
            const f = Math.sin(time * 0.35);
            const y = -92 + Math.sin(time * 0.12) * 4;
            for (const k of [-1, 1]) {
                poly(ctx, '#2f5fae', [[k * 12, y - 8], [k * 60, y - 14 - f * 30], [k * 48, y + 6 - f * 16], [k * 14, y + 13]]);
                poly(ctx, '#7fb0ee', [[k * 12, y - 4], [k * 44, y - 6 - f * 20], [k * 14, y + 8]]);
            }
            oval(ctx, 0, y, 23, 21, '#3f7fd6');
            oval(ctx, 0, y + 9, 15, 12, '#fff1d6');
            poly(ctx, '#ff9d2e', [[-8, y - 1], [8, y - 1], [0, y + 14]]);
            for (const k of [-1, 1]) {
                oval(ctx, k * 9, y - 8, 6, 6, '#fff');
                oval(ctx, k * 8, y - 7, 3, 3.5, '#141420');
                ctx.strokeStyle = '#1d3f7c';
                ctx.lineWidth = 3;
                ctx.beginPath();
                ctx.moveTo(k * 16, y - 18);
                ctx.lineTo(k * 4, y - 13);
                ctx.stroke();
            }
        },
        sugar(ctx, time) {
            ctx.rotate(Math.sin(time * 0.06) * 0.25);
            poly(ctx, '#ffffff', [[-13, -8], [0, -15], [13, -8], [0, -1]]);
            poly(ctx, '#dfe6f5', [[-13, -8], [0, -1], [0, 14], [-13, 7]]);
            poly(ctx, '#b9c5e0', [[13, -8], [0, -1], [0, 14], [13, 7]]);
        },
        crumb(ctx) {
            poly(ctx, '#c98a45', [[-12, 5], [-10, -8], [2, -12], [12, -4], [9, 9], [-3, 12]]);
            poly(ctx, '#f0bd78', [[-10, -8], [2, -12], [12, -4], [0, 0]]);
        },
        honeydew(ctx, time) {
            oval(ctx, 0, 0, 20 + Math.sin(time * 0.15) * 2, 20, 'rgba(170,255,80,0.3)');
            ctx.fillStyle = '#9dff3a';
            ctx.beginPath();
            ctx.moveTo(0, -16);
            ctx.bezierCurveTo(16, 2, 11, 14, 0, 14);
            ctx.bezierCurveTo(-11, 14, -16, 2, 0, -16);
            ctx.fill();
            oval(ctx, -4, 4, 3, 5, 'rgba(255,255,255,0.8)');
        }
    };

    Arcade.run(game);

    // ---------- Input: swipes chain without lifting the finger ----------
    let touch = null;
    view.canvas.addEventListener('pointerdown', e => {
        e.preventDefault();
        if (!touch) touch = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), swiped: false };
    });
    window.addEventListener('pointermove', e => {
        if (!touch || e.pointerId !== touch.id || Arcade.ui.paused) return;
        const dx = e.clientX - touch.x, dy = e.clientY - touch.y;
        const far = touch.swiped ? 55 : 24; // a second swipe in one drag needs more intent
        if (Math.max(Math.abs(dx), Math.abs(dy)) < far) return;
        if (Math.abs(dx) > Math.abs(dy)) game.move(Math.sign(dx));
        else if (dy < 0) game.jump();
        else game.duck();
        touch.x = e.clientX;
        touch.y = e.clientY;
        touch.swiped = true;
    });
    window.addEventListener('pointerup', e => {
        if (!touch || e.pointerId !== touch.id) return;
        if (!touch.swiped && performance.now() - touch.t < 250) game.jump();
        touch = null;
    });
    window.addEventListener('pointercancel', () => { touch = null; });

    document.addEventListener('keydown', e => {
        if (e.repeat || Arcade.ui.paused || game.state !== 'playing') return;
        switch (e.key.toLowerCase()) {
            case 'arrowleft': case 'a': game.move(-1); break;
            case 'arrowright': case 'd': game.move(1); break;
            case 'arrowup': case 'w': case ' ': game.jump(); break;
            case 'arrowdown': case 's': game.duck(); break;
            default: return;
        }
        e.preventDefault();
    });
})();
