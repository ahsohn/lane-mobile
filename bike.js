// ============================================
// ROAD RIDER CB650 - Vertical Racing Game
// ============================================
(function () {
    const { fx, sound, clamp, lerp, rand, pick, mix, view } = Arcade;

    const START_SPEED = 5.5;
    const MAX_SPEED = 13;
    const BOOST_SPEED = 19;
    const BOOST_FRAMES = 170;
    const NITRO_MAX = 100;
    const SEG = 12;                 // road sample spacing in pixels
    const POINTS_PER_PX = 0.12;
    const BIOME_LENGTH = 16000;     // pixels of road per biome

    const BIOMES = [
        { name: 'Desert Highway', ground: '#c79a5e', patch: '#b5874c', road: '#4a4650', shoulder: '#a77d4a', dark: 0, props: ['cactus', 'rock', 'bush'] },
        { name: 'Red Canyon', ground: '#a9512f', patch: '#93411f', road: '#48404a', shoulder: '#7f3a20', dark: 0, props: ['rock', 'mesa', 'bush'] },
        { name: 'Midnight Run', ground: '#27304e', patch: '#1f2741', road: '#262a3a', shoulder: '#1a2036', dark: 0.5, props: ['pine', 'rock', 'lamp'] },
        { name: 'Snow Pass', ground: '#dfe9f2', patch: '#c9d8e6', road: '#565d6b', shoulder: '#b4c4d4', dark: 0, props: ['pine', 'snowman', 'rock'] },
        { name: 'Green Valley', ground: '#6da04e', patch: '#5c8d40', road: '#474a50', shoulder: '#55803a', dark: 0, props: ['tree', 'bush', 'tree'] }
    ];

    const CAR_COLORS = ['#3d7dd8', '#e0b52e', '#eeeeee', '#4caf7a', '#8d5bc4', '#e07b39'];

    const SONG = {
        bpm: 138,
        tracks: [
            { type: 'sawtooth', vol: 0.05, len: 0.9, notes: 'e2 e2 e2 e2 g2 e2 a2 e2 e2 e2 e2 e2 d2 d2 b1 d2 e2 e2 e2 e2 g2 e2 a2 e2 c2 c2 c2 c2 d2 d2 d2 d2' },
            { type: 'square', vol: 0.035, len: 1.8, notes: 'e4 . . g4 . . a4 . b4 . a4 g4 . . . . e4 . . g4 . . a4 . g4 . e4 d4 . . . . b4 . . d5 . . b4 . a4 . g4 a4 . . . . g4 . . e4 . . d4 . e4 . . . . . . .' },
            { type: 'sine', vol: 0.4, notes: 'k . . . k . . . k . . . k . k .' },
            { type: 'sine', vol: 0.05, notes: '. . h . . . h . . . h . . . h h' }
        ]
    };

    const sfx = {
        crash() { sound.noise(0.6, 0.4, { freq: 2400, to: 90 }); sound.tone(140, 0.5, 'sawtooth', 0.16, { to: 40 }); },
        jump() { sound.tone(260, 0.35, 'triangle', 0.14, { to: 720 }); },
        land() { sound.noise(0.18, 0.22, { freq: 700, to: 120 }); },
        near(n) { sound.noise(0.18, 0.14, { freq: 700, to: 2600, filter: 'bandpass' }); sound.tone(520 * Math.pow(1.08, Math.min(n, 10)), 0.12, 'triangle', 0.1); },
        coin() { sound.arp([784, 1175], 0.05, 0.13, 'square', 0.05); },
        ready() { sound.arp([440, 660, 880], 0.07, 0.14, 'sawtooth', 0.07); },
        boost() { sound.noise(1.2, 0.25, { freq: 400, to: 4000, filter: 'bandpass' }); sound.tone(110, 0.9, 'sawtooth', 0.12, { to: 440 }); },
        skid() { if (sound.limit('skid', 220)) sound.noise(0.2, 0.12, { freq: 1500, to: 900, filter: 'bandpass' }); },
        gravel() { if (sound.limit('gravel', 90)) sound.noise(0.1, 0.12, { freq: 500 }); },
        helmet() { sound.arp([392, 523, 659], 0.07, 0.18, 'sine', 0.13); },
        engine(speed) { if (sound.limit('engine', 70)) sound.tone(46 + speed * 6 + Math.random() * 5, 0.1, 'sawtooth', 0.028); }
    };

    const game = {
        state: 'menu', // menu, playing, crashing, over
        w: 400,
        h: 800,
        time: 0,
        travelled: 0,
        speed: START_SPEED,
        road: [],
        things: [],
        props: [],
        skids: [],
        bike: null,

        isActive() { return this.state === 'playing'; },

        layout(w, h) {
            this.w = w;
            this.h = h;
            this.roadWidth = clamp(w * 0.68, 230, 340);
            this.bikeY = h - Math.min(190, h * 0.27);
            this.road = [];
            this.props = [];
            this.fillRoad();
            if (this.bike) this.bike.x = this.bike.targetX = this.centerAt(this.bikeY);
        },

        // ---------- Road ----------
        // `road` samples run from below the screen (index 0) to above it
        curve(dist) {
            const strength = clamp((dist - 1800) / 4000, 0, 1);
            const room = Math.min(230, (this.w - this.roadWidth) / 2 - 6);
            const u = dist * 0.0021;
            return (Math.sin(u) * 0.55 + Math.sin(u * 0.47 + 1) * 0.3 + Math.sin(u * 1.9) * 0.15) * room * strength;
        },

        fillRoad() {
            let next = this.road.length ? this.road[this.road.length - 1].d + SEG
                : Math.floor((this.travelled - 80) / SEG) * SEG;
            while (next < this.travelled + this.h + 160) {
                this.road.push({ d: next, x: this.w / 2 + this.curve(Math.max(0, next)) });
                if (this.props.length < 60 && Math.random() < 0.2) this.addProp(next);
                next += SEG;
            }
            while (this.road.length && this.road[0].d < this.travelled - 120) this.road.shift();
        },

        // Screen y for a distance along the road, and back
        yOf(d) { return this.h - (d - this.travelled); },
        dOf(y) { return this.travelled + this.h - y; },
        centerAt(y) { return this.w / 2 + this.curve(Math.max(0, this.dOf(y))); },

        biomeAt(d) {
            const p = Math.max(0, d) / BIOME_LENGTH;
            const i = Math.floor(p);
            const t = clamp((p - i - 0.9) / 0.1, 0, 1); // blend over the last tenth
            return { a: BIOMES[i % BIOMES.length], b: BIOMES[(i + 1) % BIOMES.length], t, i };
        },

        addProp(d) {
            const side = Math.random() < 0.5 ? -1 : 1;
            const { a, b, t } = this.biomeAt(d);
            const cx = this.w / 2 + this.curve(Math.max(0, d));
            const x = cx + side * (this.roadWidth / 2 + rand(34, 34 + Math.max(60, this.w / 2)));
            if (x < -40 || x > this.w + 40) return;
            this.props.push({ d, x, kind: pick((Math.random() < t ? b : a).props), size: rand(0.7, 1.25), flip: side });
        },

        // ---------- Run ----------
        start() {
            this.state = 'playing';
            this.time = 0;
            this.travelled = 0;
            this.speed = START_SPEED;
            this.score = 0;
            this.nitro = 0;
            this.boost = 0;
            this.chain = 0;
            this.chainTimer = 0;
            this.nearMisses = 0;
            this.bestChain = 0;
            this.airTime = 0;
            this.offroad = 0;
            this.biomeIndex = 0;
            this.things = [];
            this.skids = [];
            this.road = [];
            this.props = [];
            this.nextSpawn = 700;
            this.phase = 'hazards';
            this.phaseLeft = 0;
            this.cruise = START_SPEED;
            this.keys = {};
            this.fillRoad();
            this.bike = { x: this.w / 2, targetX: this.w / 2, lean: 0, z: 0, vz: 0, spin: 0, slip: 0, helmet: false, safe: 0, angle: 0 };
            this.updateHUD();
            sound.playSong(SONG);
            fx.say('RIDE!', '#fff', 'Pass close to fill your nitro', 110);
        },

        steer(dx) {
            if (this.state !== 'playing') return;
            this.bike.targetX = clamp(this.bike.targetX + dx, 12, this.w - 12);
        },

        tryBoost() {
            if (this.state !== 'playing' || this.nitro < NITRO_MAX || this.boost > 0) return;
            this.boost = BOOST_FRAMES;
            this.nitro = 0;
            sfx.boost();
            fx.say('NITRO!', '#7df3ff', '', 50);
            fx.flash('#7df3ff', 0.35);
            fx.shake(8);
            Arcade.buzz([20, 30, 60]);
        },

        addNitro(n) {
            if (this.boost > 0) return;
            const before = this.nitro;
            this.nitro = Math.min(NITRO_MAX, this.nitro + n);
            if (before < NITRO_MAX && this.nitro >= NITRO_MAX) {
                sfx.ready();
                fx.popup(this.bike.x, this.bikeY - 80, 'NITRO READY', '#7df3ff', 20);
            }
        },

        update() {
            this.time++;
            if (this.state === 'menu') {
                this.travelled += 3;
                this.fillRoad();
                this.cullProps();
                return;
            }
            if (this.state === 'over') return;
            if (this.state === 'crashing') {
                this.speed *= 0.94;
                this.bike.angle += this.speed * 0.05;
                this.bike.x += this.bike.spin * this.speed;
            } else {
                this.updateRide();
            }
            this.travelled += this.speed;
            this.fillRoad();
            this.cullProps();
            for (const t of this.things) t.d += t.v || 0;
            this.things = this.things.filter(t => !t.gone && this.yOf(t.d) < this.h + 120 && this.yOf(t.d) > -900);
            this.skids = this.skids.filter(s => this.yOf(s.d) < this.h + 20);
            if (this.state === 'playing') this.checkThings();
        },

        cullProps() {
            this.props = this.props.filter(p => this.yOf(p.d) < this.h + 120);
        },

        updateRide() {
            const b = this.bike;
            this.cruise = Math.min(MAX_SPEED, START_SPEED + this.travelled * 0.000075);
            let target = this.boost > 0 ? BOOST_SPEED : this.cruise;

            if (this.keys.left) this.steer(-7.5);
            if (this.keys.right) this.steer(7.5);

            // Steering. Oil makes the bars go light.
            const grip = b.slip > 0 ? 0.045 : b.z > 0 ? 0.1 : 0.2;
            const dx = (b.targetX - b.x) * grip;
            b.x += dx;
            b.lean = lerp(b.lean, clamp(dx * 0.055, -0.5, 0.5), 0.25);
            if (b.slip > 0) {
                b.slip--;
                b.angle = Math.sin(b.slip * 0.35) * 0.3;
                if (b.z === 0) this.addSkid();
                sfx.skid();
            } else {
                b.angle *= 0.8;
            }

            if (b.z > 0 || b.vz > 0) {
                b.vz -= 0.32;
                b.z += b.vz;
                this.airTime++;
                if (b.z <= 0) this.land();
            }
            if (b.safe > 0) b.safe--;

            // Shoulders are slow and shaky; stay out there too long and you go down
            const out = Math.abs(b.x - this.centerAt(this.bikeY)) - (this.roadWidth / 2 - 8);
            if (out > 0 && b.z <= 0) {
                target *= 0.72;
                this.offroad += 1 + out / 16;
                sfx.gravel();
                fx.shake(2);
                if (this.time % 2 === 0) {
                    fx.burst(b.x + rand(-8, 8), this.bikeY + 36, 2, this.dust(), { speed: 2, vy: this.speed * 0.5, size: 5, life: 22 });
                }
                if (this.offroad > 75) { this.crash('Lost it in the dirt'); return; }
            } else {
                this.offroad = Math.max(0, this.offroad - 3);
            }

            if (this.boost > 0) {
                this.boost--;
                if (this.boost === 0) b.safe = 50;
                fx.burst(b.x, this.bikeY + 44, 3, ['#7df3ff', '#fff', '#3aa0ff'], { speed: 2, vy: 9, size: 5, life: 16, gravity: 0 });
            }
            this.speed = lerp(this.speed, target, 0.06);
            this.score += this.speed * POINTS_PER_PX * (this.boost > 0 ? 2 : 1);

            if (this.chainTimer > 0 && --this.chainTimer === 0) this.chain = 0;
            this.spawn();

            const { i, a } = this.biomeAt(this.travelled);
            if (i !== this.biomeIndex) {
                this.biomeIndex = i;
                this.score += 250;
                fx.say(a.name.toUpperCase(), '#ffe45c', 'New stretch +250');
                sound.arp([523, 659, 784], 0.1, 0.22, 'triangle', 0.13);
            }
            sound.tempo = 1 + (this.speed - START_SPEED) * 0.016;
            sfx.engine(this.speed);
            this.updateHUD();
        },

        dust() {
            const { a } = this.biomeAt(this.travelled);
            return [a.patch, a.ground, '#ffffff'];
        },

        addSkid() { this.skids.push({ d: this.dOf(this.bikeY + 34), x: this.bike.x }); },

        land() {
            const b = this.bike;
            b.z = 0;
            b.vz = 0;
            b.safe = Math.max(b.safe, 14);
            sfx.land();
            fx.shake(6);
            fx.burst(b.x, this.bikeY + 30, 12, this.dust(), { speed: 4, size: 5, life: 26 });
            const bonus = 50 + Math.round(this.airTime / 2) * 5;
            this.score += bonus;
            fx.popup(b.x, this.bikeY - 70, `AIR +${bonus}`, '#ffe45c', 22);
            this.addNitro(20);
            this.airTime = 0;
            Arcade.buzz(25);
        },

        // ---------- Spawning ----------
        lanes() {
            const q = this.roadWidth / 4;
            return [-1.4 * q, 0, 1.4 * q].map(v => v * 0.92);
        },

        // `off` is the sideways offset from the road centre
        add(kind, off, d, extra = {}) { this.things.push({ kind, off, d, ...extra }); },

        car(off, d, v) {
            const truck = Math.random() < 0.25;
            this.add('car', off, d, { v, truck, w: truck ? 46 : 40, h: truck ? 112 : 74, color: pick(CAR_COLORS), passed: false });
        },

        // Alternates stretches of moving traffic with stretches of fixed hazards.
        // Traffic keeps rolling after it appears, so mixing the two could close
        // every lane at once; a clear run between phases prevents that.
        spawn() {
            if (this.travelled < this.nextSpawn) return;
            const top = this.travelled + this.h + 130;
            const lanes = this.lanes();
            const order = [0, 1, 2].sort(() => Math.random() - 0.5);
            const hard = clamp(this.travelled / 45000, 0, 1);

            if (this.phaseLeft <= 0) {
                this.phase = this.phase === 'traffic' ? 'hazards' : 'traffic';
                this.phaseLeft = this.phase === 'traffic' ? 5 : 3;
                if (this.phase === 'hazards') {
                    this.nextSpawn = this.travelled + 760;
                    return;
                }
            }
            this.phaseLeft--;
            const gap = this.phase === 'traffic'
                ? this.spawnTraffic(top, lanes, order, hard)
                : this.spawnHazards(top, lanes, order);
            this.nextSpawn = this.travelled + gap;
        },

        spawnTraffic(top, lanes, order, hard) {
            const v = this.cruise * 0.42; // same direction as you, slower
            if (this.phaseLeft === 4) {
                for (let i = 0; i < 5; i++) this.add('coin', lerp(lanes[order[0]], lanes[order[2]], i / 4), top - 330 + i * 60);
            }
            this.car(lanes[order[0]], top, v);
            if (Math.random() < 0.3 + hard * 0.5) this.car(lanes[order[1]], top + rand(-30, 50), v);
            if (!this.bike.helmet && Math.random() < 0.08) this.add('helmet', lanes[order[2]], top);
            return lerp(640, 520, hard);
        },

        spawnHazards(top, lanes, order) {
            const roll = Math.random();
            if (roll < 0.3) {
                // A slalom of rocks with nitro cans marking the line
                for (let i = 0; i < 3; i++) {
                    const lane = (order[0] + i) % 3;
                    this.add('rock', lanes[lane], top + i * 240, { w: 42, h: 32 });
                    this.add('coin', lanes[(lane + 1) % 3], top + i * 240);
                }
                return 850;
            }
            if (roll < 0.62) {
                // Ramp over a barrier; or squeeze past in the open lane
                this.add('ramp', lanes[order[0]], top, { w: 66, h: 74 });
                this.add('barrier', lanes[order[0]], top + 170, { w: 74, h: 20 });
                this.add('barrier', lanes[order[1]], top + 170, { w: 74, h: 20 });
                for (let i = 0; i < 3; i++) this.add('coin', lanes[order[0]], top + 260 + i * 48);
                return 720;
            }
            if (roll < 0.8) {
                this.add('oil', lanes[order[0]], top, { w: 66, h: 44 });
                this.add('rock', lanes[order[1]], top + 60, { w: 42, h: 32 });
                this.add('coin', lanes[order[2]], top + 30);
                return 460;
            }
            this.add('barrier', lanes[order[0]], top, { w: 74, h: 20 });
            this.add('barrier', lanes[order[1]], top, { w: 74, h: 20 });
            if (!this.bike.helmet && Math.random() < 0.5) this.add('helmet', lanes[order[2]], top + 30);
            else this.add('coin', lanes[order[2]], top);
            return 460;
        },

        // ---------- Collisions ----------
        checkThings() {
            const b = this.bike;
            const by = this.bikeY;
            for (const t of this.things) {
                if (t.gone) continue;
                const y = this.yOf(t.d);
                const x = this.centerAt(y) + t.off;
                const dx = Math.abs(b.x - x);
                const dy = Math.abs(by - y);

                if (t.kind === 'coin' || t.kind === 'helmet') {
                    if (dx < 40 && dy < 52 && b.z < 60) this.pickUp(t, x, y);
                    continue;
                }
                const touching = dx < t.w / 2 + 9 && dy < t.h / 2 + 32;
                if (t.kind === 'ramp') {
                    if (touching && b.z <= 0 && dy < 24) {
                        b.vz = 5.4;
                        b.z = 0.1;
                        b.slip = 0;
                        this.airTime = 0;
                        sfx.jump();
                        fx.popup(b.x, by - 60, 'AIRBORNE!', '#fff', 20);
                        t.used = true;
                    }
                    continue;
                }
                if (t.kind === 'oil') {
                    if (dx < t.w / 2 && dy < 26 && b.z <= 0 && !t.used && this.boost <= 0) {
                        t.used = true;
                        b.slip = 55;
                        fx.popup(b.x, by - 60, 'SLIPPERY!', '#c7b6ff', 20);
                    }
                    continue;
                }
                if (touching && b.z < 14) {
                    if (this.boost > 0) { this.smash(t, x, y); continue; }
                    if (b.safe > 0) continue;
                    if (b.helmet) {
                        b.helmet = false;
                        b.safe = 80;
                        this.smash(t, x, y);
                        fx.popup(b.x, by - 70, 'HELMET SAVED YOU', '#9ff3ff', 19);
                        Arcade.buzz(60);
                        continue;
                    }
                    this.crash(t.kind === 'car' ? 'Rear-ended the traffic' : t.kind === 'rock' ? 'Found a boulder' : 'Straight into the barrier');
                    return;
                }
                if (t.kind === 'car' && !t.passed && y > by + 20) {
                    t.passed = true;
                    if (dx < t.w / 2 + 34 && b.z < 14) this.nearMiss(x);
                }
            }
        },

        nearMiss(x) {
            this.chain++;
            this.chainTimer = 260;
            this.nearMisses++;
            this.bestChain = Math.max(this.bestChain, this.chain);
            const points = 25 * Math.min(this.chain, 8);
            this.score += points;
            this.addNitro(24);
            sfx.near(this.chain);
            fx.popup((this.bike.x + x) / 2, this.bikeY - 56, this.chain > 1 ? `CLOSE ×${this.chain}  +${points}` : `CLOSE +${points}`, '#ffb347', 20);
            Arcade.buzz(15);
        },

        smash(t, x, y) {
            t.gone = true;
            this.score += 40;
            fx.popup(x, y - 20, '+40', '#7df3ff', 18);
            fx.burst(x, y, 24, [t.color || '#999', '#ffb347', '#fff'], { speed: 8, size: 5 });
            fx.shake(9);
            sound.noise(0.25, 0.28, { freq: 1800, to: 150 });
        },

        pickUp(t, x, y) {
            t.gone = true;
            if (t.kind === 'helmet') {
                this.bike.helmet = true;
                sfx.helmet();
                fx.popup(x, y - 30, 'HELMET: 1 CRASH SAVED', '#9ff3ff', 17);
                fx.ring(x, y, '#9ff3ff', 70);
                return;
            }
            this.score += 10;
            this.addNitro(7);
            sfx.coin();
            fx.burst(x, y, 6, ['#7df3ff', '#fff'], { speed: 3, life: 18 });
        },

        crash(reason) {
            this.state = 'crashing';
            this.bike.spin = Math.random() < 0.5 ? -0.25 : 0.25;
            sfx.crash();
            sound.playSong(null);
            Arcade.freeze(7);
            fx.flash('#fff', 0.7);
            fx.shake(16);
            fx.burst(this.bike.x, this.bikeY, 40, ['#ff4d4d', '#ffb347', '#fff', '#555'], { speed: 8, size: 5, life: 50 });
            Arcade.buzz([80, 40, 120]);
            Arcade.after(70, () => {
                this.state = 'over';
                Arcade.showGameOver({
                    score: Math.floor(this.score),
                    key: 'roadRiderHighScore',
                    note: reason,
                    stats: [
                        ['Distance', `${(this.travelled / 10000).toFixed(1)} km`],
                        ['Near misses', this.nearMisses],
                        ['Best chain', `×${this.bestChain}`]
                    ]
                });
            });
        },

        updateHUD() {
            document.getElementById('score').textContent = Math.floor(this.score).toLocaleString();
            document.getElementById('speed').textContent = `${Math.round(this.speed * 14)} km/h`;
        },

        // ---------- Drawing ----------
        draw(ctx) {
            const { w, h } = this;
            const { a, b, t } = this.biomeAt(this.travelled + h * 0.4);
            const c = k => mix(a[k], b[k], t);
            const dark = lerp(a.dark, b.dark, t);

            ctx.fillStyle = c('ground');
            ctx.fillRect(-20, -20, w + 40, h + 40);

            // Ground patches scroll with the road so speed always reads
            ctx.fillStyle = c('patch');
            const first = Math.floor(this.travelled / 90);
            for (let i = first - 1; i < first + h / 90 + 2; i++) {
                const n = Math.sin(i * 127.1) * 43758.5453;
                const r = n - Math.floor(n);
                ctx.beginPath();
                ctx.ellipse(r * w, this.yOf(i * 90), 30 + r * 50, 10 + r * 9, 0, 0, Math.PI * 2);
                ctx.fill();
            }

            this.drawRoad(ctx, c);

            ctx.fillStyle = 'rgba(0,0,0,0.35)';
            for (const s of this.skids) ctx.fillRect(s.x - 3, this.yOf(s.d) - 5, 6, this.speed + 5);

            const onScreen = this.things.map(thing => ({ thing, y: this.yOf(thing.d) }));
            for (const o of onScreen) if (o.thing.kind !== 'car') this.drawThing(ctx, o.thing, o.y);
            for (const o of onScreen) if (o.thing.kind === 'car') this.drawThing(ctx, o.thing, o.y);
            for (const p of this.props) this.drawProp(ctx, p, this.yOf(p.d));

            if (dark > 0) this.drawNight(ctx, dark);
            if (this.bike && this.state !== 'menu') this.drawBike(ctx);
            if (this.boost > 0) this.drawSpeedLines(ctx);
            fx.draw(ctx);
            if (this.state === 'playing') this.drawNitro(ctx);
        },

        drawRoad(ctx, c) {
            const hw = this.roadWidth / 2;
            const strip = (l, r, color) => {
                ctx.fillStyle = color;
                ctx.beginPath();
                for (const s of this.road) ctx.lineTo(s.x + l, this.yOf(s.d));
                for (let i = this.road.length - 1; i >= 0; i--) ctx.lineTo(this.road[i].x + r, this.yOf(this.road[i].d));
                ctx.fill();
            };
            strip(-hw - 16, hw + 16, c('shoulder'));
            strip(-hw, hw, c('road'));
            strip(-hw * 0.72, -hw * 0.2, 'rgba(255,255,255,0.025)');
            strip(hw * 0.2, hw * 0.72, 'rgba(255,255,255,0.025)');

            // Rumble strips
            for (const s of this.road) {
                ctx.fillStyle = Math.floor(s.d / 36) % 2 ? '#f4f4f4' : '#d43b3b';
                ctx.fillRect(s.x - hw - 3, this.yOf(s.d) - SEG, 7, SEG + 1);
                ctx.fillRect(s.x + hw - 4, this.yOf(s.d) - SEG, 7, SEG + 1);
            }
            // Lane dashes
            ctx.fillStyle = 'rgba(255,214,90,0.85)';
            for (const s of this.road) {
                if (((s.d % 84) + 84) % 84 >= 48) continue;
                ctx.fillRect(s.x - hw * 0.33 - 2, this.yOf(s.d) - SEG, 4, SEG + 1);
                ctx.fillRect(s.x + hw * 0.33 - 2, this.yOf(s.d) - SEG, 4, SEG + 1);
            }
        },

        drawThing(ctx, t, y) {
            ctx.save();
            ctx.translate(this.centerAt(y) + t.off, y);
            switch (t.kind) {
                case 'car': this.drawCar(ctx, t); break;
                case 'coin': {
                    const bob = Math.sin(this.time * 0.12 + t.d) * 2;
                    ctx.fillStyle = 'rgba(125,243,255,0.25)';
                    ctx.beginPath();
                    ctx.arc(0, 0, 17 + bob, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.fillStyle = '#1b8fd0';
                    ctx.beginPath();
                    ctx.roundRect(-8, -12, 16, 24, 4);
                    ctx.fill();
                    ctx.fillStyle = '#7df3ff';
                    ctx.fillRect(-8, -5, 16, 9);
                    ctx.fillStyle = '#e8f6ff';
                    ctx.fillRect(-4, -15, 8, 4);
                    break;
                }
                case 'helmet':
                    ctx.fillStyle = 'rgba(159,243,255,0.35)';
                    ctx.beginPath();
                    ctx.arc(0, 0, 25 + Math.sin(this.time * 0.1) * 3, 0, Math.PI * 2);
                    ctx.fill();
                    Arcade.emoji(ctx, '🪖', 0, 0, 30);
                    break;
                case 'oil':
                    ctx.fillStyle = 'rgba(12,10,24,0.85)';
                    ctx.beginPath();
                    ctx.ellipse(0, 0, t.w / 2, t.h / 2, 0, 0, Math.PI * 2);
                    ctx.ellipse(t.w * 0.3, 12, t.w * 0.25, t.h * 0.28, 0, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.strokeStyle = 'rgba(170,130,255,0.6)';
                    ctx.lineWidth = 3;
                    ctx.beginPath();
                    ctx.ellipse(-6, -3, t.w * 0.28, t.h * 0.25, 0.4, 0.4, 3.6);
                    ctx.stroke();
                    ctx.strokeStyle = 'rgba(90,220,200,0.5)';
                    ctx.beginPath();
                    ctx.ellipse(-4, -1, t.w * 0.18, t.h * 0.15, 0.4, 0.4, 3.6);
                    ctx.stroke();
                    break;
                case 'rock':
                    this.boulder(ctx, t.w / 2);
                    break;
                case 'barrier':
                    ctx.fillStyle = 'rgba(0,0,0,0.3)';
                    ctx.fillRect(-t.w / 2 + 3, -4, t.w, t.h);
                    ctx.save();
                    ctx.beginPath();
                    ctx.roundRect(-t.w / 2, -t.h / 2, t.w, t.h, 4);
                    ctx.fillStyle = '#fff';
                    ctx.fill();
                    ctx.clip();
                    ctx.fillStyle = '#ff5a1f';
                    for (let x = -t.w; x < t.w; x += 24) {
                        ctx.beginPath();
                        ctx.moveTo(x, t.h / 2);
                        ctx.lineTo(x + 12, t.h / 2);
                        ctx.lineTo(x + 24, -t.h / 2);
                        ctx.lineTo(x + 12, -t.h / 2);
                        ctx.fill();
                    }
                    ctx.restore();
                    ctx.fillStyle = this.time % 40 < 20 ? '#ffd23f' : '#8a5a00';
                    ctx.beginPath();
                    ctx.arc(-t.w / 2 + 6, -t.h / 2 - 3, 4, 0, Math.PI * 2);
                    ctx.arc(t.w / 2 - 6, -t.h / 2 - 3, 4, 0, Math.PI * 2);
                    ctx.fill();
                    break;
                case 'ramp': {
                    const g = ctx.createLinearGradient(0, t.h / 2, 0, -t.h / 2);
                    g.addColorStop(0, '#d88400');
                    g.addColorStop(1, '#ffe45c');
                    ctx.fillStyle = 'rgba(0,0,0,0.35)';
                    ctx.fillRect(-t.w / 2 + 2, -t.h / 2 - 8, t.w - 4, 12);
                    ctx.fillStyle = g;
                    ctx.fillRect(-t.w / 2, -t.h / 2, t.w, t.h);
                    ctx.strokeStyle = 'rgba(60,30,0,0.75)';
                    ctx.lineWidth = 6;
                    ctx.lineCap = 'round';
                    ctx.lineJoin = 'round';
                    const slide = (this.time * 0.6) % 22;
                    for (let i = 0; i < 3; i++) {
                        const yy = 26 - i * 22 - slide * 0.6;
                        ctx.beginPath();
                        ctx.moveTo(-16, yy + 8);
                        ctx.lineTo(0, yy - 5);
                        ctx.lineTo(16, yy + 8);
                        ctx.stroke();
                    }
                    break;
                }
            }
            ctx.restore();
        },

        boulder(ctx, r) {
            ctx.fillStyle = 'rgba(0,0,0,0.3)';
            ctx.beginPath();
            ctx.ellipse(4, r * 0.45, r * 1.05, r * 0.55, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#6f6a72';
            ctx.beginPath();
            for (const [px, py] of [[-1, 0.3], [-0.75, -0.5], [-0.1, -0.85], [0.6, -0.6], [1, 0.1], [0.6, 0.7], [-0.5, 0.75]]) ctx.lineTo(px * r, py * r);
            ctx.fill();
            ctx.fillStyle = '#a19ba6';
            ctx.beginPath();
            for (const [px, py] of [[-0.75, -0.5], [-0.1, -0.85], [0.6, -0.6], [0.1, -0.2], [-0.5, -0.1]]) ctx.lineTo(px * r, py * r);
            ctx.fill();
        },

        drawCar(ctx, t) {
            const hw = t.w / 2, hh = t.h / 2;
            ctx.fillStyle = 'rgba(0,0,0,0.3)';
            ctx.beginPath();
            ctx.roundRect(-hw + 4, -hh + 5, t.w, t.h, 9);
            ctx.fill();
            ctx.fillStyle = '#17171c';
            for (const sx of [-1, 1]) for (const sy of [-0.6, 0.55]) ctx.fillRect(sx * hw - 4, sy * hh - 8, 8, 17);
            ctx.fillStyle = t.color;
            ctx.beginPath();
            ctx.roundRect(-hw, -hh, t.w, t.h, 9);
            ctx.fill();
            if (t.truck) {
                ctx.fillStyle = 'rgba(0,0,0,0.25)';
                ctx.fillRect(-hw, -hh + 28, t.w, 4);
                ctx.fillStyle = 'rgba(255,255,255,0.35)';
                ctx.fillRect(-hw + 5, -hh + 38, t.w - 10, t.h - 46);
                ctx.fillStyle = '#1d2733';
                ctx.fillRect(-hw + 6, -hh + 8, t.w - 12, 11);
            } else {
                ctx.fillStyle = 'rgba(255,255,255,0.28)';
                ctx.fillRect(-hw + 8, -hh + 26, t.w - 16, 22);
                ctx.fillStyle = '#1d2733';
                ctx.beginPath();
                ctx.roundRect(-hw + 6, -hh + 15, t.w - 12, 12, 4);
                ctx.roundRect(-hw + 7, hh - 23, t.w - 14, 9, 3);
                ctx.fill();
            }
            ctx.fillStyle = '#ff3b3b';
            ctx.fillRect(-hw + 4, hh - 5, 9, 4);
            ctx.fillRect(hw - 13, hh - 5, 9, 4);
            ctx.fillStyle = '#fff6c9';
            ctx.fillRect(-hw + 4, -hh + 1, 9, 4);
            ctx.fillRect(hw - 13, -hh + 1, 9, 4);
        },

        drawProp(ctx, p, y) {
            ctx.save();
            ctx.translate(p.x, y);
            ctx.fillStyle = 'rgba(0,0,0,0.18)';
            ctx.beginPath();
            ctx.ellipse(5 * p.size, 3, 17 * p.size, 7 * p.size, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.scale(p.size, p.size);
            switch (p.kind) {
                case 'cactus':
                    ctx.strokeStyle = '#2f7d43';
                    ctx.lineCap = 'round';
                    ctx.lineWidth = 11;
                    ctx.beginPath();
                    ctx.moveTo(0, 0);
                    ctx.lineTo(0, -40);
                    ctx.stroke();
                    ctx.lineWidth = 7;
                    ctx.beginPath();
                    ctx.moveTo(0, -16);
                    ctx.lineTo(-13, -16);
                    ctx.lineTo(-13, -30);
                    ctx.moveTo(0, -11);
                    ctx.lineTo(12, -11);
                    ctx.lineTo(12, -24);
                    ctx.stroke();
                    ctx.strokeStyle = 'rgba(190,240,160,0.4)';
                    ctx.lineWidth = 2;
                    ctx.beginPath();
                    ctx.moveTo(-2, -4);
                    ctx.lineTo(-2, -40);
                    ctx.stroke();
                    break;
                case 'rock': this.boulder(ctx, 16); break;
                case 'mesa':
                    ctx.fillStyle = '#7c3418';
                    ctx.beginPath();
                    ctx.moveTo(-30, 4); ctx.lineTo(-20, -34); ctx.lineTo(20, -34); ctx.lineTo(30, 4);
                    ctx.fill();
                    ctx.fillStyle = '#cf7043';
                    ctx.fillRect(-20, -36, 40, 9);
                    break;
                case 'pine':
                    ctx.fillStyle = '#4a3222';
                    ctx.fillRect(-3, -8, 6, 10);
                    for (let i = 0; i < 3; i++) {
                        ctx.fillStyle = i % 2 ? '#2e6b4c' : '#24583e';
                        ctx.beginPath();
                        ctx.moveTo(-19 + i * 4, -6 - i * 13);
                        ctx.lineTo(0, -30 - i * 13);
                        ctx.lineTo(19 - i * 4, -6 - i * 13);
                        ctx.fill();
                    }
                    break;
                case 'tree':
                    ctx.fillStyle = '#5b3d25';
                    ctx.fillRect(-4, -14, 8, 16);
                    ctx.fillStyle = '#3f7d35';
                    ctx.beginPath();
                    ctx.arc(-9, -23, 14, 0, Math.PI * 2);
                    ctx.arc(9, -23, 14, 0, Math.PI * 2);
                    ctx.arc(0, -34, 15, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.fillStyle = 'rgba(200,255,140,0.25)';
                    ctx.beginPath();
                    ctx.arc(-4, -37, 8, 0, Math.PI * 2);
                    ctx.fill();
                    break;
                case 'bush':
                    ctx.fillStyle = '#7a8d43';
                    ctx.beginPath();
                    ctx.arc(-8, -5, 8, 0, Math.PI * 2);
                    ctx.arc(7, -5, 9, 0, Math.PI * 2);
                    ctx.arc(0, -11, 9, 0, Math.PI * 2);
                    ctx.fill();
                    break;
                case 'snowman': Arcade.emoji(ctx, '⛄', 0, -16, 38); break;
                case 'lamp':
                    ctx.fillStyle = '#6a7390';
                    ctx.fillRect(-2, -52, 4, 54);
                    ctx.fillRect(p.flip > 0 ? -16 : 0, -54, 16, 4);
                    ctx.fillStyle = 'rgba(255,226,140,0.3)';
                    ctx.beginPath();
                    ctx.arc(p.flip > 0 ? -15 : 15, -48, 20, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.fillStyle = '#ffe9a8';
                    ctx.beginPath();
                    ctx.arc(p.flip > 0 ? -15 : 15, -50, 4, 0, Math.PI * 2);
                    ctx.fill();
                    break;
            }
            ctx.restore();
        },

        // Darkness with the headlight lifting it ahead of the bike
        drawNight(ctx, dark) {
            const { w, h } = this;
            ctx.fillStyle = `rgba(8,10,34,${dark * 0.75})`;
            ctx.fillRect(-20, -20, w + 40, h + 40);
            if (!this.bike || this.state === 'menu') return;
            const { x, lean } = this.bike;
            const y = this.bikeY - 45;
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            ctx.translate(x, y);
            ctx.rotate(lean * 0.8);
            const g = ctx.createRadialGradient(0, 0, 10, 0, 0, 380);
            g.addColorStop(0, `rgba(255,240,190,${dark * 0.75})`);
            g.addColorStop(1, 'rgba(255,240,190,0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.moveTo(-9, 0);
            ctx.lineTo(-130, -400);
            ctx.lineTo(130, -400);
            ctx.lineTo(9, 0);
            ctx.fill();
            ctx.restore();
        },

        drawSpeedLines(ctx) {
            ctx.strokeStyle = 'rgba(255,255,255,0.4)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            for (let i = 0; i < 16; i++) {
                const x = (i * 97.3 + Math.floor(this.time / 3) * 53) % this.w;
                const y = (i * 211 + this.time * 34) % (this.h + 120) - 120;
                ctx.moveTo(x, y);
                ctx.lineTo(x, y + 90);
            }
            ctx.stroke();
        },

        drawNitro(ctx) {
            const bw = Math.min(220, this.w * 0.56);
            const x = (this.w - bw) / 2;
            const y = this.h - 40;
            const full = this.nitro >= NITRO_MAX;
            const k = this.boost > 0 ? this.boost / BOOST_FRAMES : this.nitro / NITRO_MAX;
            ctx.fillStyle = 'rgba(0,0,0,0.5)';
            ctx.beginPath();
            ctx.roundRect(x - 4, y - 4, bw + 8, 22, 11);
            ctx.fill();
            if (k > 0.03) {
                ctx.fillStyle = full && this.time % 20 < 10 ? '#ffffff' : '#36d6ff';
                ctx.beginPath();
                ctx.roundRect(x, y, bw * k, 14, 7);
                ctx.fill();
            }
            ctx.font = `800 12px ${Arcade.FONT}`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.lineWidth = 3;
            ctx.strokeStyle = 'rgba(0,0,0,0.7)';
            const label = this.boost > 0 ? 'NITRO!' : full ? 'DOUBLE-TAP TO BOOST' : 'NITRO';
            ctx.strokeText(label, this.w / 2, y + 7.5);
            ctx.fillStyle = '#fff';
            ctx.fillText(label, this.w / 2, y + 7.5);
        },

        drawBike(ctx) {
            const b = this.bike;
            const lift = b.z;
            const y = this.bikeY;

            ctx.fillStyle = 'rgba(0,0,0,0.32)';
            ctx.beginPath();
            ctx.ellipse(b.x + 5 + lift * 0.3, y + 6 + lift * 0.5, 17, 46, b.lean + b.angle, 0, Math.PI * 2);
            ctx.fill();

            ctx.save();
            ctx.translate(b.x, y - lift * 0.5);
            ctx.rotate(b.lean + b.angle);
            const s = 1 + lift * 0.0075;
            ctx.scale(s, s);
            if (b.safe > 0 && this.state === 'playing' && b.safe % 8 < 4) ctx.globalAlpha = 0.5;
            const lean = b.lean;

            // Tyres
            ctx.fillStyle = '#141417';
            ctx.beginPath();
            ctx.roundRect(-6, -52, 12, 32, 6);
            ctx.roundRect(-8, 18, 16, 35, 7);
            ctx.fill();
            ctx.fillStyle = '#3b3b42';
            for (let i = 0; i < 3; i++) {
                const o = (i * 11 + this.travelled * 0.6) % 30;
                ctx.fillRect(-6, -50 + o, 12, 2);
                ctx.fillRect(-8, 20 + o, 16, 2);
            }
            // Four-into-four pipes and engine
            ctx.fillStyle = '#c9ccd4';
            ctx.beginPath();
            ctx.roundRect(-17, 10, 6, 36, 3);
            ctx.roundRect(11, 10, 6, 36, 3);
            ctx.fill();
            ctx.fillStyle = '#7f838e';
            ctx.beginPath();
            ctx.roundRect(-20, -9, 40, 17, 4);
            ctx.fill();
            // Front fender, fork and headlight
            ctx.fillStyle = '#c41e3a';
            ctx.beginPath();
            ctx.roundRect(-6, -47, 12, 15, 5);
            ctx.fill();
            ctx.strokeStyle = '#d8dbe2';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(-7, -46); ctx.lineTo(-7, -26);
            ctx.moveTo(7, -46); ctx.lineTo(7, -26);
            ctx.stroke();
            // Tank with stripe
            const g = ctx.createLinearGradient(-14, 0, 14, 0);
            g.addColorStop(0, '#7d0d20');
            g.addColorStop(0.45, '#ff5468');
            g.addColorStop(1, '#8f1026');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.moveTo(-10, 6);
            ctx.quadraticCurveTo(-17, -12, -10, -25);
            ctx.lineTo(10, -25);
            ctx.quadraticCurveTo(17, -12, 10, 6);
            ctx.fill();
            ctx.fillStyle = '#ffe9c4';
            ctx.fillRect(-2, -25, 4, 30);
            // Handlebars
            ctx.strokeStyle = '#d8dbe2';
            ctx.lineWidth = 3.5;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(-23, -21);
            ctx.quadraticCurveTo(0, -36, 23, -21);
            ctx.stroke();
            ctx.fillStyle = '#fff6c9';
            ctx.beginPath();
            ctx.ellipse(0, -33, 8, 6, 0, 0, Math.PI * 2);
            ctx.fill();
            // Seat and tail light
            ctx.fillStyle = '#1f1b1d';
            ctx.beginPath();
            ctx.roundRect(-9, 3, 18, 34, 7);
            ctx.fill();
            ctx.fillStyle = '#ff3b3b';
            ctx.fillRect(-5, 37, 10, 4);

            // Rider
            ctx.translate(lean * 14, 0);
            ctx.strokeStyle = '#3a2a22';
            ctx.lineWidth = 8;
            ctx.beginPath();
            ctx.moveTo(-11, 5); ctx.quadraticCurveTo(-25, -4, -22, -20);
            ctx.moveTo(11, 5); ctx.quadraticCurveTo(25, -4, 22, -20);
            ctx.stroke();
            ctx.fillStyle = '#4a352a';
            ctx.beginPath();
            ctx.ellipse(0, 12, 16, 14, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = b.helmet ? '#2fd0e8' : '#f3efe6';
            ctx.beginPath();
            ctx.arc(0, 0, 11, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = b.helmet ? '#fff' : '#c41e3a';
            ctx.fillRect(-2.5, -11, 5, 22);
            ctx.strokeStyle = '#1c1c22';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.arc(0, 0, 9, -Math.PI * 0.8, -Math.PI * 0.2);
            ctx.stroke();
            ctx.restore();
        }
    };

    Arcade.run(game);

    // ---------- Input: relative drag, double-tap to boost ----------
    const canvas = view.canvas;
    let dragId = null;
    let lastX = 0;
    let lastTap = 0;
    canvas.addEventListener('pointerdown', e => {
        e.preventDefault();
        const now = performance.now();
        if (now - lastTap < 320) game.tryBoost();
        lastTap = now;
        if (dragId === null) {
            dragId = e.pointerId;
            lastX = e.clientX;
        }
    });
    window.addEventListener('pointermove', e => {
        if (e.pointerId !== dragId) return;
        if (!Arcade.ui.paused) game.steer((e.clientX - lastX) * 1.25);
        lastX = e.clientX;
    });
    const release = e => { if (e.pointerId === dragId) dragId = null; };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);

    const KEYS = { ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right' };
    document.addEventListener('keydown', e => {
        if (KEYS[e.key] && game.keys) { game.keys[KEYS[e.key]] = true; e.preventDefault(); }
        else if ((e.key === ' ' || e.key === 'ArrowUp') && !e.repeat) { e.preventDefault(); game.tryBoost(); }
    });
    document.addEventListener('keyup', e => { if (KEYS[e.key] && game.keys) game.keys[KEYS[e.key]] = false; });
    game.onPause = () => { game.keys = {}; dragId = null; };
})();
