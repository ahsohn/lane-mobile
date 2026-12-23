// ============================================
// MACHINE SHOP PINBALL
// The table is a fixed 420 x 820 units, scaled to fit any screen, so the
// physics are identical everywhere.
// ============================================
(function () {
    const { fx, sound, clamp, rand, view } = Arcade;

    const W = 420;
    const H = 820;
    const R = 9;                    // ball radius
    const GRAVITY = 0.2;
    const MAX_SPEED = 22;
    const SUBSTEPS = 8;
    const BALLS = 3;
    const MID = 195;                // centre line of the playfield
    const LANE_X = 392;             // plunger lane
    const PLUNGER_Y = 752;
    const FLIPPER = { y: 716, reach: 68, length: 58, rest: 0.42, up: -0.52, speed: 0.24 };
    const SAVE_FRAMES = 660;
    const EXTRA_BALL_AT = 150000;
    const MAX_MULT = 6;

    const SONG = {
        bpm: 116,
        tracks: [
            { type: 'sawtooth', vol: 0.05, len: 0.9, notes: 'a1 . a2 a1 . a1 g2 . a1 . a2 a1 . c2 d2 . f1 . f2 f1 . f1 e2 . g1 . g2 g1 . g1 g#1 .' },
            { type: 'square', vol: 0.028, len: 2, notes: 'a4 . . c5 . . e5 . d5 . c5 . a4 . . . f4 . . a4 . . c5 . b4 . g4 . b4 . . . a4 . . c5 . . e5 . g5 . e5 . c5 . . . f5 . e5 . d5 . c5 . b4 . c5 . a4 . . .' },
            { type: 'sine', vol: 0.36, notes: 'k . . . k . . k . . k . k . . .' },
            { type: 'sine', vol: 0.05, notes: 'h . h . h . h . h . h . h h h .' }
        ]
    };

    const sfx = {
        gear(big) { const f = big ? 300 : 420; sound.tone(f, 0.12, 'square', 0.09, { to: f * 2.2 }); sound.noise(0.06, 0.12, { freq: 3500, filter: 'highpass' }); },
        sling() { sound.tone(620, 0.08, 'sawtooth', 0.08, { to: 240 }); },
        target() { sound.arp([784, 1175], 0.04, 0.12, 'triangle', 0.14); },
        lane() { sound.tone(1319, 0.16, 'sine', 0.12); },
        spin() { sound.tone(900, 0.04, 'square', 0.045); },
        flip() { sound.noise(0.05, 0.2, { freq: 900 }); sound.tone(120, 0.05, 'square', 0.06); },
        wall(v) { if (v > 2.5 && sound.limit('wall', 60)) sound.noise(0.04, Math.min(0.14, v * 0.012), { freq: 1800 }); },
        launch(p) { sound.tone(90, 0.35, 'sawtooth', 0.12, { to: 250 + p * 400 }); sound.noise(0.2, 0.18, { freq: 700, to: 2500 }); },
        drain() { sound.tone(330, 0.7, 'triangle', 0.16, { to: 60 }); },
        save() { sound.arp([523, 659, 784], 0.07, 0.15, 'square', 0.06); },
        bonus() { sound.arp([523, 659, 784, 1047, 1319], 0.06, 0.18, 'triangle', 0.14); },
        jackpot() { sound.arp([784, 988, 1175, 1568, 1175, 1568], 0.06, 0.16, 'square', 0.07); },
        multiball() { for (let i = 0; i < 8; i++) sound.tone(330 * Math.pow(1.12, i), 0.12, 'sawtooth', 0.07, { delay: i * 0.06 }); },
        kick() { sound.tone(160, 0.25, 'square', 0.1, { to: 800 }); }
    };

    const mirror = x => MID * 2 - x;

    // ---------- Table geometry ----------
    const walls = []; // [x1, y1, x2, y2]
    const line = (...p) => { for (let i = 0; i < p.length - 2; i += 2) walls.push([p[i], p[i + 1], p[i + 2], p[i + 3]]); };

    // Dome
    const dome = [];
    for (let i = 0; i <= 30; i++) {
        const a = Math.PI + (i / 30) * Math.PI;
        dome.push(211 + Math.cos(a) * 197, 180 + Math.sin(a) * 166);
    }
    line(...dome);
    line(14, 180, 14, H + 40);
    line(408, 180, 408, H + 40);
    line(376, 204, 376, H + 40);
    // In-lane guides, left and right
    line(50, 604, 50, 672, 121, 710);
    line(mirror(50), 604, mirror(50), 672, mirror(121), 710);
    // Dividers of the three top lanes
    const DIVIDERS = [129, 173, 217, 261];
    for (const x of DIVIDERS) line(x, 96, x, 126);
    // Spinner lane on the right
    line(334, 268, 334, 366);

    // Balls leave the plunger lane through this gate but cannot fall back in
    const GATE = [407, 160, 376, 204];

    const SLINGS = [
        { a: [80, 592], b: [118, 674], c: [80, 652], hit: 0 },
        { a: [mirror(80), 592], b: [mirror(118), 674], c: [mirror(80), 652], hit: 0 }
    ];

    const makeGears = () => [
        { x: 195, y: 292, r: 28, points: 1000, teeth: 12, big: true },
        { x: 128, y: 214, r: 25, points: 500, teeth: 10 },
        { x: 262, y: 214, r: 25, points: 500, teeth: 10 },
        { x: 84, y: 330, r: 16, points: 250, teeth: 8 },
        { x: 288, y: 372, r: 16, points: 250, teeth: 8 }
    ].map((g, i) => ({ ...g, rot: i, spin: i % 2 ? 0.01 : -0.01, hit: 0 }));

    const makeBank = (word, at) => ({ word, targets: word.split('').map((ch, i) => ({ ch, down: false, hit: 0, ...at(i) })) });

    // ---------- Physics ----------
    // Pushes the ball out of a capsule and bounces it. Returns impact speed, or 0.
    // surf: velocity of the surface at the contact point (flippers)
    function bounce(b, x1, y1, x2, y2, radius, restitution, kick = 0, surf = null) {
        const dx = x2 - x1, dy = y2 - y1;
        const len2 = dx * dx + dy * dy;
        const t = len2 ? clamp(((b.x - x1) * dx + (b.y - y1) * dy) / len2, 0, 1) : 0;
        const px = x1 + dx * t, py = y1 + dy * t;
        let nx = b.x - px, ny = b.y - py;
        const d = Math.hypot(nx, ny);
        const min = R + radius;
        if (d >= min || d === 0) return 0;
        nx /= d;
        ny /= d;
        b.x = px + nx * min;
        b.y = py + ny * min;
        const [sx, sy] = surf ? surf(px, py) : [0, 0];
        const vn = (b.vx - sx) * nx + (b.vy - sy) * ny;
        if (vn >= 0) return 0;
        // Very soft contacts don't bounce, so balls can roll and be cradled
        const e = vn > -0.6 ? 0 : restitution;
        b.vx -= (1 + e) * vn * nx;
        b.vy -= (1 + e) * vn * ny;
        if (kick && vn < -0.4) {
            const out = b.vx * nx + b.vy * ny;
            if (out < kick) {
                b.vx += (kick - out) * nx;
                b.vy += (kick - out) * ny;
            }
        }
        return -vn;
    }

    const makeFlipper = side => ({
        side, x: MID + side * FLIPPER.reach, y: FLIPPER.y, angle: FLIPPER.rest, vel: 0, held: false,
        // `angle` is measured below horizontal, toward the centre
        tip() { return [this.x - side * Math.cos(this.angle) * FLIPPER.length, this.y + Math.sin(this.angle) * FLIPPER.length]; }
    });

    const game = {
        state: 'menu', // menu, playing, drained, over
        time: 0,
        balls: [],
        gears: makeGears(),
        flippers: [makeFlipper(-1), makeFlipper(1)],
        mult: 1,
        score: 0,
        spinner: { angle: 0, vel: 0 },
        ballsLeft: BALLS,
        kickback: [true, true],
        lanes: [false, false, false],

        isActive() { return this.state === 'playing' || this.state === 'drained'; },

        layout(w, h) {
            this.w = w;
            this.h = h;
            const top = w / h > 0.8 ? 4 : 60;
            this.scale = Math.min(w / W, (h - top - 4) / H);
            this.ox = (w - W * this.scale) / 2;
            this.oy = top + Math.max(0, (h - top - H * this.scale) / 2);
            this.paintTable();
        },

        start() {
            this.state = 'playing';
            this.score = 0;
            this.ballsLeft = BALLS;
            this.mult = 1;
            this.gears = makeGears();
            this.resetBanks();
            this.jackpots = 0;
            this.multiballs = 0;
            this.gearTotal = 0;
            this.extraGiven = false;
            this.balls = [];
            sound.playSong(SONG);
            this.newBall();
        },

        resetBanks() {
            this.drill = makeBank('DRILL', i => ({ x: MID + (i - 2) * 29, y: 446, w: 23, h: 7, points: 200 }));
            this.lathe = makeBank('LATHE', i => ({ x: 20, y: 416 + i * 32, w: 7, h: 26, points: 200 }));
        },

        newBall() {
            this.state = 'playing';
            this.flippers.forEach(f => { f.held = false; });
            this.gearHits = 0;
            this.kickback = [true, true];
            this.lanes = [false, false, false];
            this.saveTime = 0;
            this.saveArmed = true;
            this.multi = false;
            this.pull = 0;
            this.pulling = false;
            this.tilt = 0;
            this.tilted = false;
            this.addBall();
            this.updateHUD();
        },

        addBall(auto = 0) {
            const b = { x: LANE_X, y: PLUNGER_Y - R - 1, vx: 0, vy: 0, inLane: true, auto, trail: [], still: 0 };
            this.balls.push(b);
            return b;
        },

        waitingBall() {
            return this.balls.find(b => b.inLane && !b.auto && b.y > PLUNGER_Y - 40 && Math.abs(b.vy) < 1.5);
        },

        launch(power) {
            const b = this.balls.find(q => q.inLane && q.y > PLUNGER_Y - 60);
            if (!b) return;
            b.vy = -(13.5 + power * 8.5);
            b.auto = 0;
            sfx.launch(power);
            Arcade.buzz(20);
            fx.burst(LANE_X, PLUNGER_Y, 10, ['#ffa026', '#fff'], { speed: 4, angle: -Math.PI / 2, arc: 1 });
        },

        // ---------- Controls ----------
        flip(side, held) {
            if (this.state !== 'playing' || this.tilted) held = false;
            const f = this.flippers[side];
            if (held && !f.held) {
                sfx.flip();
                // Flipping also shifts the lit top lanes, so you can line them up
                if (side) this.lanes.unshift(this.lanes.pop());
                else this.lanes.push(this.lanes.shift());
            }
            f.held = held;
        },

        startPull() { if (this.waitingBall()) this.pulling = true; },

        endPull() {
            if (!this.pulling) return;
            this.pulling = false;
            this.launch(this.pull);
            this.pull = 0;
        },

        nudge() {
            if (this.state !== 'playing' || this.tilted) return;
            this.tilt += 100;
            fx.shake(6);
            Arcade.buzz(30);
            for (const b of this.balls) if (!b.inLane) { b.vy -= 2.6; b.vx += rand(-1.6, 1.6); }
            if (this.tilt > 300) {
                this.tilted = true;
                this.flippers.forEach(f => { f.held = false; });
                fx.say('TILT!', '#ff5252', 'Easy on the machine', 90);
                sfx.drain();
            } else if (this.tilt > 200) {
                fx.popup(MID, 560, 'CAREFUL…', '#ff5252', 22);
            }
        },

        // ---------- Update ----------
        update() {
            this.time++;
            for (const g of this.gears) {
                g.rot += g.spin * (this.state === 'menu' ? 1 : 1 + g.hit * 0.4) * (this.multi ? 4 : 1);
                if (g.hit > 0) g.hit--;
            }
            if (this.state === 'menu' || this.state === 'over') return;
            for (const s of SLINGS) if (s.hit > 0) s.hit--;
            for (const t of [...this.drill.targets, ...this.lathe.targets]) if (t.hit > 0) t.hit--;
            this.spinner.angle += this.spinner.vel;
            this.spinner.vel *= 0.97;
            if (this.tilt > 0) this.tilt--;

            if (this.pulling) {
                this.pullTime++;
                this.pull = 0.5 - 0.5 * Math.cos(this.pullTime * 0.05); // swings back if held too long
            } else {
                this.pullTime = 0;
            }

            for (let i = 0; i < SUBSTEPS; i++) {
                this.flippers.forEach(f => this.stepFlipper(f));
                for (const b of this.balls) this.stepBall(b);
                this.ballContacts();
            }
            for (const b of this.balls) this.afterStep(b);
            if (this.state !== 'playing') return;

            const playing = this.balls.some(b => !b.inLane);
            if (playing && this.saveArmed) { this.saveArmed = false; this.saveTime = SAVE_FRAMES; }
            if (this.saveTime > 0 && playing) this.saveTime--;
            this.checkDrain();
        },

        stepFlipper(f) {
            const goal = f.held ? FLIPPER.up : FLIPPER.rest;
            const step = clamp(goal - f.angle, -FLIPPER.speed / SUBSTEPS, FLIPPER.speed * 0.7 / SUBSTEPS);
            f.angle += step;
            f.vel = step * SUBSTEPS;
        },

        stepBall(b) {
            b.vy += GRAVITY / SUBSTEPS;
            const v = Math.hypot(b.vx, b.vy);
            if (v > MAX_SPEED) { b.vx *= MAX_SPEED / v; b.vy *= MAX_SPEED / v; }
            b.x += b.vx / SUBSTEPS;
            b.y += b.vy / SUBSTEPS;

            for (const w of walls) {
                const hit = bounce(b, w[0], w[1], w[2], w[3], 2, 0.5);
                if (hit) sfx.wall(hit);
            }
            if (b.inLane) {
                if (b.y > PLUNGER_Y - R) {
                    b.y = PLUNGER_Y - R;
                    b.vy = b.vy > 1.2 ? -b.vy * 0.3 : 0;
                }
                if (b.x < 362) b.inLane = false;
            } else {
                bounce(b, ...GATE, 2, 0.4);
            }

            for (const s of SLINGS) {
                if (bounce(b, ...s.a, ...s.b, 4, 0.5, 9)) this.hitSling(s, b);
                bounce(b, ...s.a, ...s.c, 3, 0.4);
                bounce(b, ...s.c, ...s.b, 3, 0.4);
            }
            for (const g of this.gears) {
                if (bounce(b, g.x, g.y, g.x, g.y, g.r + 4, 0.6, g.big ? 10 : 8.5)) this.hitGear(g, b);
            }
            for (const bank of [this.drill, this.lathe]) {
                for (const t of bank.targets) {
                    if (t.down) continue;
                    const flat = t.w > t.h;
                    const hx = flat ? (t.w - t.h) / 2 : 0, hy = flat ? 0 : (t.h - t.w) / 2;
                    if (bounce(b, t.x - hx, t.y - hy, t.x + hx, t.y + hy, 4, 0.55)) this.hitTarget(bank, t);
                }
            }
            for (const f of this.flippers) {
                const [tx, ty] = f.tip();
                const k = f.side * f.vel; // spin direction on screen is mirrored per side
                bounce(b, f.x, f.y, tx, ty, 6.5, 0.35, 0, (px, py) => [(py - f.y) * k, -(px - f.x) * k]);
            }
        },

        ballContacts() {
            for (let i = 0; i < this.balls.length; i++) for (let j = i + 1; j < this.balls.length; j++) {
                const a = this.balls[i], b = this.balls[j];
                const dx = b.x - a.x, dy = b.y - a.y;
                const d = Math.hypot(dx, dy);
                if (!d || d >= R * 2) continue;
                const nx = dx / d, ny = dy / d, push = (R * 2 - d) / 2;
                a.x -= nx * push; a.y -= ny * push;
                b.x += nx * push; b.y += ny * push;
                const v = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
                if (v >= 0) continue;
                const imp = v * 0.95;
                a.vx += imp * nx; a.vy += imp * ny;
                b.vx -= imp * nx; b.vy -= imp * ny;
            }
        },

        // Once per frame: sensors, trail and anti-stuck
        afterStep(b) {
            const py = b.trail.length ? b.trail[b.trail.length - 1].y : b.y;
            b.trail.push({ x: b.x, y: b.y });
            if (b.trail.length > 12) b.trail.shift();

            if (b.auto && b.inLane && --b.auto === 0) this.launch(rand(0.75, 1));
            if (b.inLane) return;

            const crossed = y => (py - y) * (b.y - y) <= 0 && py !== b.y;
            if (crossed(111)) {
                for (let i = 0; i < 3; i++) if (b.x > DIVIDERS[i] && b.x < DIVIDERS[i + 1]) this.hitLane(i);
            }
            if (crossed(317) && b.x > 334 && b.x < 376) {
                this.spinner.vel = clamp(Math.abs(b.vy) * 0.07, 0.25, 1.2);
                const spins = 3 + Math.round(Math.abs(b.vy) / 2);
                for (let i = 0; i < spins; i++) Arcade.after(1 + i * 5, () => { this.addScore(100); sfx.spin(); });
                fx.popup(345, 290, `SPINNER +${spins * 100 * this.mult}`, '#7df3ff', 15);
            }
            // Kickbacks guard the outlanes, one save per side
            if (b.y > 712 && b.vy > 0 && (b.x < 50 || (b.x > mirror(50) && b.x < 376))) {
                const side = b.x < MID ? 0 : 1;
                if (this.kickback[side]) {
                    this.kickback[side] = false;
                    b.vy = -19;
                    b.vx = side ? -0.6 : 0.6;
                    sfx.kick();
                    fx.popup(side ? 330 : 64, 690, 'KICKBACK!', '#8dff9a', 18);
                    fx.burst(b.x, b.y, 14, ['#8dff9a', '#fff'], { speed: 5, angle: -Math.PI / 2, arc: 1 });
                    fx.shake(4);
                }
            }
            const cradled = this.flippers.some(f => f.held) && b.y > 640;
            b.still = Math.hypot(b.vx, b.vy) < 0.35 && !cradled ? b.still + 1 : 0;
            if (b.still > 80) { b.vx = rand(-4, 4); b.vy = -5; b.still = 0; }
        },

        checkDrain() {
            const lost = this.balls.filter(b => b.y > H + 24);
            if (!lost.length) return;
            this.balls = this.balls.filter(b => b.y <= H + 24);
            if (this.saveTime > 0 && !this.tilted) {
                lost.forEach((_, i) => this.addBall(25 + i * 45));
                if (!this.multi) fx.say('BALL SAVED', '#8dff9a', '', 60);
                sfx.save();
                return;
            }
            if (this.multi && this.balls.length === 1) {
                this.multi = false;
                sound.tempo = 1;
            }
            if (this.balls.length) return;
            this.endBall();
        },

        endBall() {
            this.state = 'drained';
            this.ballsLeft--;
            this.flippers.forEach(f => { f.held = false; });
            sound.tempo = 1;
            sfx.drain();
            Arcade.buzz(80);
            const bonus = this.tilted ? 0 : this.gearHits * 100 * this.mult;
            this.mult = 1;
            this.score += bonus;
            this.updateHUD();
            fx.say(bonus ? `+${bonus.toLocaleString()}` : 'DRAINED', '#ffa026', bonus ? 'Gear bonus' : '', 85);
            Arcade.after(100, () => {
                if (this.ballsLeft > 0) this.newBall();
                else this.gameOver();
            });
        },

        gameOver() {
            this.state = 'over';
            sound.playSong(null);
            Arcade.showGameOver({
                score: this.score,
                key: 'machineShopPinballHighScore',
                stats: [['Gear hits', this.gearTotal], ['Multiballs', this.multiballs], ['Jackpots', this.jackpots]]
            });
        },

        // ---------- Scoring ----------
        addScore(points, x, y, color = '#ffd54f') {
            const n = points * this.mult;
            this.score += n;
            if (x !== undefined) fx.popup(x, y, `+${n.toLocaleString()}`, color, 15);
            if (!this.extraGiven && this.score >= EXTRA_BALL_AT) {
                this.extraGiven = true;
                this.ballsLeft++;
                fx.say('OVERTIME!', '#8dff9a', 'Extra ball', 100);
                sfx.bonus();
            }
            this.updateHUD();
        },

        hitGear(g, b) {
            g.hit = 16;
            this.gearHits++;
            this.gearTotal++;
            if (this.multi && g.big) {
                this.jackpots++;
                this.addScore(3000);
                fx.popup(g.x, g.y - 44, `JACKPOT +${(3000 * this.mult).toLocaleString()}`, '#ff7ad9', 22);
                fx.ring(g.x, g.y, '#ff7ad9', 120, 6);
                sfx.jackpot();
                fx.shake(5);
            } else {
                this.addScore(g.points, g.x, g.y - g.r - 12);
                sfx.gear(g.big);
                fx.shake(2);
            }
            fx.burst(b.x, b.y, 8, ['#ffa026', '#ffe45c', '#fff'], { speed: 5, life: 18 });
            Arcade.buzz(8);
        },

        hitSling(s, b) {
            if (s.hit) return;
            s.hit = 10;
            this.addScore(20);
            sfx.sling();
            fx.burst(b.x, b.y, 5, '#ffd54f', { speed: 3, life: 14 });
        },

        hitTarget(bank, t) {
            t.down = true;
            t.hit = 12;
            this.addScore(t.points, t.x + (bank === this.lathe ? 34 : 0), t.y - 16);
            sfx.target();
            fx.burst(t.x, t.y, 8, ['#fff', '#cfd6e2'], { speed: 4, life: 18 });
            if (!bank.targets.every(q => q.down)) return;
            this.addScore(5000);
            Arcade.after(50, () => bank.targets.forEach(q => { q.down = false; }));
            Arcade.buzz([30, 30, 60]);
            fx.shake(6);
            if (bank === this.drill) {
                this.mult = Math.min(MAX_MULT, this.mult + 1);
                fx.say('DRILL BONUS!', '#ffa026', `Multiplier ×${this.mult}`, 90);
                fx.ring(MID, 446, '#ffa026', 170, 7);
                sfx.bonus();
                this.updateHUD();
            } else {
                this.startMultiball();
            }
        },

        startMultiball() {
            this.multi = true;
            this.multiballs++;
            this.saveTime = Math.max(this.saveTime, 540);
            for (let i = this.balls.length; i < 3; i++) this.addBall(20 + (i - 1) * 55);
            fx.say('MULTIBALL!', '#ff7ad9', 'Hit the big gear for jackpots', 110);
            fx.flash('#ff7ad9', 0.4);
            sfx.multiball();
            sound.tempo = 1.2;
        },

        hitLane(i) {
            if (!this.lanes[i]) {
                this.lanes[i] = true;
                sfx.lane();
                this.addScore(300, DIVIDERS[i] + 22, 84);
            } else {
                this.addScore(50);
            }
            if (!this.lanes.every(Boolean)) return;
            this.kickback = [true, true];
            this.addScore(2500);
            fx.say('CNC COMPLETE', '#8dff9a', 'Kickbacks recharged', 80);
            sfx.bonus();
            Arcade.after(40, () => { this.lanes = [false, false, false]; });
        },

        updateHUD() {
            document.getElementById('score').textContent = this.score.toLocaleString();
            document.getElementById('mult').textContent = `×${this.mult}`;
            document.getElementById('balls').textContent = '⚪'.repeat(Math.max(0, this.ballsLeft));
        },

        // ---------- Drawing ----------
        // Everything that never changes is painted once
        paintTable() {
            const res = this.scale * view.dpr;
            const c = document.createElement('canvas');
            c.width = Math.ceil(W * res);
            c.height = Math.ceil(H * res);
            const g = c.getContext('2d');
            g.scale(res, res);

            const shape = () => {
                g.beginPath();
                g.moveTo(14, H + 10);
                for (let i = 0; i < dome.length; i += 2) g.lineTo(dome[i], dome[i + 1]);
                g.lineTo(408, H + 10);
                g.closePath();
            };
            g.save();
            shape();
            g.clip();
            const bg = g.createLinearGradient(0, 0, 0, H);
            bg.addColorStop(0, '#2c4a63');
            bg.addColorStop(0.5, '#22364c');
            bg.addColorStop(1, '#1a2433');
            g.fillStyle = bg;
            g.fillRect(0, 0, W, H);

            // Blueprint grid and drafting marks
            g.strokeStyle = 'rgba(150,205,255,0.07)';
            g.lineWidth = 1;
            g.beginPath();
            for (let x = 15; x < W; x += 20) { g.moveTo(x, 0); g.lineTo(x, H); }
            for (let y = 0; y < H; y += 20) { g.moveTo(0, y); g.lineTo(W, y); }
            g.stroke();
            g.strokeStyle = 'rgba(150,205,255,0.2)';
            g.lineWidth = 1.5;
            g.setLineDash([9, 5]);
            for (const [r, y] of [[104, 255], [60, 548], [88, 548]]) {
                g.beginPath();
                g.arc(MID, y, r, 0, Math.PI * 2);
                g.stroke();
            }
            g.setLineDash([]);
            g.fillStyle = 'rgba(255,160,38,0.09)';
            this.gearPath(g, MID, 548, 74, 14, 0.2);
            g.fill();
            g.textAlign = 'center';
            g.textBaseline = 'middle';
            g.fillStyle = 'rgba(255,190,90,0.85)';
            g.font = `900 25px ${Arcade.FONT}`;
            g.fillText('MACHINE', MID, 535);
            g.fillText('SHOP', MID, 562);

            // Hazard stripes around the drain
            g.save();
            g.beginPath();
            g.rect(52, 770, mirror(52) - 52, 60);
            g.clip();
            g.fillStyle = '#17181d';
            g.fillRect(0, 760, W, 80);
            g.strokeStyle = 'rgba(255,170,40,0.55)';
            g.lineWidth = 11;
            g.beginPath();
            for (let x = 0; x < W + 60; x += 30) { g.moveTo(x, 760); g.lineTo(x - 60, 830); }
            g.stroke();
            g.restore();

            g.fillStyle = '#14161c'; // plunger lane
            g.fillRect(377, 190, 32, H);
            g.restore();

            // Rails: dark base, steel, highlight
            g.lineCap = 'round';
            g.lineJoin = 'round';
            for (const [color, width, dy] of [['rgba(0,0,0,0.45)', 9, 2], ['#7f8b9b', 6, 0], ['#dfe7f2', 2, -1]]) {
                g.strokeStyle = color;
                g.lineWidth = width;
                g.beginPath();
                for (const w of walls) { g.moveTo(w[0], w[1] + dy); g.lineTo(w[2], w[3] + dy); }
                g.stroke();
            }
            this.table = c;
        },

        gearPath(ctx, x, y, r, teeth, rot) {
            ctx.beginPath();
            for (let i = 0; i < teeth; i++) {
                const a = rot + (i / teeth) * Math.PI * 2;
                const s = Math.PI / teeth;
                for (const [k, q] of [[0, r], [0.35, r * 1.2], [0.95, r * 1.2], [1.3, r]]) {
                    ctx.lineTo(x + Math.cos(a + s * k) * q, y + Math.sin(a + s * k) * q);
                }
            }
            ctx.closePath();
        },

        lamp(ctx, x, y, r, color, on) {
            if (on) {
                ctx.globalAlpha = 0.35;
                ctx.fillStyle = color;
                ctx.beginPath();
                ctx.arc(x, y, r * 1.9, 0, Math.PI * 2);
                ctx.fill();
                ctx.globalAlpha = 1;
            }
            ctx.fillStyle = on ? color : 'rgba(0,0,0,0.35)';
            ctx.beginPath();
            ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = 'rgba(255,255,255,0.3)';
            ctx.lineWidth = 1;
            ctx.stroke();
        },

        label(ctx, text, x, y, size, color) {
            ctx.font = `900 ${size}px ${Arcade.FONT}`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = color;
            ctx.fillText(text, x, y);
        },

        draw(ctx) {
            ctx.fillStyle = '#15161a';
            ctx.fillRect(-20, -20, this.w + 40, this.h + 40);
            ctx.translate(this.ox, this.oy);
            ctx.scale(this.scale, this.scale);
            ctx.drawImage(this.table, 0, 0, W, H);
            const blink = Math.floor(this.time / 14) % 2 === 0;

            // Lamps
            for (let i = 0; i < 3; i++) {
                const x = DIVIDERS[i] + 22;
                this.lamp(ctx, x, 142, 9, '#8dff9a', this.lanes[i]);
                this.label(ctx, 'CNC'[i], x, 142.5, 11, this.lanes[i] ? '#0d3a16' : '#a9bccf');
            }
            for (let m = 2; m <= MAX_MULT; m++) {
                const x = MID + (m - 4) * 32;
                this.lamp(ctx, x, 645, 11, '#ffa026', this.mult >= m);
                this.label(ctx, `×${m}`, x, 645.5, 11, this.mult >= m ? '#3a1b00' : '#a9bccf');
            }
            [32, mirror(32)].forEach((x, i) => {
                const on = this.kickback[i];
                ctx.fillStyle = on ? '#8dff9a' : 'rgba(0,0,0,0.35)';
                for (let k = 0; k < 3; k++) {
                    ctx.globalAlpha = on ? (Math.floor(this.time / 9) % 3 === 2 - k ? 1 : 0.5) : 1;
                    ctx.beginPath();
                    ctx.moveTo(x, 634 + k * 15);
                    ctx.lineTo(x + 9, 645 + k * 15);
                    ctx.lineTo(x - 9, 645 + k * 15);
                    ctx.fill();
                }
                ctx.globalAlpha = 1;
            });
            if (this.saveTime > 0 && this.state === 'playing' && (this.saveTime > 150 || blink)) {
                this.label(ctx, 'BALL SAVE', MID, 758, 13, '#8dff9a');
            }

            if (this.drill) {
                this.drawBank(ctx, this.drill);
                this.drawBank(ctx, this.lathe);
            }
            this.drawSpinner(ctx);
            for (const s of SLINGS) this.drawSling(ctx, s);
            for (const g of this.gears) this.drawGear(ctx, g);
            this.drawPlunger(ctx);
            for (const f of this.flippers) this.drawFlipper(ctx, f);
            for (const b of this.balls) this.drawBall(ctx, b);

            // Gate flap
            ctx.strokeStyle = '#ffa026';
            ctx.lineWidth = 3;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(GATE[2], GATE[3]);
            ctx.lineTo(GATE[0] - 3, GATE[1] + 3);
            ctx.stroke();

            fx.draw(ctx);
            if (this.state === 'playing' && !this.pulling && this.balls.length === 1 && this.waitingBall()) {
                ctx.globalAlpha = 0.65 + Math.sin(this.time * 0.09) * 0.35;
                ctx.lineWidth = 6;
                ctx.lineJoin = 'round';
                ctx.strokeStyle = '#11161f';
                ctx.font = `900 21px ${Arcade.FONT}`;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.strokeText('HOLD, THEN RELEASE', MID, 598);
                this.label(ctx, 'HOLD, THEN RELEASE', MID, 598, 21, '#fff');
                ctx.globalAlpha = 1;
            }
        },

        drawBank(ctx, bank) {
            const side = bank === this.lathe;
            for (const t of bank.targets) {
                const lx = side ? t.x + 23 : t.x, ly = side ? t.y : t.y + 21;
                this.lamp(ctx, lx, ly, 8.5, side ? '#ff7ad9' : '#ffa026', t.down);
                this.label(ctx, t.ch, lx, ly + 0.5, 11, t.down ? '#2a0f00' : '#d6e2ee');
                if (t.down) {
                    ctx.fillStyle = 'rgba(0,0,0,0.5)';
                    ctx.fillRect(t.x - t.w / 2, t.y - t.h / 2, t.w, t.h);
                    continue;
                }
                ctx.fillStyle = 'rgba(0,0,0,0.4)';
                ctx.fillRect(t.x - t.w / 2 + 2, t.y - t.h / 2 + 4, t.w, t.h);
                ctx.fillStyle = side ? '#ff7ad9' : '#ffa026';
                ctx.beginPath();
                ctx.roundRect(t.x - t.w / 2, t.y - t.h / 2, t.w, t.h, 2);
                ctx.fill();
                ctx.fillStyle = 'rgba(255,255,255,0.65)';
                ctx.fillRect(t.x - t.w / 2 + 1, t.y - t.h / 2 + 1, side ? 2 : t.w - 2, side ? t.h - 2 : 2);
            }
        },

        drawSpinner(ctx) {
            const tall = Math.abs(Math.cos(this.spinner.angle)) * 12 + 2;
            ctx.fillStyle = 'rgba(0,0,0,0.35)';
            ctx.fillRect(338, 319, 35, 4);
            ctx.fillStyle = Math.cos(this.spinner.angle) > 0 ? '#7df3ff' : '#ffd54f';
            ctx.beginPath();
            ctx.roundRect(339, 317 - tall / 2, 33, tall, 2);
            ctx.fill();
            ctx.fillStyle = '#7df3ff';
            for (let i = 0; i < 3; i++) {
                ctx.globalAlpha = Math.floor(this.time / 10) % 3 === 2 - i ? 0.95 : 0.3;
                ctx.beginPath();
                ctx.moveTo(355, 378 + i * 15);
                ctx.lineTo(364, 389 + i * 15);
                ctx.lineTo(346, 389 + i * 15);
                ctx.fill();
            }
            ctx.globalAlpha = 1;
        },

        drawSling(ctx, s) {
            const on = s.hit > 0;
            ctx.fillStyle = on ? '#ffd54f' : '#d8472f';
            ctx.beginPath();
            ctx.moveTo(...s.a);
            ctx.lineTo(...s.b);
            ctx.lineTo(...s.c);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = '#cfd6e2';
            ctx.lineWidth = 4;
            ctx.lineJoin = 'round';
            ctx.stroke();
            ctx.strokeStyle = on ? '#fff' : '#ffb37a';
            ctx.lineWidth = on ? 7 : 5;
            ctx.beginPath();
            ctx.moveTo(...s.a);
            ctx.lineTo(...s.b);
            ctx.stroke();
            for (const p of [s.a, s.b, s.c]) {
                ctx.fillStyle = '#eef2f8';
                ctx.beginPath();
                ctx.arc(p[0], p[1], 4, 0, Math.PI * 2);
                ctx.fill();
            }
        },

        drawGear(ctx, g) {
            const on = g.hit > 0;
            const jackpot = this.multi && g.big;
            const k = 1 + (on ? g.hit / 16 * 0.14 : 0);
            ctx.save();
            ctx.translate(g.x, g.y);
            ctx.scale(k, k);
            if (on || jackpot) {
                ctx.fillStyle = jackpot ? 'rgba(255,122,217,0.35)' : 'rgba(255,160,38,0.35)';
                ctx.beginPath();
                ctx.arc(0, 0, g.r * 1.65 + Math.sin(this.time * 0.2) * 3, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.fillStyle = 'rgba(0,0,0,0.4)';
            this.gearPath(ctx, 3, 5, g.r * 0.97, g.teeth, g.rot);
            ctx.fill();
            ctx.fillStyle = on ? '#fff0c0' : jackpot ? '#ff9ee4' : '#aab4c2';
            this.gearPath(ctx, 0, 0, g.r * 0.97, g.teeth, g.rot);
            ctx.fill();
            const cap = ctx.createRadialGradient(-g.r * 0.3, -g.r * 0.3, 1, 0, 0, g.r * 0.8);
            cap.addColorStop(0, on ? '#fff' : jackpot ? '#ffd0f2' : '#ffd08a');
            cap.addColorStop(1, on ? '#ffc247' : jackpot ? '#d23fa6' : '#e06a00');
            ctx.fillStyle = cap;
            ctx.beginPath();
            ctx.arc(0, 0, g.r * 0.74, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = 'rgba(60,25,0,0.5)';
            ctx.lineWidth = 2;
            ctx.stroke();
            this.label(ctx, jackpot ? 'JACKPOT' : String(g.points), 0, 0.5, jackpot ? g.r * 0.3 : g.r * 0.5, '#3a1b00');
            ctx.restore();
        },

        drawFlipper(ctx, f) {
            const [tx, ty] = f.tip();
            const blade = (r1, r2, color, dy) => { // tapered capsule
                const a = Math.atan2(ty - f.y, tx - f.x);
                ctx.fillStyle = color;
                ctx.beginPath();
                ctx.arc(f.x, f.y + dy, r1, a + Math.PI / 2, a - Math.PI / 2);
                ctx.arc(tx, ty + dy, r2, a - Math.PI / 2, a + Math.PI / 2);
                ctx.closePath();
                ctx.fill();
            };
            blade(10, 6.5, 'rgba(0,0,0,0.4)', 5);
            blade(10, 6.5, '#ff7a1a', 0);
            blade(6.5, 3.5, this.tilted ? '#777' : '#ffe0a8', -1);
            ctx.fillStyle = '#4a5462';
            ctx.beginPath();
            ctx.arc(f.x, f.y, 4.5, 0, Math.PI * 2);
            ctx.fill();
        },

        drawPlunger(ctx) {
            const y = PLUNGER_Y + this.pullOffset();
            ctx.strokeStyle = '#8b96a6';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            for (let i = 0; i <= 8; i++) ctx.lineTo(LANE_X + (i % 2 ? 9 : -9), y + 10 + i * (H - 6 - y - 10) / 8);
            ctx.stroke();
            ctx.fillStyle = '#ff7a1a';
            ctx.beginPath();
            ctx.roundRect(LANE_X - 12, y, 24, 11, 3);
            ctx.fill();
            if (!this.pulling) return;
            // Power gauge up the lane
            const top = PLUNGER_Y - 230;
            ctx.fillStyle = 'rgba(0,0,0,0.5)';
            ctx.fillRect(LANE_X - 6, top, 12, 190);
            ctx.fillStyle = `hsl(${120 - this.pull * 115}, 95%, 58%)`;
            ctx.fillRect(LANE_X - 6, top + 190 * (1 - this.pull), 12, 190 * this.pull);
        },

        pullOffset() { return this.pulling ? this.pull * 34 : 0; },

        drawBall(ctx, b) {
            const y = b.y + (b.inLane && b.y > PLUNGER_Y - R - 3 ? this.pullOffset() : 0);
            b.trail.forEach((t, i) => {
                ctx.globalAlpha = (i / b.trail.length) * 0.22;
                ctx.fillStyle = this.multi ? '#ff9ee4' : '#cfe6ff';
                ctx.beginPath();
                ctx.arc(t.x, t.y, R * (0.35 + 0.5 * i / b.trail.length), 0, Math.PI * 2);
                ctx.fill();
            });
            ctx.globalAlpha = 1;
            ctx.fillStyle = 'rgba(0,0,0,0.4)';
            ctx.beginPath();
            ctx.arc(b.x + 3, y + 4, R, 0, Math.PI * 2);
            ctx.fill();
            const g = ctx.createRadialGradient(b.x - 3, y - 4, 1, b.x, y, R);
            g.addColorStop(0, '#fff');
            g.addColorStop(0.45, '#cdd5e0');
            g.addColorStop(0.8, '#7d8897');
            g.addColorStop(1, '#b9c4d2');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(b.x, y, R, 0, Math.PI * 2);
            ctx.fill();
        }
    };

    Arcade.run(game);

    // ---------- Input: every finger is tracked separately ----------
    const held = new Map(); // pointerId -> { side, y, plunging }
    const refresh = () => {
        const sides = [...held.values()].filter(p => !p.plunging).map(p => p.side);
        game.flip(0, sides.includes(0) || !!keys.left);
        game.flip(1, sides.includes(1) || !!keys.right);
    };
    const keys = {};

    view.canvas.addEventListener('pointerdown', e => {
        e.preventDefault();
        if (game.state !== 'playing') return;
        const plunging = game.balls.length === 1 && !!game.waitingBall();
        held.set(e.pointerId, { side: e.clientX < game.w / 2 ? 0 : 1, y: e.clientY, plunging });
        if (plunging) game.startPull();
        else refresh();
    });
    window.addEventListener('pointermove', e => {
        const p = held.get(e.pointerId);
        if (p && !p.plunging && p.y - e.clientY > 70) { p.y = e.clientY - 1e6; game.nudge(); } // one nudge per swipe
    });
    const lift = e => {
        const p = held.get(e.pointerId);
        if (!p) return;
        held.delete(e.pointerId);
        if (p.plunging) game.endPull();
        else refresh();
    };
    window.addEventListener('pointerup', lift);
    window.addEventListener('pointercancel', lift);

    const KEYS = { ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right' };
    document.addEventListener('keydown', e => {
        if (Arcade.ui.paused || game.state !== 'playing') return;
        if (KEYS[e.key]) {
            keys[KEYS[e.key]] = true;
            refresh();
        } else if (e.key === ' ' || e.key === 'ArrowDown') {
            if (!e.repeat) game.startPull();
        } else if (e.key === 'ArrowUp') {
            if (!e.repeat) game.nudge();
        } else return;
        e.preventDefault();
    });
    document.addEventListener('keyup', e => {
        if (KEYS[e.key]) {
            keys[KEYS[e.key]] = false;
            refresh();
        } else if (e.key === ' ' || e.key === 'ArrowDown') {
            game.endPull();
        }
    });
    game.onPause = () => {
        held.clear();
        keys.left = keys.right = false;
        game.pulling = false;
        game.pull = 0;
        refresh();
    };
})();
