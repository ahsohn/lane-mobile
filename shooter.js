// ============================================
// SPACE LANE SHOOTER
// The rules run on a flat lane: x is across it, y along it, and enemies come
// from y = 0. voxel.js draws that lane through a camera that swings between
// looking down from above and flying right behind the ship.
// In a warp run the ship also has a height, h.
// ============================================
(function () {
    const { fx, sound, store, clamp, lerp, rand, pick, view } = Arcade;

    const SHIP_SIZE = 60;
    const DRAG_GAIN = 1.3;
    const KEY_SPEED = 6.2;
    const CHAIN_FRAMES = 190;
    const KILLS_PER_MULT = 8;
    const MAX_MULT = 8;
    const SHIELD_FRAMES = 420;
    const TAU = Math.PI * 2;
    const ROLL_FRAMES = 30;
    const ROLL_COOLDOWN = 75;
    const GRAZE = 27;          // how close a bullet must pass to charge Overdrive
    const OVERDRIVE_FRAMES = 400;
    const GROUND = -190;       // height of the surface below the lane
    const RUN_FRAMES = 760;
    const FAR = -2300;

    // Camera presets. phi: angle above the horizon in degrees, zoom: scale at the ship,
    // sy: where the ship's row sits on screen, follow: how much the camera tracks the ship.
    const CAMS = {
        tall: {
            top:   { phi: 86, zoom: 1, sy: 0.84, focal: 1.5, follow: 0 },
            high:  { phi: 56, zoom: 1, sy: 0.85, focal: 1.3, follow: 0.1 },
            tilt:  { phi: 45, zoom: 1.05, sy: 0.85, focal: 1.2, follow: 0.2 },
            low:   { phi: 36, zoom: 1.12, sy: 0.84, focal: 1.1, follow: 0.35 },
            dive:  { phi: 27, zoom: 1.25, sy: 0.82, focal: 1, follow: 0.55 },
            chase: { phi: 13, zoom: 1.75, sy: 0.7, focal: 0.8, follow: 0.8 }
        },
        wide: {
            top:   { phi: 62, zoom: 0.62, sy: 0.86, focal: 1.6, follow: 0 },
            high:  { phi: 46, zoom: 0.84, sy: 0.86, focal: 1.5, follow: 0.05 },
            tilt:  { phi: 40, zoom: 0.92, sy: 0.86, focal: 1.3, follow: 0.12 },
            low:   { phi: 32, zoom: 1, sy: 0.85, focal: 1.2, follow: 0.25 },
            dive:  { phi: 25, zoom: 1.1, sy: 0.83, focal: 1.1, follow: 0.45 },
            chase: { phi: 12, zoom: 1.5, sy: 0.72, focal: 1, follow: 0.8 }
        }
    };
    const VIEWS = ['auto', 'top', 'tilt', 'low'];
    const VIEW_NAMES = { auto: 'AUTO', top: 'TOP', tilt: 'TILT', low: 'CHASE' };

    // `cost` is the best score needed to unlock
    const CHARACTERS = [
        { id: 'fighter', name: 'Fighter', perk: 'fast and balanced', cost: 0, hp: 4 },
        { id: 'warrior', name: 'Warrior', perk: '6 hearts, slower guns', cost: 0, hp: 6, rate: 1.2 },
        { id: 'blaster', name: 'Blaster', perk: 'fires 30% faster, 3 hearts', cost: 5000, hp: 3, rate: 0.7 },
        { id: 'phantom', name: 'Phantom', perk: 'tiny hitbox, long recovery', cost: 15000, hp: 4, r: 5, safe: 1.7 },
        { id: 'dragon', name: 'Dragon', perk: '40% more damage', cost: 40000, hp: 4, dmg: 1.4 },
        { id: 'star', name: 'Star', perk: 'attracts pickups, starts with Homing', cost: 100000, hp: 4, magnet: true, weapon: 'homing' }
    ];

    // rate: frames between shots. fire(g, x, y, dmg) adds bullets.
    const shot = (g, x, y, angle, speed, o) => g.shots.push({
        x, y, h: g.ship.h, vx: Math.sin(angle) * speed, vy: -Math.cos(angle) * speed, r: 5, len: 2, color: '#7df3ff', width: 4, life: 200, hit: null, ...o
    });
    const WEAPONS = {
        basic: {
            name: 'Blaster', rate: 9,
            fire(g, x, y, d) {
                const xs = [[0], [-7, 7], [-7, 7], [-12, 0, 12]][Math.min(g.gun, 4) - 1];
                for (const o of xs) shot(g, x + o, y, 0, 13, { dmg: d * (g.gun === 3 ? 1.3 : 1) });
            }
        },
        double: { name: 'Double', rate: 7, ammo: 120, fire(g, x, y, d) { for (const o of [-11, 11]) shot(g, x + o, y, 0, 14, { dmg: d * 1.3, color: '#8dff9a' }); } },
        triple: { name: 'Triple', rate: 9, ammo: 100, fire(g, x, y, d) { for (const a of [-0.2, 0, 0.2]) shot(g, x, y, a, 13, { dmg: d * 1.3, color: '#ffd54f' }); } },
        rapid: { name: 'Rapid', rate: 3, ammo: 220, fire(g, x, y, d) { shot(g, x + rand(-6, 6), y, rand(-0.05, 0.05), 16, { dmg: d * 0.85, color: '#fff27a', width: 3 }); } },
        laser: { name: 'Laser', rate: 3, ammo: 260, fire(g, x, y, d) { shot(g, x, y, 0, 24, { dmg: d * 0.6, color: '#ff5c8a', width: 6, len: 1.6, pierce: true }); } },
        spread: { name: 'Shotgun', rate: 17, ammo: 70, fire(g, x, y, d) { for (let i = -3; i <= 3; i++) shot(g, x, y, i * 0.13, rand(11, 14), { dmg: d * 1.5, color: '#ffa04a', life: 32 }); } },
        homing: { name: 'Homing', rate: 9, ammo: 110, fire(g, x, y, d) { g.alt = -(g.alt || 1); shot(g, x + g.alt * 10, y, g.alt * 0.5, 9, { dmg: d * 1.7, color: '#c08bff', home: true, len: 2.5 }); } },
        plasma: { name: 'Plasma', rate: 21, ammo: 50, fire(g, x, y, d) { shot(g, x, y, 0, 8, { dmg: d * 5, color: '#b45cff', r: 14, orb: true, splash: 85 }); } },
        piercing: { name: 'Lance', rate: 13, ammo: 80, fire(g, x, y, d) { shot(g, x, y, 0, 18, { dmg: d * 2.8, color: '#e8fbff', width: 7, len: 3, pierce: true, r: 8 }); } },
        burst: { name: 'Burst', rate: 20, ammo: 80, fire(g) { for (let i = 0; i < 4; i++) Arcade.after(1 + i * 2, () => { if (g.state === 'playing') for (const o of [-5, 5]) shot(g, g.ship.x + o, g.ship.y - 20, 0, 15, { dmg: g.damage() * 1.2, color: '#ff9ee4' }); }); } }
    };
    const SPECIALS = Object.keys(WEAPONS).filter(k => k !== 'basic');

    const POWERUPS = {
        weapon: { color: '#ffd54f' },
        health: { color: '#ff6b7d', text: '+1 HEART' },
        maxhealth: { color: '#ff7ad9', text: 'MAX HEARTS UP' },
        shield: { color: '#5cb8ff', text: 'SHIELD' },
        score: { color: '#7df3ff' },
        bomb: { color: '#ff8a3c' }
    };

    const ENEMIES = {
        invader: { hp: 2, size: 36, points: 30, color: '#b48cff' },
        bat: { hp: 1, size: 34, points: 40, color: '#8a7bff' },
        robot: { hp: 7, size: 42, points: 90, color: '#7df3ff' },
        squid: { hp: 11, size: 46, points: 130, color: '#ff7a8a' },
        meteor: { hp: 4, size: 40, points: 20, color: '#c9a27a' }
    };

    const BOSSES = [
        { id: 'oni', name: 'ONI WARLORD', attacks: ['fan', 'charge', 'ring'], color: '#ff5a3c' },
        { id: 'kraken', name: 'VOID KRAKEN', attacks: ['spiral', 'rain', 'summon'], color: '#ff7a9e' },
        { id: 'eye', name: 'THE WATCHER', attacks: ['beams', 'ring', 'fan'], color: '#7dc8ff' },
        { id: 'jester', name: 'COSMIC JESTER', attacks: ['charge', 'spiral', 'summon'], color: '#ffb03c' },
        { id: 'skull', name: 'DEATH ITSELF', attacks: ['beams', 'spiral', 'rain', 'charge'], color: '#e8e8ff' }
    ];

    // sky: top and horizon; ground: near and far; line: the grid
    const THEMES = [
        { name: 'NEON CITY', set: 'city', sky: ['#050722', '#2a2f8f'], ground: '#080b26', line: '#3f6bff', planet: '#6ea0ff', star: '#dfe9ff' },
        { name: 'CRYSTAL FIELDS', set: 'crystal', sky: ['#12041f', '#6a1f74'], ground: '#170822', line: '#c447c8', planet: '#ff9ad0', star: '#ffe0f6' },
        { name: 'GLOW REEF', set: 'reef', sky: ['#021318', '#0f6460'], ground: '#04181b', line: '#22b89a', planet: '#8af0c0', star: '#dcfff4' },
        { name: 'THE FORGE', set: 'forge', sky: ['#160504', '#8a2c12'], ground: '#170806', line: '#e0561e', planet: '#ffb45a', star: '#ffe6cf' },
        { name: 'THE BONEYARD', set: 'bones', sky: ['#07070d', '#45456a'], ground: '#0c0c14', line: '#7a7ab8', planet: '#d8d8f0', star: '#ffffff' }
    ];

    const SONG = {
        bpm: 138,
        tracks: [
            { type: 'sawtooth', vol: 0.055, len: 0.8, notes: 'e2 e2 . e2 e3 . e2 . e2 e2 . e2 g2 . a2 . c2 c2 . c2 c3 . c2 . d2 d2 . d2 d3 . f#2 .' },
            { type: 'square', vol: 0.03, len: 1.6, notes: 'e4 . b4 . e5 . d5 b4 . . g4 . a4 . b4 . c5 . g4 . e4 . g4 . a4 . d5 . c5 . a4 . e5 . . b4 . . g4 . e4 . g4 . b4 . d5 . e5 . c5 . g4 . c5 . f#5 . e5 . d5 . b4 .' },
            { type: 'sine', vol: 0.38, notes: 'k . . . k . . . k . . . k . k .' },
            { type: 'sine', vol: 0.05, notes: '. . h . . . h . . . h . . h h h' }
        ]
    };

    const sfx = {
        shoot(w) {
            if (!sound.limit('shoot', 70)) return;
            const f = { basic: 880, plasma: 240, laser: 1500, spread: 420, piercing: 1200 }[w] || 760;
            sound.tone(f, 0.07, 'square', 0.022, { to: f * 0.4 });
        },
        hit() { if (sound.limit('hit', 45)) sound.tone(240, 0.04, 'square', 0.03, { to: 140 }); },
        kill(chain) {
            if (!sound.limit('kill', 40)) return;
            sound.noise(0.18, 0.16, { freq: 1800, to: 200 });
            sound.tone(300 * Math.pow(1.03, Math.min(chain, 40)), 0.1, 'triangle', 0.09);
        },
        multUp() { sound.arp([659, 880, 1175], 0.05, 0.12, 'triangle', 0.12); },
        pickup() { sound.arp([523, 659, 784, 1047], 0.05, 0.14, 'square', 0.055); },
        gem() { sound.arp([1319, 1760], 0.05, 0.1, 'sine', 0.09); },
        hurt() { sound.noise(0.3, 0.3, { freq: 900, to: 100 }); sound.tone(220, 0.3, 'sawtooth', 0.13, { to: 60 }); },
        warn() { for (let i = 0; i < 3; i++) sound.tone(440, 0.28, 'sawtooth', 0.09, { delay: i * 0.4, to: 300 }); },
        roll() { sound.noise(0.28, 0.12, { freq: 500, to: 3200, filter: 'bandpass' }); sound.tone(320, 0.22, 'triangle', 0.08, { to: 900 }); },
        deflect() { if (sound.limit('deflect', 50)) sound.tone(1500, 0.07, 'triangle', 0.1, { to: 2400 }); },
        graze() { if (sound.limit('graze', 60)) sound.tone(2100, 0.03, 'sine', 0.05); },
        gate(n) { sound.arp([523, 659, 784].map(f => f * Math.pow(1.0595, Math.min(n, 14))), 0.05, 0.16, 'triangle', 0.11); },
        overdrive() { sound.noise(0.8, 0.22, { freq: 300, to: 5000, filter: 'bandpass' }); sound.arp([262, 392, 523, 784, 1047], 0.06, 0.3, 'sawtooth', 0.07); },
        whoosh() { sound.noise(1.1, 0.16, { freq: 200, to: 2400, filter: 'bandpass' }); },
        beam() { sound.tone(1200, 0.4, 'sawtooth', 0.07, { to: 100 }); },
        boom() { // the jump scare
            sound.noise(0.9, 0.5, { freq: 2600, to: 60 });
            sound.tone(110, 0.8, 'sawtooth', 0.25, { to: 28 });
            sound.tone(1100, 0.4, 'sawtooth', 0.12, { to: 160 });
        },
        bossDown() { for (let i = 0; i < 6; i++) sound.noise(0.4, 0.28, { freq: 2000, to: 80, delay: i * 0.13 }); sound.arp([392, 523, 659, 784, 1047], 0.1, 0.3, 'triangle', 0.14); }
    };

    const keys = {};

    const game = {
        state: 'menu', // menu, playing, dying, over
        time: 0,
        sector: 1,
        shots: [], bullets: [], enemies: [], drops: [], beams: [],
        objects: [],  // what flies past in a warp run
        bits: [], rings: [], sparks: [],
        run: null,
        overdrive: 0,
        cam: new Voxel.Camera(),
        eye: null,    // eased camera settings
        viewMode: VIEWS.includes(store.get('shooterView')) ? store.get('shooterView') : 'auto',
        waveCam: 'tilt',
        ship: { x: 210, y: 700, h: 0, tilt: 0, lift: 0, roll: 0, spin: 1 },
        hero: CHARACTERS[0],
        warp: 0,

        isActive() { return this.state === 'playing' || this.state === 'dying'; },

        layout(w, h) {
            this.w = w;
            this.h = h;
            this.wide = w > h;
            if (this.wide) {
                this.W = 620;
                this.H = 720;
                this.scale = Math.min(w * 0.94 / this.W, h / 400);
            } else {
                this.scale = Math.min(w / 420, h / 720);
                this.W = w / this.scale;
                this.H = h / this.scale;
            }
            this.eye = null;
            this.makeWorld();
            this.clampShip();
            this.moveCamera();
            this.paintSky();
        },

        // ---------- Camera ----------
        camName() {
            if (this.run || this.launch > 0) return 'chase';
            if (this.state === 'menu' || this.state === 'over') return 'dive';
            if (this.viewMode !== 'auto') return this.viewMode;
            if (this.overdrive > 0) return 'dive';
            return this.waveCam;
        },

        moveCamera() {
            const want = CAMS[this.wide ? 'wide' : 'tall'][this.camName()];
            if (!this.eye) this.eye = { ...want, x: this.W / 2, h: 0, roll: 0 };
            const e = this.eye;
            const k = this.launch > 0 ? 1 : 0.035;
            for (const key of ['phi', 'zoom', 'sy', 'focal', 'follow']) e[key] = lerp(e[key], want[key], k);
            e.x = lerp(e.x, lerp(this.W / 2, this.ship.x, e.follow), 0.14);
            e.h = lerp(e.h, this.ship.h * 0.65, 0.14);
            e.roll = lerp(e.roll, -this.ship.tilt * e.follow * 0.3, 0.12);
            this.cam.aim({
                w: this.w, h: this.h, phi: e.phi * Math.PI / 180, focal: e.focal, scale: this.scale * e.zoom,
                ax: e.x, ay: this.H * 0.84, ah: e.h, sy: e.sy, roll: e.roll
            });
            // How far things that lie flat from above should stand up to face the camera
            this.stand = (Math.PI / 2 - this.cam.phi) * 0.8;
        },

        cycleView() {
            this.viewMode = VIEWS[(VIEWS.indexOf(this.viewMode) + 1) % VIEWS.length];
            store.set('shooterView', this.viewMode);
        },

        // ---------- Effects in the world ----------
        burst(x, y, n, color, o = {}) {
            const { speed = 4, life = 32, size = 3, h = this.run ? this.ship.h : 0 } = o;
            if (this.sparks.length > 260) n = Math.ceil(n / 3);
            for (let i = 0; i < n; i++) {
                const a = rand(0, TAU), v = speed * rand(0.3, 1.3), up = rand(-0.5, 0.9);
                const l = life * rand(0.6, 1.3);
                this.sparks.push({ x, y, h, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vh: up * v, g: 0, size: size * rand(0.7, 1.5), life: l, max: l, color: Array.isArray(color) ? color[i % color.length] : color });
            }
        },
        // Breaks a model into some of its own voxels
        shatter(model, x, y, h, unit, n, o = {}) {
            if (this.sparks.length > 260) n = Math.ceil(n / 3);
            const cp = Math.cos(this.stand), sp = Math.sin(this.stand), v = o.speed || 1;
            for (let i = 0; i < n; i++) {
                const [mx, my, mz, color] = pick(model.surface);
                const px = mx * unit, py = (my * cp + mz * sp) * unit, ph = (-my * sp + mz * cp) * unit;
                const l = rand(28, 60);
                this.sparks.push({
                    x: x + px, y: y + py, h: h + ph, vx: px * 0.09 * v + rand(-1, 1), vy: py * 0.09 * v + rand(-1, 1) + (o.vy || 0), vh: ph * 0.09 * v + rand(0, 2.4),
                    g: 0.11, size: unit * rand(1.4, 2.6), life: l, max: l, color
                });
            }
        },
        ring(x, y, color, r, width, h = this.run ? this.ship.h : 0) { this.rings.push({ x, y, h, color, r, width, t: 0 }); },
        flare(x, y, h, color, r) { this.bits.push({ x, y, h, color, r, t: 1 }); },
        popup(x, y, text, color, size = 16, h = this.run ? this.ship.h : 0) {
            const p = this.cam.project(x, y, h);
            if (p.s) fx.popup(clamp(p.x, 60, this.w - 60), clamp(p.y, 110, this.h - 70), text, color, size);
        },

        updateEffects() {
            this.sparks = this.sparks.filter(p => {
                p.x += p.vx; p.y += p.vy; p.h += p.vh;
                p.vx *= 0.97; p.vy *= 0.97; p.vh = p.vh * 0.98 - p.g;
                return --p.life > 0;
            });
            this.rings = this.rings.filter(r => (r.t += 0.045) < 1);
            this.bits = this.bits.filter(b => (b.t -= 0.07) > 0);
        },

        start() {
            this.state = 'playing';
            this.score = 0;
            this.sector = 1;
            this.gun = 1;
            this.shots = [];
            this.bullets = [];
            this.enemies = [];
            this.drops = [];
            this.beams = [];
            this.objects = [];
            this.sparks = [];
            this.rings = [];
            this.bits = [];
            this.run = null;
            this.runs = 0;
            this.charge = 0;
            this.overdrive = 0;
            this.launch = 70;
            this.rollCool = 0;
            this.bossDue = false;
            this.group = null;
            this.kills = 0;
            this.bossKills = 0;
            this.bestMult = 1;
            this.chain = 0;
            this.chainTime = 0;
            this.maxHp = this.hero.hp;
            this.hp = this.maxHp;
            this.safe = 90;
            this.shield = 0;
            this.cool = 0;
            this.scare = 0;
            this.boss = null;
            this.ship = { x: this.W / 2, y: this.H * 0.82, h: 0, tilt: 0, lift: 0, roll: 0, spin: 1 };
            this.weapon = 'basic';
            this.power = 1;
            this.ammo = 0;
            if (this.hero.weapon) this.equip(this.hero.weapon, true);
            sound.playSong(SONG);
            this.paintSky();
            this.startSector();
            this.updateHUD();
        },

        startSector() {
            this.leaving = false;
            this.wavesLeft = 4 + Math.min(this.sector, 4);
            this.runAt = Math.floor(this.wavesLeft / 2); // the warp run comes halfway
            this.waveTime = 0;
            this.waveGap = 100;
            this.lastWave = null;
            this.warp = 80;
            this.waveCam = 'high';
            fx.say(`SECTOR ${this.sector}`, '#38e8ff', this.theme().name, 100);
        },

        theme() { return THEMES[(this.sector - 1) % THEMES.length]; },
        mult() { return Math.min(MAX_MULT, 1 + Math.floor(this.chain / KILLS_PER_MULT)); },
        damage() { return (this.hero.dmg || 1) * (1 + 0.14 * (this.sector - 1)); },

        // ---------- Waves ----------
        spawn(type, x, y, group, o = {}) {
            const t = ENEMIES[type];
            const hp = t.hp * (1 + 0.22 * (this.sector - 1));
            this.enemies.push({ type, ...t, x, y, x0: x, h: 0, hp, max: hp, t: 0, flash: 0, group, move: 'sine', speed: 1.8, amp: 30, phase: 0, spin: rand(-0.04, 0.04), r: (o.size || t.size) * 0.5, ...o });
        },

        nextWave() {
            const W = this.W;
            const s = this.sector;
            const plans = {
                vee: () => {
                    for (let i = -3; i <= 3; i++) add(0, 'invader', W / 2 + i * 46, -30 - Math.abs(i) * 34, { amp: 26 });
                },
                snake: () => {
                    const x = rand(130, W - 130);
                    for (let i = 0; i < 8; i++) add(i * 14, 'invader', x, -30, { amp: 100, phase: 0, speed: 2.1 });
                },
                bats: () => {
                    for (let i = 0; i < 6 + Math.min(s, 4); i++) add(i * 20, 'bat', rand(40, W - 40), -30, { move: 'dive', speed: 2.4 });
                },
                sweep: () => {
                    for (let i = 0; i < 5; i++) {
                        add(i * 16, 'invader', -30, 110, { move: 'sweep', dir: 1, speed: 2.4 });
                        add(i * 16 + 40, 'invader', W + 30, 210, { move: 'sweep', dir: -1, speed: 2.4 });
                    }
                },
                robots: () => {
                    const n = s > 2 ? 4 : s > 1 ? 3 : 2;
                    for (let i = 0; i < n; i++) add(i * 12, 'robot', W * (i + 1) / (n + 1), -40, { move: 'station', stop: 120 + (i % 2) * 60 });
                },
                meteors: () => {
                    for (let i = 0; i < 9 + s; i++) add(i * 17, 'meteor', rand(30, W - 30), -40, { move: 'fall', speed: rand(2.6, 4.2), size: rand(32, 58), drift: rand(-0.6, 0.6) });
                },
                squid: () => {
                    add(0, 'squid', W / 2, -40, { move: 'station', stop: 150 });
                    for (const k of [-1, 1]) for (let i = 0; i < 3; i++) add(20 + i * 14, 'invader', W / 2 + k * 120, -30, { amp: 40, phase: k });
                },
                fleet: () => {
                    for (const k of [-1, 1]) add(0, 'squid', W / 2 + k * 95, -40, { move: 'station', stop: 130 });
                    for (let i = 0; i < 6; i++) add(60 + i * 22, 'bat', rand(40, W - 40), -30, { move: 'dive', speed: 2.6 });
                }
            };
            const open = ['vee', 'snake', 'bats', 'meteors', 'sweep', 'robots'];
            if (s >= 2) open.push('squid');
            if (s >= 3) open.push('fleet');
            const first = s === 1 && !this.lastWave;
            const kind = first ? 'vee' : pick(open.filter(k => k !== this.lastWave));
            this.lastWave = kind;
            const group = { left: 0, escaped: false };
            const add = (delay, type, x, y, o) => {
                group.left++;
                Arcade.after(1 + delay, () => this.spawn(type, x, y, group, o));
            };
            plans[kind]();
            // Slow, patterned waves are seen from above; fast ones from lower down
            this.waveCam = { vee: 'high', snake: 'tilt', bats: 'low', sweep: 'high', robots: 'tilt', meteors: 'low', squid: 'tilt', fleet: 'high' }[kind];
            this.group = group;
            this.wavesLeft--;
            this.waveTime = 0;
        },

        groupDone(e, killed) {
            const g = e.group;
            if (!g) return;
            if (!killed) g.escaped = true;
            if (--g.left > 0) return;
            this.waveGap = 45;
            if (g.escaped) return;
            this.addScore(200, e.x, e.y - 24, 'WAVE CLEAR ');
            this.drop(e.x, e.y);
        },

        // ---------- Bosses ----------
        startBoss() {
            const b = BOSSES[(this.sector - 1) % BOSSES.length];
            const hp = Math.round(230 + 110 * (this.sector - 1) + 12 * (this.sector - 1) ** 2);
            this.boss = {
                ...b, boss: true, x: this.W / 2, y: -90, hp, max: hp, t: 0, flash: 0, size: 185, r: 64,
                points: 1500 + 1000 * (this.sector - 1), next: 0, attack: null, wait: 100, home: this.wide ? 130 : 200, h: 0, look: 0, unit: 185 / 44
            };
            this.waveCam = 'tilt';
            this.enemies.push(this.boss);
            fx.say('WARNING!', '#ff5252', b.name, 130);
            sfx.warn();
            Arcade.buzz([80, 60, 80, 60, 80]);
            sound.tempo = 1.15;
        },

        updateBoss(b) {
            const rage = b.hp < b.max / 2;
            if (rage && !b.raged) {
                b.raged = true;
                fx.say('ENRAGED!', '#ff5252', '', 60);
                fx.shake(8);
                this.ring(b.x, b.y, '#ff5252', 200, 8);
                sfx.warn();
            }
            if (b.attack !== 'charge') {
                b.y = lerp(b.y, b.home + Math.sin(b.t * 0.03) * 12, 0.04);
                const x = this.W / 2 + Math.sin(b.t * (rage ? 0.022 : 0.015)) * (this.W / 2 - 80);
                b.x = lerp(b.x, x, 0.05);
            }
            if (!b.attack) {
                if (--b.wait > 0) return;
                b.attack = b.attacks[b.next++ % b.attacks.length];
                b.k = 0;
            }
            if (this.attacks[b.attack].call(this, b, b.k++, rage)) {
                b.attack = null;
                b.wait = Math.max(24, (rage ? 42 : 68) - this.sector * 2);
            }
        },

        // Each attack runs once a frame (k counts up) and returns true when over
        attacks: {
            fan(b, k, rage) {
                if (k % 26 === 0) {
                    const n = rage ? 7 : 5, a = this.aim(b);
                    for (let i = 0; i < n; i++) this.enemyShot(b.x, b.y + 30, a + (i - (n - 1) / 2) * 0.23, 3.4);
                }
                return k >= 78;
            },
            ring(b, k, rage) {
                if (k % 34 === 0) {
                    const n = rage ? 18 : 14;
                    for (let i = 0; i < n; i++) this.enemyShot(b.x, b.y, (i + (k % 68 ? 0.5 : 0)) / n * TAU, 2.7);
                }
                return k >= 70;
            },
            spiral(b, k, rage) {
                if (k % 5 === 0) {
                    for (let arm = 0; arm < (rage ? 3 : 2); arm++) this.enemyShot(b.x, b.y, k * 0.052 + arm * TAU / (rage ? 3 : 2), 2.9);
                }
                return k >= 150;
            },
            rain(b, k, rage) {
                // A curtain with a gap that wanders across
                if (k % 24 === 0) {
                    const gap = this.W / 2 + Math.sin(k * 0.03 + b.t) * (this.W / 2 - 60);
                    for (let x = 15; x < this.W; x += 34) if (Math.abs(x - gap) > 52) this.enemyShot(x, -220, Math.PI, rage ? 3.4 : 2.8);
                }
                return k >= 120;
            },
            beams(b, k, rage) {
                if (k === 0) {
                    const xs = [this.ship.x, this.ship.x + (this.ship.x > this.W / 2 ? -130 : 130)];
                    if (rage) xs.push(rand(40, this.W - 40));
                    for (const x of xs) this.beams.push({ x, t: 0, width: 46 });
                }
                if (k === 55) { sfx.beam(); fx.shake(5); }
                return k >= 105;
            },
            charge(b, k, rage) {
                if (k < 45) {
                    b.x = lerp(b.x, this.ship.x, 0.06);
                    b.y += Math.sin(k * 1.2) * 2 - 0.5;
                } else if (k < 85) {
                    b.y += (rage ? 19 : 16) * Math.min(1, (k - 44) / 8);
                    b.y = Math.min(b.y, this.H - 60);
                    if (k === 46) sfx.beam();
                } else {
                    b.y = lerp(b.y, b.home, 0.07);
                }
                return k >= 140;
            },
            summon(b, k, rage) {
                if (k % 14 === 0) this.spawn('bat', b.x + rand(-50, 50), b.y + 30, null, { move: 'dive', speed: 2.4 });
                return k >= (rage ? 70 : 42);
            }
        },

        bossDown(b) {
            this.leaving = true; // no more waves or bosses until the next sector
            this.boss = null;
            this.bossKills++;
            this.beams = [];
            this.clearBullets(true);
            for (const e of [...this.enemies]) if (e !== b) this.kill(e);
            for (let i = 0; i < 9; i++) Arcade.after(i * 6 + 1, () => {
                const x = b.x + rand(-60, 60), y = b.y + rand(-60, 60);
                this.shatter(this.bossModel(b), b.x, b.y, 0, b.unit, 16, { speed: 1.6 });
                this.flare(x, y, rand(-20, 60), '#ffb347', 110);
                this.burst(x, y, 20, ['#fff', '#ffd54f', b.color], { speed: 7 });
                this.ring(x, y, b.color, 90, 6);
                fx.shake(9);
            });
            fx.flash('#fff', 0.5);
            Arcade.freeze(8);
            sfx.bossDown();
            Arcade.buzz([50, 30, 50, 30, 150]);
            sound.tempo = 1;
            this.hp = Math.min(this.maxHp, this.hp + 1);
            this.gun = Math.min(4, this.gun + 1);
            this.drop(b.x - 50, b.y, 'weapon');
            this.drop(b.x + 50, b.y);
            Arcade.after(60, () => { if (this.state === 'playing') fx.say(`${b.name} DOWN`, '#ffd54f', this.gun < 4 ? 'Ship gun upgraded' : '', 100); });
            Arcade.after(190, () => {
                if (this.state !== 'playing') return;
                this.startRun(() => {
                    this.sector++;
                    this.paintSky();
                    this.makeWorld();
                    this.startSector();
                });
            });
        },

        // ---------- Combat ----------
        aim(e) { return Math.atan2(this.ship.x - e.x, -(this.ship.y - e.y)); }, // 0 = up the lane

        enemyShot(x, y, angle, speed) {
            const v = speed * Math.min(1.35, 1 + (this.sector - 1) * 0.05);
            this.bullets.push({ x, y, vx: Math.sin(angle) * v, vy: -Math.cos(angle) * v, r: 5.5 });
        },

        addScore(points, x, y, label = '') {
            const n = points * this.mult();
            this.score += n;
            if (x !== undefined && (label || n >= 100)) this.popup(x, y, `${label}+${n.toLocaleString()}`, label ? '#8dff9a' : '#ffd54f', label ? 19 : 15);
        },

        hurt(e, dmg) {
            if (e.hp <= 0) return;
            e.hp -= dmg;
            e.flash = 4;
            sfx.hit();
            if (e.boss) this.chainTime = CHAIN_FRAMES;
            if (e.hp <= 0) this.kill(e);
        },

        kill(e) {
            const i = this.enemies.indexOf(e);
            if (i < 0) return;
            this.enemies.splice(i, 1);
            e.hp = 0;
            const before = this.mult();
            this.chain++;
            this.chainTime = CHAIN_FRAMES;
            this.kills++;
            this.addScore(e.points, e.x, e.y);
            if (this.mult() > before) {
                this.bestMult = Math.max(this.bestMult, this.mult());
                this.popup(this.ship.x, this.ship.y - 46, `×${this.mult()}!`, '#ffd54f', 26);
                sfx.multUp();
            }
            this.addCharge(e.size > 40 ? 4 : 2.6);
            this.burst(e.x, e.y, 6, ['#ffffff', e.color, '#ffb03c'], { speed: 5 });
            if (!e.boss) this.shatter(this.enemyModel(e), e.x, e.y, 0, this.enemyUnit(e), e.size > 40 ? 34 : 20);
            this.flare(e.x, e.y, 0, e.boss ? '#ffffff' : '#ffb347', e.size * 1.7);
            this.ring(e.x, e.y, e.color, e.size * 1.2, 4);
            sfx.kill(this.chain);
            if (e.boss) return this.bossDown(e);
            fx.shake(e.size > 40 ? 3 : 1.5);
            if (Math.random() < 0.05) this.drop(e.x, e.y);
            else if (Math.random() < 0.16) this.drop(e.x, e.y, 'score');
            this.groupDone(e, true);
        },

        clearBullets(gems) {
            for (const b of this.bullets) {
                this.burst(b.x, b.y, 2, '#ff9ee4', { speed: 2, life: 16 });
                if (gems) this.score += 10;
            }
            this.bullets = [];
        },

        hitShip() {
            if (this.safe > 0 || this.ship.roll > 0 || this.state !== 'playing') return;
            if (this.shield > 0) {
                this.shield = Math.max(1, this.shield - 90);
                this.safe = 20;
                this.ring(this.ship.x, this.ship.y, '#5cb8ff', 60, 5);
                sound.tone(700, 0.12, 'triangle', 0.12, { to: 300 });
                return;
            }
            this.hp--;
            this.chain = 0;
            this.safe = 95 * (this.hero.safe || 1);
            this.shatter(Models.ship(this.hero.id), this.ship.x, this.ship.y, this.ship.h, 1.5, 14);
            // Give the player room to recover
            this.bullets = this.bullets.filter(b => Math.hypot(b.x - this.ship.x, b.y - this.ship.y) > 170);
            this.ring(this.ship.x, this.ship.y, '#ff5252', 170, 8);
            this.burst(this.ship.x, this.ship.y, 22, ['#fff', '#ff5252', '#ffb03c'], { speed: 6 });
            fx.shake(12);
            fx.flash('#ff2020', 0.35);
            Arcade.freeze(5);
            Arcade.buzz(90);
            sfx.hurt();
            if (this.hp <= 0) this.die();
        },

        die() {
            this.state = 'dying';
            this.shatter(Models.ship(this.hero.id), this.ship.x, this.ship.y, this.ship.h, 1.5, 90, { speed: 2 });
            this.flare(this.ship.x, this.ship.y, this.ship.h, '#ffb347', 160);
            sound.playSong(null);
            for (let i = 0; i < 5; i++) Arcade.after(1 + i * 9, () => {
                this.burst(this.ship.x + rand(-20, 20), this.ship.y + rand(-20, 20), 22, ['#fff', '#ffb03c', '#ff5252', '#38e8ff'], { speed: 7, life: 50 });
                this.ring(this.ship.x, this.ship.y, '#ffb03c', 60 + i * 30, 6);
                sound.noise(0.4, 0.25, { freq: 1500, to: 80 });
            });
            Arcade.after(95, () => {
                this.state = 'over';
                const news = CHARACTERS.filter(c => !isUnlocked(c) && this.score >= c.cost);
                Arcade.showGameOver({
                    score: this.score,
                    key: 'spaceShooterHighScore',
                    stats: [['Kills', this.kills], ['Bosses', this.bossKills], ['Best chain', `×${this.bestMult}`]],
                    note: news.length ? `Unlocked: ${news.map(c => c.name).join(', ')}` : `You reached sector ${this.sector}`
                });
                if (news.length) saveUnlocks(news);
                document.getElementById('gameover-screen').insertBefore(picker, document.getElementById('restart-btn'));
                buildPicker();
            });
        },

        // ---------- Pickups ----------
        drop(x, y, kind) {
            if (!kind) {
                const bag = ['weapon', 'weapon', 'weapon', 'weapon', 'shield', 'bomb', 'score'];
                if (this.hp < this.maxHp) bag.push('health', 'health');
                if (this.maxHp < 8 && Math.random() < 0.4) bag.push('maxhealth');
                kind = pick(bag);
            }
            const weapon = kind === 'weapon' ? pick(SPECIALS) : null;
            this.drops.push({ kind, weapon, x: clamp(x, 26, this.W - 26), y: Math.max(20, y), t: 0 });
        },

        equip(id, quiet) {
            const w = WEAPONS[id];
            if (this.weapon === id) this.power = Math.min(3, this.power + 1);
            else this.power = 1;
            this.weapon = id;
            this.ammo = w.ammo;
            if (!quiet) this.popup(this.ship.x, this.ship.y - 40, `${w.name.toUpperCase()}${this.power > 1 ? ' LV' + this.power : ''}!`, '#ffd54f', 20);
        },

        collect(d) {
            const p = POWERUPS[d.kind];
            this.ring(this.ship.x, this.ship.y, p.color, 50, 4);
            if (d.kind === 'score') {
                this.addCharge(3);
                this.addScore(100, d.x, d.y - 20);
                sfx.gem();
                return;
            }
            sfx.pickup();
            Arcade.buzz(20);
            if (p.text) this.popup(this.ship.x, this.ship.y - 40, p.text, p.color, 20);
            if (d.kind === 'weapon') this.equip(d.weapon);
            if (d.kind === 'health') this.hp = Math.min(this.maxHp, this.hp + 1);
            if (d.kind === 'maxhealth') { this.maxHp++; this.hp++; }
            if (d.kind === 'shield') this.shield = SHIELD_FRAMES;
            if (d.kind === 'bomb') this.bomb();
        },

        bomb() {
            this.scare = 34;
            fx.shake(18);
            fx.flash('#ff7a1a', 0.7);
            sfx.boom();
            Arcade.buzz([120, 40, 200]);
            this.clearBullets(true);
            this.beams = [];
            for (const e of [...this.enemies]) {
                if (e.boss) this.hurt(e, 25 + e.max * 0.12);
                else this.kill(e);
            }
        },

        // ---------- Update ----------
        clampShip() {
            this.ship.x = clamp(this.ship.x, 22, this.W - 22);
            this.ship.y = clamp(this.ship.y, this.H * 0.22, this.H - (this.wide ? 78 : 60));
        },

        // Screen-space movement in CSS pixels
        moveShip(sx, sy) {
            const s = this.ship, z = this.scale * this.eye.zoom;
            const dx = sx / z;
            s.x += dx;
            if (this.run) {
                s.h = clamp(s.h - sy / z, -95, 125);
                s.lift = clamp(s.lift - sy / z * 0.03, -0.5, 0.5);
            } else {
                // The lane looks shorter from low down, so the same drag goes further along it
                s.y += sy / z * Math.min(1.7, 1 / Math.max(0.35, this.cam.sin));
                s.lift = clamp(s.lift - sy / z * 0.012, -0.25, 0.25);
            }
            s.tilt = clamp(s.tilt + dx * 0.05, -0.85, 0.85);
            this.clampShip();
        },

        // Spin out of trouble: nothing can hit you, and bullets bounce back
        barrelRoll() {
            const s = this.ship;
            if (this.state !== 'playing' || s.roll > 0 || this.rollCool > 0) return;
            s.roll = ROLL_FRAMES;
            s.spin = s.tilt < -0.02 ? -1 : 1;
            this.rollCool = ROLL_COOLDOWN;
            sfx.roll();
            Arcade.buzz(15);
        },

        addCharge(n) {
            if (this.overdrive > 0 || this.state !== 'playing') return;
            this.charge = Math.min(100, this.charge + n);
        },

        startOverdrive() {
            this.charge = 0;
            this.overdrive = OVERDRIVE_FRAMES;
            this.safe = Math.max(this.safe, 70);
            this.chainTime = CHAIN_FRAMES;
            fx.say('OVERDRIVE', '#ffb03c', 'Double fire rate', 70);
            fx.flash('#ffb03c', 0.3);
            this.ring(this.ship.x, this.ship.y, '#ffb03c', 260, 9);
            for (const b of this.bullets) if (Math.hypot(b.x - this.ship.x, b.y - this.ship.y) < 200) { b.dead = true; this.burst(b.x, b.y, 2, '#ff9ee4', { speed: 2, life: 16 }); }
            sfx.overdrive();
            Arcade.buzz([30, 30, 60]);
        },

        update() {
            this.time++;
            const s = this.ship;
            let pace = this.warp > 0 ? 1 + this.warp-- * 0.05 : 1;
            if (this.launch > 0) { this.launch--; pace = 4; }
            if (this.overdrive > 0) pace = Math.max(pace, 2.2);
            if (this.run) pace = 3.2;
            this.pace = lerp(this.pace || 1, pace, 0.06);
            this.scrollWorld(this.pace * 4.5);
            this.updateEffects();
            if (this.state === 'menu' || this.state === 'over') {
                s.x = this.W / 2 + Math.sin(this.time * 0.012) * this.W * 0.25;
                s.tilt = Math.cos(this.time * 0.012) * 0.35;
                this.moveCamera();
                return;
            }
            if (this.scare > 0) this.scare--;

            if (this.state === 'playing') {
                this.updateShip();
                if (this.run) this.updateRun();
                else this.updateWaves();
            }
            this.updateShots();
            this.updateEnemies();
            this.updateBullets();
            this.updateDrops();
            this.updateHUD();
            this.moveCamera();
        },

        // ---------- Warp run: rings and rocks from right behind the ship ----------
        startRun(done) {
            this.run = { t: 0, done, passed: 0, total: 0, streak: 0, next: 60, hits: 0, seed: rand(0, 100) };
            this.runs++;
            this.bullets = [];
            this.beams = [];
            this.waveTime = 0;
            this.safe = Math.max(this.safe, 60);
            fx.say('WARP RUN', '#ffd54f', this.runs === 1 ? 'Drag up and down too! Fly through the rings' : 'Fly through the rings', 120);
            sfx.whoosh();
            sound.tempo = 1.2;
        },

        updateRun() {
            const r = this.run, s = this.ship;
            r.t++;
            s.y = lerp(s.y, this.H * 0.82, 0.08);
            const speed = 15 + Math.min(7, this.sector * 1.2);
            const W = this.W;
            // Rings follow a winding path; rocks fill the space around it
            const path = t => ({
                x: W / 2 + (Math.sin(t * 0.017 + r.seed) * 0.62 + Math.sin(t * 0.031 + r.seed * 2) * 0.3) * (Math.min(W, 460) / 2 - 50),
                h: 15 + Math.sin(t * 0.023 + r.seed * 3) * 78
            });
            if (r.t < RUN_FRAMES && r.t > 20) {
                if (--r.next <= 0) {
                    r.next = 42;
                    r.total++;
                    this.objects.push({ kind: 'ring', ...path(r.t), y: FAR, r: 50, t: 0 });
                }
                if (r.t % Math.max(9, 17 - this.sector * 2) === 0 && r.t > 80) {
                    const p = path(r.t);
                    let x = rand(-40, W + 40), h = rand(-100, 130);
                    // Most keep clear of the rings; some have to be shot or dodged
                    if (Math.random() < 0.8 && Math.hypot(x - p.x, h - p.h) < 118) { x += x < p.x ? -110 : 110; }
                    const size = rand(50, 105);
                    this.objects.push({ kind: 'rock', x, h, y: FAR, r: size * 0.4, size, hp: size / 9, t: rand(0, 100), v: pick([0, 1, 2]), ax: rand(-0.04, 0.04), ay: rand(-0.04, 0.04) });
                }
                if (r.t % 21 === 0) { const p = path(r.t); this.objects.push({ kind: 'gem', ...p, y: FAR, r: 34, t: 0 }); }
                if (r.t % 130 === 0) {
                    const p = path(r.t);
                    this.objects.push({ kind: 'pylon', x: p.x + (p.x > W / 2 ? -1 : 1) * rand(110, 170), h: GROUND + 190, y: FAR, r: 24, t: 0 });
                }
            }
            for (const o of this.objects) {
                o.y += speed;
                o.t++;
                if (o.flash > 0) o.flash--;
                if (o.passed || o.y < s.y || o.dead) continue;
                o.passed = true;
                // It is passing the ship now
                const d = o.kind === 'pylon' ? Math.abs(o.x - s.x) : Math.hypot(o.x - s.x, o.h - s.h);
                if (o.kind === 'ring') {
                    if (d < o.r + 6) {
                        o.got = true;
                        r.passed++;
                        r.streak++;
                        this.chain += 2;
                        this.chainTime = CHAIN_FRAMES;
                        this.bestMult = Math.max(this.bestMult, this.mult());
                        this.addCharge(5);
                        this.addScore(50 + r.streak * 10, s.x, s.y - 10);
                        this.ring(o.x, s.y, '#ffd54f', 90, 7, o.h);
                        this.flare(o.x, s.y, o.h, '#ff9a2a', 62);
                        sfx.gate(r.streak);
                        Arcade.buzz(12);
                    } else r.streak = 0;
                } else if (o.kind === 'gem') {
                    if (d < o.r + 10) { o.dead = true; this.addScore(50); sfx.gem(); this.burst(o.x, s.y, 5, '#8ff6ff', { h: o.h }); }
                } else if (d < o.r + this.shipR() * 0.8) {
                    if (s.roll <= 0) r.hits++;
                    this.hitShip();
                    if (o.kind === 'rock') this.breakRock(o);
                } else if (d < o.r + 42) {
                    this.addCharge(3);
                    this.addScore(30);
                    this.popup(s.x, s.y, 'CLOSE!', '#8dff9a', 15);
                    sfx.graze();
                }
            }
            this.objects = this.objects.filter(o => !o.dead && o.y < this.H + 220);
            if (r.t > RUN_FRAMES && !this.objects.length) this.endRun();
        },

        breakRock(o) {
            o.dead = true;
            this.shatter(Models.enemy(`rock${o.v}`), o.x, o.y, o.h, o.size / 20, 30, { speed: 1.6, vy: 6 });
            this.flare(o.x, o.y, o.h, '#ffb347', o.size * 1.4);
            sfx.kill(this.chain);
        },

        endRun() {
            const r = this.run;
            this.run = null;
            this.safe = Math.max(this.safe, 70);
            this.waveGap = 70;
            this.waveCam = 'tilt';
            this.warp = Math.max(this.warp, 20);
            sound.tempo = 1;
            const perfect = r.passed === r.total;
            const bonus = perfect ? 2000 : r.passed * 60;
            this.score += bonus;
            fx.say(perfect ? 'PERFECT RUN!' : 'RUN COMPLETE', perfect ? '#ffd54f' : '#38e8ff', `${r.passed} of ${r.total} rings  +${bonus.toLocaleString()}`, 100);
            if (r.passed > r.total * 0.6) this.drop(this.W / 2, 80, 'weapon');
            if (perfect || !r.hits) this.drop(this.W / 2 + 60, 80, this.hp < this.maxHp ? 'health' : 'shield');
            sound.arp([523, 659, 784, 1047], 0.08, 0.2, 'triangle', 0.13);
            if (r.done) r.done();
        },

        updateShip() {
            const s = this.ship;
            const kx = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
            const ky = (keys.down ? 1 : 0) - (keys.up ? 1 : 0);
            if (kx || ky) {
                const v = KEY_SPEED * this.scale / (kx && ky ? Math.SQRT2 : 1);
                this.moveShip(kx * v, ky * v);
            }
            s.tilt *= 0.88;
            s.lift *= 0.9;
            if (!this.run) s.h = lerp(s.h, 0, 0.06);
            if (s.roll > 0) {
                s.roll--;
                this.moveShip(s.spin * 1.6 * this.scale, 0);
            } else if (this.rollCool > 0) this.rollCool--;
            if (this.overdrive > 0) {
                this.chainTime = CHAIN_FRAMES;
                if (--this.overdrive === 0) this.safe = Math.max(this.safe, 50);
            } else if (this.charge >= 100 && !this.run && this.warp <= 0 && this.enemies.length) this.startOverdrive();
            if (this.safe > 0) this.safe--;
            if (this.shield > 0) this.shield--;
            if (this.chain > 0 && this.enemies.length && --this.chainTime <= 0) this.chain = 0;

            if (--this.cool <= 0) {
                const w = WEAPONS[this.weapon];
                this.cool = w.rate * (this.hero.rate || 1) * (this.overdrive > 0 ? 0.5 : 1);
                w.fire(this, s.x, s.y - 20, this.damage() * (1 + (this.power - 1) * 0.35) * (this.weapon === 'basic' ? 1 : 1 + (this.gun - 1) * 0.3));
                sfx.shoot(this.weapon);
                if (this.weapon !== 'basic' && this.overdrive <= 0 && --this.ammo <= 0) { this.weapon = 'basic'; this.power = 1; }
            }
        },

        updateWaves() {
            if (this.boss || this.leaving || this.warp > 0) return;
            this.waveTime++;
            if (this.group && this.group.left > 0) {
                if (this.waveTime < 430 || this.wavesLeft === 0) return;
                this.waveGap = 0; // slow players get the next wave anyway
            }
            if (--this.waveGap > 0) return;
            if (this.wavesLeft === this.runAt && !this.enemies.length) {
                this.runAt = -1;
                this.startRun();
            } else if (this.wavesLeft === this.runAt) {
                return; // let the last wave leave first
            } else if (this.wavesLeft > 0) {
                this.nextWave();
            } else if (!this.enemies.length && !this.bossDue) {
                this.bossDue = true;
                Arcade.after(50, () => { this.bossDue = false; this.group = null; this.startBoss(); });
            }
        },

        updateShots() {
            for (const s of this.shots) {
                if (s.home) {
                    let best = null, bd = 420;
                    for (const e of this.enemies) {
                        const d = Math.hypot(e.x - s.x, e.y - s.y);
                        if (e.y > 0 && d < bd) { bd = d; best = e; }
                    }
                    if (best) {
                        const v = Math.min(13, Math.hypot(s.vx, s.vy) + 0.2);
                        const nx = s.vx + (best.x - s.x) / bd * 2.2, ny = s.vy + (best.y - s.y) / bd * 2.2;
                        const n = Math.hypot(nx, ny) || 1;
                        s.vx = nx / n * v;
                        s.vy = ny / n * v;
                    }
                }
                s.x += s.vx * (this.run ? 2 : 1);
                s.y += s.vy * (this.run ? 2.6 : 1);
                s.life--;
                for (const o of this.objects) {
                    if (o.kind !== 'rock' || o.dead || s.life <= 0) continue;
                    if (Math.abs(o.y - s.y) > 45 || Math.hypot(o.x - s.x, o.h - s.h) > o.r + s.r + 8) continue;
                    if (!s.pierce) s.life = 0;
                    o.hp -= s.dmg;
                    o.flash = 3;
                    this.burst(s.x, s.y, 2, s.color, { speed: 4, life: 10, size: 2, h: s.h });
                    if (o.hp <= 0) { this.breakRock(o); this.addScore(50, o.x, o.y); this.addCharge(1.5); }
                }
                for (const e of [...this.enemies]) {
                    if (s.life <= 0) break;
                    if (e.y < -10 || e.t < 24 || Math.abs(e.y - s.y) > e.r + s.r + Math.abs(s.vy) / 2 || Math.abs(e.x - s.x) > e.r + s.r) continue;
                    if (s.pierce) {
                        if (!s.hit) s.hit = new Set();
                        if (s.hit.has(e)) continue;
                        s.hit.add(e);
                    } else {
                        s.life = 0;
                    }
                    this.burst(s.x, s.y, 2, s.color, { speed: 3, life: 12, size: 2 });
                    this.hurt(e, s.dmg);
                    if (s.splash) {
                        this.ring(s.x, s.y, s.color, s.splash, 6);
                        for (const o of [...this.enemies]) if (o !== e && Math.hypot(o.x - s.x, o.y - s.y) < s.splash) this.hurt(o, s.dmg * 0.6);
                    }
                }
            }
            this.shots = this.shots.filter(s => s.life > 0 && s.y > (this.run ? FAR : -500) && s.y < this.H + 40 && s.x > -90 && s.x < this.W + 90);
        },

        updateEnemies() {
            const ship = this.ship;
            for (const e of [...this.enemies]) {
                e.t++;
                if (e.flash > 0) e.flash--;
                if (e.boss) this.updateBoss(e);
                else this.moveEnemy(e);
                if (e.hp <= 0) continue;
                const gone = e.y > this.H + 50 || (e.move === 'sweep' && (e.dir > 0 ? e.x > this.W + 260 : e.x < -260));
                if (gone) {
                    this.enemies.splice(this.enemies.indexOf(e), 1);
                    this.groupDone(e, false);
                    continue;
                }
                if (this.state === 'playing' && Math.hypot(e.x - ship.x, e.y - ship.y) < e.r * 0.85 + this.shipR()) {
                    const shielded = this.shield > 0;
                    this.hitShip();
                    if (!e.boss) { if (shielded || this.safe > 0) this.hurt(e, 20); }
                }
            }
        },

        shipR() { return this.hero.r || 9; },

        moveEnemy(e) {
            const s = this.sector;
            const speed = e.speed * Math.min(1.5, 1 + (s - 1) * 0.06);
            if (e.move === 'sine') {
                e.y += speed;
                e.x = clamp(e.x0 + Math.sin(e.t * 0.045 + e.phase) * e.amp, 20, this.W - 20);
            } else if (e.move === 'sweep') {
                e.x += e.dir * speed * (e.dir * (e.x - this.W / 2) > this.W / 2 ? 2.4 : 1);
                e.y += Math.sin(e.t * 0.05) * 1.6;
            } else if (e.move === 'dive') {
                if (e.vx === undefined) {
                    e.y += speed;
                    e.x += Math.sin(e.t * 0.2) * 1.5;
                    if (e.y > this.H * 0.24) {
                        const a = this.aim(e);
                        e.vx = Math.sin(a) * 5.4;
                        e.vy = Math.max(3.4, -Math.cos(a) * 5.4);
                    }
                } else {
                    e.x += e.vx;
                    e.y += e.vy;
                    e.vx *= 0.99;
                }
            } else if (e.move === 'station') {
                if (e.t < 420) {
                    e.y = lerp(e.y, e.stop, 0.045);
                    e.x = clamp(e.x0 + Math.sin(e.t * 0.02) * 45, 24, this.W - 24);
                } else e.y += speed * 1.6;
            } else {
                e.y += speed;
                e.x += e.drift;
            }

            if (e.y < 20 || e.y > this.H * 0.62 || this.state !== 'playing') return;
            if (e.type === 'invader' && e.t % 90 === 45 && Math.random() < 0.24 + s * 0.05) this.enemyShot(e.x, e.y, this.aim(e), 3);
            if (e.type === 'robot') {
                const k = e.t % 130;
                if (k >= 60 && k <= 60 + 12 * Math.min(3, 1 + s) && k % 12 === 0) this.enemyShot(e.x, e.y + 14, this.aim(e), 3.6);
            }
            if (e.type === 'squid' && e.t % 120 === 80) {
                for (let i = 0; i < 10; i++) this.enemyShot(e.x, e.y, (i + e.t % 3 / 3) / 10 * TAU, 2.5);
            }
        },

        updateBullets() {
            const ship = this.ship;
            for (const b of this.bullets) {
                b.x += b.vx;
                b.y += b.vy;
                if (this.state === 'playing' && Math.hypot(b.x - ship.x, b.y - ship.y) < b.r + this.shipR() - 2) {
                    if (ship.roll <= 0) { b.dead = true; this.hitShip(); }
                }
                if (this.state !== 'playing' || b.dead) continue;
                const d = Math.hypot(b.x - ship.x, b.y - ship.y);
                if (ship.roll > 0 && d < 52) {
                    b.dead = true;
                    shot(this, b.x, b.y, rand(-0.4, 0.4), 12, { dmg: this.damage() * 3, color: '#ff9ee4', home: true, r: 8, width: 5, h: 0 });
                    this.addCharge(1.5);
                    this.addScore(20);
                    this.burst(b.x, b.y, 3, '#ff9ee4', { speed: 3, life: 14 });
                    sfx.deflect();
                } else if (!b.grazed && d < GRAZE && this.safe <= 0) {
                    b.grazed = true;
                    this.addCharge(2);
                    this.addScore(10);
                    this.burst((b.x + ship.x) / 2, (b.y + ship.y) / 2, 3, '#ffffff', { speed: 3, life: 12, size: 2 });
                    sfx.graze();
                }
            }
            this.bullets = this.bullets.filter(b => !b.dead && b.x > -20 && b.x < this.W + 20 && b.y > -240 && b.y < this.H + 40);
            for (const m of this.beams) {
                m.t++;
                if (m.t > 55 && m.t < 90 && Math.abs(m.x - ship.x) < m.width / 2 + this.shipR() - 3) this.hitShip();
            }
            this.beams = this.beams.filter(m => m.t < 98);
        },

        updateDrops() {
            const s = this.ship;
            const reach = this.hero.magnet ? 210 : 80;
            this.drops = this.drops.filter(d => {
                d.t++;
                d.y += d.kind === 'score' ? 2.6 : 1.9;
                const dist = Math.hypot(d.x - s.x, d.y - s.y) || 1;
                if (dist < reach && this.state === 'playing') {
                    d.x += (s.x - d.x) / dist * 6;
                    d.y += (s.y - d.y) / dist * 6;
                }
                if (dist < 34 && this.state === 'playing') { this.collect(d); return false; }
                return d.y < this.H + 30;
            });
        },

        updateHUD() {
            const set = (id, text) => {
                const el = document.getElementById(id);
                if (el.textContent !== text) el.textContent = text;
            };
            set('score', this.score.toLocaleString());
            set('combo', this.mult() > 1 ? `×${this.mult()}` : '');
const hp = Math.max(0, this.hp), hearts = `${hp}/${this.maxHp}`;
            if (this.hearts !== hearts) {
                this.hearts = hearts;
                const el = document.getElementById('health');
                el.setAttribute('aria-label', `${hp} of ${this.maxHp} hearts`);
                el.replaceChildren(...Array.from({ length: this.maxHp }, (_, i) => {
                    const h = document.createElement('i');
                    h.className = i < hp ? 'heart' : 'heart empty';
                    return h;
                }));
            }
        },

        // ---------- The surface below ----------
        makeWorld() {
            const set = this.theme().set;
            this.props = Array.from({ length: 42 }, (_, i) => this.placeProp({ y: lerp(-2400, this.H + 100, i / 42) }, set));
            this.streaks = Array.from({ length: 34 }, () => ({ x: rand(-500, this.W + 500), y: rand(-1800, this.H), h: rand(-150, 260), z: rand(0.6, 1.4) }));
            if (!this.stars) this.stars = Array.from({ length: 90 }, () => ({ x: rand(-0.3, 1.3), y: Math.random(), z: rand(0.3, 1) }));
        },

        placeProp(p, set) {
            // Low under the lane so nothing hides the fight, taller to the sides
            const side = Math.random() < 0.5 ? -1 : 1;
            const out = Math.random() < 0.3 ? rand(0, 0.5) : rand(0.62, 1.75);
            p.x = this.W / 2 + side * out * Math.max(this.W, 480);
            p.unit = rand(5.5, 8);
            p.tall = out < 0.6 ? rand(0.5, 0.75) : rand(0.8, 1.7);
            p.model = Models.scenery(set, Math.floor(rand(0, 3)));
            p.yaw = pick([0, 1, 2, 3]) * Math.PI / 2;
            return p;
        },

        scrollWorld(v) {
            const set = this.theme().set;
            this.scroll = ((this.scroll || 0) + v) % 1200;
            for (const p of this.props) {
                p.y += v;
                if (p.y > this.H + 260) { p.y -= 2700; this.placeProp(p, set); }
            }
            for (const s of this.streaks) {
                s.y += v * 2.2 * s.z;
                if (s.y > this.H + 100) { s.y -= 2000; s.x = rand(-500, this.W + 500); }
            }
        },

        paintSky() {
            const t = this.theme();
            const c = Voxel.canvas(this.w / 2 + 40, this.h / 2);
            const g = c.getContext('2d');
            const sky = g.createLinearGradient(0, 0, 0, c.height);
            sky.addColorStop(0, t.sky[0]);
            sky.addColorStop(1, t.sky[1]);
            g.fillStyle = sky;
            g.fillRect(0, 0, c.width, c.height);
            for (const s of this.stars) {
                g.globalAlpha = s.z * 0.9;
                g.fillStyle = t.star;
                const d = s.z * 1.1;
                g.fillRect(s.x * c.width, s.y * c.height, d, d);
            }
            g.globalAlpha = 1;
            // A banded planet sitting on the horizon
            const r = Math.min(c.width, c.height) * 0.3, x = c.width * 0.68, y = c.height - r * 0.45;
            const p = g.createLinearGradient(0, y - r, 0, y + r * 0.6);
            p.addColorStop(0, t.planet);
            p.addColorStop(1, t.sky[1]);
            g.fillStyle = p;
            for (let i = 0; i < 9; i++) {
                const top = y - r + i * r * 0.2;
                g.save();
                g.beginPath();
                g.rect(x - r, top, r * 2, r * (0.2 - i * 0.014));
                g.clip();
                g.beginPath();
                g.arc(x, y, r, 0, TAU);
                g.fill();
                g.restore();
            }
            this.sky = c;
        },

        drawWorld(ctx) {
            const { w, h, cam } = this, t = this.theme();
            const hz = cam.horizon();
            const far = cam.project(this.W / 2, -3600, GROUND).y;
            // Turning the camera tilts the horizon, so cover well past the edges
            ctx.save();
            ctx.translate(w / 2, h / 2);
            ctx.rotate(Math.atan2(cam.rs, cam.rc));
            ctx.translate(-w / 2, -h / 2);
            if (hz > -60) {
                const sh = Math.max(h * 0.55, hz + 60);
                ctx.drawImage(this.sky, -40 - (this.eye.x - this.W / 2) * 0.12, hz - sh, w + 80, sh + 2);
            }
            const top = Math.max(hz, -60);
            const g = ctx.createLinearGradient(0, top, 0, Math.max(top + h * 0.2, h * 0.8));
            g.addColorStop(0, t.sky[1]);
            g.addColorStop(0.45, Arcade.mix(t.sky[1], t.ground, 0.75));
            g.addColorStop(1, t.ground);
            ctx.fillStyle = g;
            ctx.fillRect(-60, top, w + 120, h - top + 60);
            ctx.restore();

            // Grid
            const line = ctx.createLinearGradient(0, Math.max(far, -40), 0, h);
            line.addColorStop(0, t.line + '00');
            line.addColorStop(0.25, t.line + '40');
            line.addColorStop(1, t.line + '88');
            ctx.strokeStyle = line;
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            const x0 = this.W / 2 - 1500, x1 = this.W / 2 + 1500, step = 150;
            const near = Math.min(this.H + 500, cam.y - 40 / Math.max(0.2, cam.cos));
            for (let y = near - ((near - this.scroll) % step + step) % step; y > -3000; y -= step) {
                const a = cam.project(x0, y, GROUND), b = cam.project(x1, y, GROUND);
                if (!a.s || !b.s) continue;
                ctx.moveTo(a.x, a.y);
                ctx.lineTo(b.x, b.y);
            }
            for (let x = x0; x <= x1; x += step) {
                let y = near, a = cam.project(x, y, GROUND);
                while (!a.s && y > 0) { y -= 60; a = cam.project(x, y, GROUND); }
                const b = cam.project(x, -3400, GROUND);
                if (!a.s || !b.s) continue;
                ctx.moveTo(a.x, a.y);
                ctx.lineTo(b.x, b.y);
            }
            ctx.stroke();

            const props = [...this.props].sort((a, b) => a.y - b.y);
            for (let i = 0; i < props.length; i++) {
                const p = props[i];
                if (Voxel.quality < 1 && i % 2) continue;
                // Rise out of the haze as they come
                const grow = Arcade.clamp((p.y + 2420) / 500, 0.05, 1) * p.tall;
                Voxel.draw(ctx, cam, p.model, p.x, p.y, GROUND + p.model.dim[2] * p.unit * grow / 2, p.unit, { yaw: p.yaw, tall: grow });
            }
            // Haze keeps the far end, and whatever is under the lane, behind the action
            const hy = Math.max(hz, -h * 0.3);
            const haze = ctx.createLinearGradient(0, hy - 4, 0, hy + h * 0.42);
            haze.addColorStop(0, t.sky[1]);
            haze.addColorStop(1, t.sky[1] + '00');
            ctx.fillStyle = haze;
            ctx.globalAlpha = 0.9;
            ctx.fillRect(-30, hy - 4, w + 60, h * 0.42 + 4);
            ctx.globalAlpha = 0.4;
            ctx.fillStyle = t.ground;
            ctx.fillRect(-30, hy, w + 60, h - hy + 30);
            ctx.globalAlpha = 1;

            // Speed streaks
            const tail = 14 + this.pace * this.pace * 11;
            ctx.strokeStyle = t.star;
            ctx.lineCap = 'round';
            for (const s of this.streaks) {
                const a = cam.project(s.x, s.y, s.h), b = cam.project(s.x, s.y - tail * s.z, s.h);
                if (!a.s || !b.s || a.s > this.scale * 5) continue;
                ctx.globalAlpha = Math.min(0.5, 0.1 + this.pace * 0.09);
                ctx.lineWidth = Math.min(3, a.s * 1.3);
                ctx.beginPath();
                ctx.moveTo(a.x, a.y);
                ctx.lineTo(b.x, b.y);
                ctx.stroke();
            }
            ctx.globalAlpha = 1;
        },

        // ---------- Drawing ----------
        draw(ctx) {
            this.measure();
            this.drawWorld(ctx);
            const { cam } = this;
            if (this.state !== 'menu' && this.state !== 'over') {
                this.drawShadows(ctx);
                for (const m of this.beams) this.drawBeam(ctx, m);

                // Everything on the lane, far to near
                const alive = this.state === 'playing';
                const list = [
                    ...this.drops.map(o => [o.y, this.drawDrop, o]),
                    ...this.enemies.map(o => [o.y, this.drawEnemy, o]),
                    ...this.objects.map(o => [o.y, this.drawObject, o])
                ];
                if (alive) list.push([this.ship.y, this.drawShip, this.ship]);
                list.sort((a, b) => a[0] - b[0]);
                if (this.run && alive) this.drawSights(ctx);
                for (const s of this.shots) this.drawShot(ctx, s);
                for (const [, fn, o] of list) fn.call(this, ctx, o);
            }
            this.drawEffects(ctx);

            // Enemy bullets last so they are never hidden
            if (this.bullets.length) {
                ctx.globalCompositeOperation = 'lighter';
                for (const b of this.bullets) {
                    const p = cam.project(b.x, b.y, 0);
                    b.p = p;
                    p.r = Math.max(3.2, b.r * p.s);
                    if (p.s) Voxel.glow(ctx, '#ff2f7d', p.x, p.y, p.r * 3.4, 0.7);
                }
                ctx.globalAlpha = 1;
                ctx.globalCompositeOperation = 'source-over';
                for (const [color, k] of [['#ff2f7d', 1.4], ['#ffe3ee', 0.85]]) {
                    ctx.fillStyle = color;
                    ctx.beginPath();
                    for (const { p } of this.bullets) {
                        if (!p.s) continue;
                        ctx.moveTo(p.x + p.r * k, p.y);
                        ctx.arc(p.x, p.y, p.r * k, 0, TAU);
                    }
                    ctx.fill();
                }
            }
            fx.draw(ctx);
            if (this.state === 'playing') this.drawStatus(ctx);
            if (this.scare > 0) this.drawScare(ctx);
        },

        // Drops detail on devices that can't keep up
        measure() {
            const now = performance.now(), dt = now - (this.lastDraw || now);
            this.lastDraw = now;
            if (dt <= 0 || dt > 120) return;
            this.frameTime = lerp(this.frameTime || 16, dt, 0.02);
            if (this.measured || this.time < 200) return;
            if (!this.eased && this.frameTime > 24) {
                Voxel.quality = 0.5;
                this.eased = 1;
            } else if (this.eased && ++this.eased > 240) {
                // No faster? Then the display itself is capped (low power mode), so keep the detail
                if (this.frameTime > 29) Voxel.quality = 1;
                this.measured = true;
            }
        },

        drawShadows(ctx) {
            ctx.fillStyle = '#000';
            ctx.globalAlpha = 0.3;
            ctx.beginPath();
            const add = (x, y, r) => {
                const p = this.cam.project(x, y, GROUND + 2);
                if (!p.s || p.s > this.scale * 6) return;
                ctx.moveTo(p.x + r * p.s, p.y);
                ctx.ellipse(p.x, p.y, r * p.s, r * p.s * Math.max(0.12, this.cam.sin), 0, 0, TAU);
            };
            for (const e of this.enemies) if (e.t > 20) add(e.x, e.y, e.size * 0.42);
            for (const o of this.objects) if (o.kind === 'rock') add(o.x, o.y, o.r);
            add(this.ship.x, this.ship.y, 22);
            ctx.fill();
            ctx.globalAlpha = 1;
        },

        // Shows where the ship is heading, for judging height in a warp run
        drawSights(ctx) {
            const s = this.ship;
            ctx.strokeStyle = '#8dff9a';
            for (const [dist, size] of [[420, 24], [950, 30]]) {
                const p = this.cam.project(s.x, s.y - dist, s.h);
                if (!p.s) continue;
                const r = size * p.s;
                ctx.globalAlpha = 0.75;
                ctx.lineWidth = 2;
                ctx.beginPath();
                for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
                    ctx.moveTo(p.x + a * r, p.y + b * r * 0.5);
                    ctx.lineTo(p.x + a * r, p.y + b * r);
                    ctx.lineTo(p.x + a * r * 0.5, p.y + b * r);
                }
                ctx.stroke();
            }
            ctx.globalAlpha = 1;
        },

        drawShot(ctx, s) {
            const { cam } = this, a = cam.project(s.x, s.y, s.h);
            if (!a.s) return;
            if (s.orb) {
                const r = (s.r + Math.sin(this.time * 0.5) * 2) * a.s;
                ctx.globalCompositeOperation = 'lighter';
                Voxel.glow(ctx, s.color, a.x, a.y, r * 3, 0.9);
                ctx.globalCompositeOperation = 'source-over';
                for (const [k, color] of [[1, s.color], [0.55, '#ffffff']]) {
                    ctx.globalAlpha = 0.95;
                    ctx.fillStyle = color;
                    ctx.beginPath();
                    ctx.arc(a.x, a.y, r * k, 0, TAU);
                    ctx.fill();
                }
                ctx.globalAlpha = 1;
                return;
            }
            const long = this.run ? 3 : 0.7;
            const b = cam.project(s.x - s.vx * s.len * long, s.y - s.vy * s.len * long, s.h);
            if (!b.s) return;
            ctx.lineCap = 'round';
            for (const [k, color, alpha] of [[2.4, s.color, 0.28], [1, s.color, 1], [0.4, '#ffffff', 1]]) {
                ctx.globalAlpha = alpha;
                ctx.strokeStyle = color;
                ctx.lineWidth = Math.max(0.8, s.width * k * a.s);
                ctx.beginPath();
                ctx.moveTo(a.x, a.y);
                ctx.lineTo(b.x, b.y);
                ctx.stroke();
            }
            ctx.globalAlpha = 1;
        },

        enemyModel(e) {
            if (e.type === 'invader') return Models.enemy(`invader${Math.floor(e.t / 18) % 2}`);
            if (e.type === 'squid') return Models.enemy(`squid${Math.floor(e.t / 9) % 4}`);
            if (e.type === 'meteor') return Models.enemy(`rock${Math.abs(Math.round(e.spin * 1000)) % 3}`);
            return Models.enemy(e.type);
        },
        enemyUnit(e) { return e.size * 1.4 / { invader: 22, squid: 27, meteor: 19, bat: 22, robot: 24 }[e.type]; },
        bossModel(b) { return Models.boss(b.id); },

        drawEnemy(ctx, e) {
            if (e.boss) return this.drawBoss(ctx, e);
            const { cam } = this;
            // Swoop in from the distance (or from the side) instead of popping up
            const k = Math.max(0, 1 - e.t / 36) ** 2;
            const side = e.move === 'sweep';
            const x = e.x - (side ? e.dir * 420 * k : 0), y = e.y - (side ? 0 : 620 * k), h = e.h + 190 * k;
            const unit = this.enemyUnit(e), flash = e.flash > 2;
            const slide = e.px === undefined ? 0 : clamp((e.x - e.px) * 0.16, -0.7, 0.7);
            e.px = e.x;
            e.lean = lerp(e.lean || 0, slide, 0.12);
            const model = this.enemyModel(e);
            if (e.type === 'meteor') {
                Voxel.draw(ctx, cam, model, x, y, h, unit, { yaw: e.t * e.spin, pitch: e.t * 0.031, roll: e.t * 0.023, flash });
            } else if (e.type === 'bat') {
                const diving = e.vx !== undefined;
                const pitch = this.stand * (diving ? 0.35 : 0.6);
                const flap = diving ? -0.35 + Math.sin(e.t * 0.9) * 0.2 : Math.sin(e.t * 0.42) * 0.85;
                const o = { pitch, flash, yaw: diving ? -clamp(e.vx * 0.12, -0.6, 0.6) : 0 };
                Voxel.draw(ctx, cam, Models.enemy('wing'), x + 3 * unit, y - 3, h, unit, { ...o, roll: flap });
                Voxel.draw(ctx, cam, Models.enemy('wing'), x - 3 * unit, y - 3, h, unit, { ...o, roll: -flap, mirror: true });
                Voxel.draw(ctx, cam, model, x, y, h, unit, o);
            } else {
                const bob = Math.sin(e.t * 0.07 + e.x0) * 0.16;
                Voxel.draw(ctx, cam, model, x, y, h, unit, { pitch: this.stand + bob, roll: e.lean * 1.3 + Math.sin(e.t * 0.05 + e.x0) * 0.28, flash });
            }
            if (e.max > 5 && e.hp < e.max && e.type !== 'meteor') {
                const p = cam.project(x, y, h), w = e.size * 0.8 * p.s, top = p.y - e.size * 0.75 * p.s;
                ctx.fillStyle = 'rgba(0,0,0,0.6)';
                ctx.fillRect(p.x - w / 2, top, w, 4);
                ctx.fillStyle = '#ff5c6c';
                ctx.fillRect(p.x - w / 2, top, w * Math.max(0, e.hp / e.max), 4);
            }
        },

        drawBoss(ctx, b) {
            const { cam } = this;
            const model = this.bossModel(b), unit = b.unit = b.size / 44;
            const rage = b.raged, winding = b.attack === 'charge' && b.k < 45;
            const j = winding || rage ? 1.6 : 0;
            const k = Math.max(0, 1 - b.t / 70) ** 2;
            const x = b.x + rand(-j, j), y = b.y - 700 * k, h = Math.sin(b.t * 0.04) * 8 + 330 * k + rand(-j, j);
            const p = cam.project(x, y, h);
            if (!p.s) return;
            ctx.globalCompositeOperation = 'lighter';
            Voxel.glow(ctx, rage ? '#ff2020' : b.color, p.x, p.y, b.size * (1.05 + Math.sin(this.time * 0.1) * 0.08) * p.s, 0.55);
            ctx.globalCompositeOperation = 'source-over';
            ctx.globalAlpha = 1;

            // Look towards the ship, rear back before a charge and lunge into it
            b.look = lerp(b.look, clamp((this.ship.x - b.x) / 260, -0.75, 0.75), 0.06);
            let pitch = this.stand + Math.sin(b.t * 0.035) * 0.13, roll = b.look + Math.sin(b.t * 0.023) * 0.12, spin = 0;
            if (winding) pitch -= 0.5 * Math.min(1, b.k / 20);
            else if (b.attack === 'charge' && b.k < 85) pitch += 0.35;
            if (b.attack === 'spiral') spin = b.id === 'jester' ? -b.k * 0.052 * 2 : 0;
            if (b.attack === 'spiral' && b.id === 'jester') spin *= Math.min(1, (150 - b.k) / 30);
            const flash = b.flash > 2 && this.time % 12 < 4, o = { pitch, roll, spin, flash };

            if (b.id === 'kraken') {
                // Arms: chains of round segments, waving in three dimensions
                for (let a = 0; a < 6; a++) {
                    const side = a < 3 ? -1 : 1, row = a % 3;
                    for (let i = 1; i < 9; i++) {
                        const wave = Math.sin(b.t * 0.07 - i * 0.55 + a * 1.3) * i * 3.4;
                        const reach = 28 + i * (16 - row * 3.2);
                        const dx = side * (reach * (0.95 - row * 0.28) + (row === 2 ? 4 : 0)), dv = 26 + i * (4 + row * 8) + wave * 0.7;
                        Voxel.draw(ctx, cam, Models.boss('arm'), x + dx, y + dv * Math.cos(this.stand) - 8, h - dv * Math.sin(this.stand) + Math.cos(b.t * 0.05 + i) * 6, (5 - i * 0.33), { pitch, flash });
                    }
                }
            }
            if (b.id === 'eye') {
                // Orbiting shards: half behind the eye, half in front
                const shard = i => {
                    const a = b.t * 0.035 + i * TAU / 6;
                    Voxel.draw(ctx, cam, Models.item('gem'), x + Math.cos(a) * 112, y + Math.sin(a) * 48, h + Math.sin(a) * 32, 2.2, { yaw: a * 2 });
                };
                for (let i = 0; i < 6; i++) if (Math.sin(b.t * 0.035 + i * TAU / 6) < 0) shard(i);
                Voxel.draw(ctx, cam, model, x, y, h, unit * 0.86, { pitch: this.stand + clamp((this.ship.y - b.y) / 1400, 0, 0.4) + Math.sin(b.t * 0.035) * 0.08, roll: b.look * 1.1, flash });
                for (let i = 0; i < 6; i++) if (Math.sin(b.t * 0.035 + i * TAU / 6) >= 0) shard(i);
                return;
            }
            if (b.id === 'skull') {
                const open = b.attack ? 12 + Math.sin(b.t * 0.5) * 6 : 3 + Math.sin(b.t * 0.08) * 2;
                const down = 17.5 * unit + open;
                Voxel.draw(ctx, cam, Models.boss('jaw'), x, y + down * Math.cos(pitch), h - down * Math.sin(pitch), unit, { pitch: pitch - open * 0.02, roll, flash });
            }
            Voxel.draw(ctx, cam, model, x, y, h, unit, o);
        },

        drawBeam(ctx, m) {
            const warn = m.t <= 55, { cam } = this;
            const far = warn || !this.boss ? -400 : this.boss.y;
            const near = Math.min(this.H + 60, cam.y - 60 / Math.max(0.2, cam.cos));
            const strip = (width, color, alpha) => {
                const c = [[-1, far], [1, far], [1, near], [-1, near]].map(([k, y]) => cam.project(m.x + k * width / 2, y, 0));
                if (c.some(p => !p.s)) return;
                ctx.globalAlpha = alpha;
                ctx.fillStyle = color;
                ctx.beginPath();
                for (const p of c) ctx.lineTo(p.x, p.y);
                ctx.fill();
            };
            if (warn) {
                strip(m.width, '#ff3048', 0.16 + 0.12 * Math.sin(m.t * 0.5));
                strip(3, '#ff8090', 0.9);
            } else {
                const k = m.t > 90 ? (98 - m.t) / 8 : Math.min(1, (m.t - 55) / 4);
                ctx.globalCompositeOperation = 'lighter';
                strip(m.width * 1.5 * k, '#ff3048', 0.4);
                strip(m.width * k, '#ff6a7a', 0.9);
                strip(m.width * 0.5 * k, '#ffffff', 1);
                ctx.globalCompositeOperation = 'source-over';
            }
            ctx.globalAlpha = 1;
        },

        drawDrop(ctx, d) {
            const { cam } = this;
            const h = Math.sin(d.t * 0.09) * 5, grow = Math.min(1, d.t / 10);
            const color = POWERUPS[d.kind].color, p = cam.project(d.x, d.y, h);
            if (!p.s) return;
            ctx.globalCompositeOperation = 'lighter';
            Voxel.glow(ctx, color, p.x, p.y, (d.kind === 'score' ? 24 : 44 + Math.sin(d.t * 0.12) * 5) * p.s, 0.55);
            ctx.globalCompositeOperation = 'source-over';
            ctx.globalAlpha = 1;
            if (d.kind === 'score') Voxel.draw(ctx, cam, Models.item('gem'), d.x, d.y, h, 1.7 * grow, { yaw: d.t * 0.09 });
            else Voxel.draw(ctx, cam, Models.coin(d.weapon || d.kind, color), d.x, d.y, h, 2.7 * grow, { pitch: this.stand * 1.1, roll: Math.sin(d.t * 0.06) * 0.75 });
        },

        drawObject(ctx, o) {
            const { cam } = this;
            // Shrink what has gone past, so it can't fill the screen in front of the ship
            const past = o.kind === 'rock' ? clamp(1 - (o.y - this.ship.y) / 200, 0, 1) : 1;
            if (!past) return;
            if (o.kind === 'rock') {
                Voxel.draw(ctx, cam, Models.enemy(`rock${o.v}`), o.x, o.y, o.h, o.size / 18 * past, { yaw: o.t * o.ax, pitch: o.t * o.ay, roll: o.t * 0.02, flash: o.flash > 1 });
            } else if (o.kind === 'gem') {
                Voxel.draw(ctx, cam, Models.item('gem'), o.x, o.y, o.h, 1.9, { yaw: o.t * 0.09 });
            } else if (o.kind === 'pylon') {
                Voxel.draw(ctx, cam, Models.item('pylon'), o.x, o.y, o.h, 5, { tall: 1.9 });
            } else {
                Voxel.draw(ctx, cam, Models.item('ring'), o.x, o.y, o.h, o.r * 2 / 29, { flash: o.got && o.y < this.ship.y + 40 });
            }
        },

        drawShip(ctx) {
            const { cam } = this, s = this.ship;
            const model = Models.ship(this.hero.id), unit = SHIP_SIZE / 34;
            const turning = s.roll > 0 ? s.spin * (1 - s.roll / ROLL_FRAMES) * TAU : 0;
            const roll = s.tilt + turning, pitch = -s.lift * (this.run ? 1 : 0.7);
            const p = cam.project(s.x, s.y, s.h);
            if (!p.s) return;

            // Exhaust: a row of soft lights trailing the engines
            const boost = this.overdrive > 0 || this.run || this.launch > 0;
            ctx.globalCompositeOperation = 'lighter';
            const color = this.overdrive > 0 ? '#ffb03c' : '#4ac8ff', len = boost ? 9 : 6;
            for (let i = 0; i < len; i++) {
                const q = cam.project(s.x - Math.sin(s.tilt) * i * 1.5, s.y + 20 + i * (boost ? 9 : 6), s.h);
                if (q.s) Voxel.glow(ctx, i < 2 ? '#ffffff' : color, q.x, q.y, (15 - i * 1.3) * rand(0.8, 1.15) * q.s, 0.75 - i * 0.07);
            }
            if (this.overdrive > 0) Voxel.glow(ctx, '#ffb03c', p.x, p.y, 62 * p.s, 0.4 + Math.sin(this.time * 0.4) * 0.12);
            ctx.globalAlpha = 1;
            ctx.globalCompositeOperation = 'source-over';

            const blink = this.safe > 0 && this.shield <= 0 && this.overdrive <= 0 && Math.floor(this.time / 4) % 2;
            if (!blink || this.launch > 0) Voxel.draw(ctx, cam, model, s.x, s.y, s.h, unit, { roll, pitch, yaw: s.tilt * 0.25, flash: s.roll > ROLL_FRAMES - 3 });

            if (s.roll > 0) { // a bright ribbon around the roll
                ctx.strokeStyle = '#9af4ff';
                ctx.lineCap = 'round';
                for (let i = 0; i < 2; i++) {
                    const a = Math.PI * i + turning;
                    ctx.globalAlpha = 0.8 * s.roll / ROLL_FRAMES;
                    ctx.lineWidth = 4 * p.s;
                    ctx.beginPath();
                    ctx.ellipse(p.x, p.y, 36 * p.s, 30 * p.s, 0, a - s.spin * 1.7, a, s.spin < 0);
                    ctx.stroke();
                }
                ctx.globalAlpha = 1;
            } else if (!this.run) {
                // The spot that can actually be hit
                ctx.fillStyle = '#ffffff';
                ctx.strokeStyle = '#ff2f7d';
                ctx.lineWidth = 1.5 * p.s;
                ctx.beginPath();
                ctx.arc(p.x, p.y, this.shipR() * 0.36 * p.s, 0, TAU);
                ctx.fill();
                ctx.stroke();
            }
            if (this.shield > 0 && (this.shield > 90 || Math.floor(this.time / 6) % 2)) {
                ctx.globalCompositeOperation = 'lighter';
                Voxel.glow(ctx, '#5cb8ff', p.x, p.y, 58 * p.s, 0.5);
                ctx.globalCompositeOperation = 'source-over';
                ctx.globalAlpha = 1;
                ctx.strokeStyle = '#8fd4ff';
                ctx.lineWidth = 2.5 * p.s;
                ctx.beginPath();
                ctx.arc(p.x, p.y, 38 * p.s, 0, TAU);
                ctx.stroke();
            }
        },

        drawEffects(ctx) {
            const { cam } = this;
            ctx.globalCompositeOperation = 'lighter';
            for (const b of this.bits) {
                const p = cam.project(b.x, b.y, b.h);
                if (p.s) Voxel.glow(ctx, b.color, p.x, p.y, b.r * (1.3 - b.t * 0.5) * p.s, b.t);
            }
            ctx.globalCompositeOperation = 'source-over';
            for (const r of this.rings) {
                const p = cam.project(r.x, r.y, r.h);
                if (!p.s) continue;
                const e = (1 - Math.pow(1 - r.t, 3)) * r.r * p.s;
                ctx.globalAlpha = 1 - r.t;
                ctx.strokeStyle = r.color;
                ctx.lineWidth = (r.width * (1 - r.t) + 0.5) * p.s;
                ctx.beginPath();
                // Flat on the lane, or facing the player in a warp run
                ctx.ellipse(p.x, p.y, e, e * (this.run ? 1 : Math.max(0.2, cam.sin)), 0, 0, TAU);
                ctx.stroke();
            }
            for (const s of this.sparks) {
                const p = cam.project(s.x, s.y, s.h);
                if (!p.s || p.s > this.scale * 8) continue;
                const k = s.life / s.max, d = Math.max(1, s.size * p.s * Math.min(1, k * 1.8));
                ctx.globalAlpha = Math.min(1, k * 2.5);
                ctx.fillStyle = s.color;
                ctx.fillRect(p.x - d / 2, p.y - d / 2, d, d);
            }
            ctx.globalAlpha = 1;
        },

        drawIcon(ctx, icon, x, y, size, color) {
            const key = icon + color;
            this.icons = this.icons || new Map();
            let img = this.icons.get(key);
            if (!img) {
                img = new Image();
                img.src = Models.iconURL(icon, color);
                this.icons.set(key, img);
            }
            ctx.imageSmoothingEnabled = false;
            if (img.complete && img.naturalWidth) ctx.drawImage(img, x - size / 2, y - size / 2, size, size);
            ctx.imageSmoothingEnabled = true;
        },

        drawStatus(ctx) {
            const bar = (x, y, w, h, k, color) => {
                ctx.fillStyle = 'rgba(0,0,0,0.55)';
                ctx.beginPath();
                ctx.roundRect(x, y, w, h, h / 2);
                ctx.fill();
                if (k <= 0) return;
                ctx.fillStyle = color;
                ctx.beginPath();
                ctx.roundRect(x, y, Math.max(h, w * k), h, h / 2);
                ctx.fill();
            };
            const label = (text, x, y, color, align = 'left', size = 13) => {
                ctx.textAlign = align;
                ctx.textBaseline = 'middle';
                ctx.font = `800 ${size}px ${Arcade.FONT}`;
                ctx.lineWidth = 3;
                ctx.lineJoin = 'round';
                ctx.strokeStyle = 'rgba(0,0,0,0.6)';
                ctx.strokeText(text, x, y);
                ctx.fillStyle = color;
                ctx.fillText(text, x, y);
            };
            const b = this.boss;
            if (b) {
                const w = Math.min(this.w - 150, 460), x = (this.w - w) / 2, y = 84;
                label(b.name, this.w / 2, y - 11, '#fff', 'center');
                bar(x, y, w, 9, clamp(b.hp / b.max, 0, 1), b.raged ? '#ff3b3b' : b.color);
            }
            if (this.run) label(`Rings ${this.run.passed}/${this.run.total}`, this.w / 2, 84, '#ffd54f', 'center', 16);
            const y = this.h - 24;
            if (this.weapon !== 'basic') {
                const w = WEAPONS[this.weapon];
                this.drawIcon(ctx, this.weapon, 28, y - 4, 22, '#ffd54f');
                label(`${w.name}${this.power > 1 ? ' LV' + this.power : ''}`, 46, y - 11, '#fff');
                bar(46, y, 78, 6, this.ammo / w.ammo, '#ffd54f');
            }
            if (this.chain > 0) {
                bar(this.w - 96, y, 78, 6, this.chainTime / CHAIN_FRAMES, '#8dff9a');
                label(`${this.chain} chain`, this.w - 18, y - 11, '#d6ffdc', 'right');
            }
            // Overdrive, in the middle, with the barrel roll recharge under it
            const ow = Math.min(120, this.w * 0.28), ox = (this.w - ow) / 2, on = this.overdrive > 0;
            label('OVERDRIVE', this.w / 2, y - 11, on || this.charge > 80 ? '#ffb03c' : '#9aa0c0', 'center', 11);
            bar(ox, y, ow, 6, on ? this.overdrive / OVERDRIVE_FRAMES : this.charge / 100, on && Math.floor(this.time / 5) % 2 ? '#fff2c0' : '#ffb03c');
            bar(ox, y + 9, ow, 3, 1 - this.rollCool / ROLL_COOLDOWN, this.rollCool > 0 ? '#5a6a90' : '#38e8ff');
        },

        // The bomb: a skull comes right at the screen
        drawScare(ctx) {
            const k = this.scare / 34;
            const size = Math.min(this.w, this.h) * (1.25 - k * 0.6);
            const cam = (this.scareCam = this.scareCam || new Voxel.Camera());
            cam.aim({ w: this.w, h: this.h, phi: 1.2, focal: 3, scale: 1, ax: 0, ay: 0, sy: 0.4 });
            const j = 9 * k, x = rand(-j, j), y = rand(-j, j), unit = size / 52, o = { pitch: 0.25 + k * 0.3, roll: Math.sin(this.scare * 0.6) * 0.35 };
            ctx.globalAlpha = Math.min(1, k * 2.4);
            Voxel.draw(ctx, cam, Models.boss('jaw'), x, y + unit * (19 + (1 - k) * 4), 0, unit, o);
            Voxel.draw(ctx, cam, Models.boss('skull'), x, y, 0, unit, o);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.lineJoin = 'round';
            ctx.font = `900 ${size * 0.22}px ${Arcade.FONT}`;
            ctx.lineWidth = 10;
            ctx.strokeStyle = '#7a0a00';
            const ty = Math.min(this.h - 60, this.h * 0.4 + size * 0.7);
            ctx.strokeText('BOOM!', this.w / 2, ty);
            ctx.fillStyle = '#ffd54f';
            ctx.fillText('BOOM!', this.w / 2, ty);
            ctx.globalAlpha = 1;
        }
    };

    // ---------- Ships ----------
    let unlocked = [];
    try { unlocked = JSON.parse(store.get('unlockedCharacters', '[]')) || []; } catch (e) { /* damaged save */ }
    if (!Array.isArray(unlocked)) unlocked = [];
    const isUnlocked = c => c.cost === 0 || unlocked.includes(c.id) || store.num('spaceShooterHighScore') >= c.cost;
    function saveUnlocks(list) {
        unlocked = [...new Set([...unlocked, ...list.map(c => c.id)])];
        store.set('unlockedCharacters', JSON.stringify(unlocked));
    }

    // The picker moves to the game over screen after a run, so new ships can be tried at once
    const picker = document.createElement('div');
    const options = document.getElementById('character-options');
    const info = document.getElementById('character-info');
    options.before(picker);
    picker.append(options, info);

    function buildPicker() {
        const describe = c => { info.textContent = `${c.name}: ${c.perk}`; };
        options.replaceChildren(...CHARACTERS.map(c => {
            const b = document.createElement('button');
            const open = isUnlocked(c);
            b.type = 'button';
            b.className = `character-option${open ? '' : ' locked'}${c === game.hero ? ' selected' : ''}`;
            b.setAttribute('aria-label', open ? c.name : `${c.name}, locked`);
            const icon = Voxel.canvas(92, 92);
            Voxel.still(icon, Models.ship(c.id), { phi: 0.95, roll: -0.25, fill: 0.86 });
            b.append(icon);
            b.addEventListener('click', () => {
                if (!open) {
                    info.textContent = `Locked: ${c.name}. Score ${c.cost.toLocaleString()} to unlock (${c.perk})`;
                    return;
                }
                game.hero = c;
                store.set('shooterShip', c.id);
                b.blur(); // so Space starts the game instead of pressing this again
                buildPicker();
            });
            return b;
        }));
        describe(game.hero);
    }
    game.hero = CHARACTERS.find(c => c.id === store.get('shooterShip') && isUnlocked(c)) || CHARACTERS[0];
    buildPicker();

    const css = document.documentElement.style;
    css.setProperty('--heart', `url(${Models.iconURL('health', '#ff5c78')})`);
    css.setProperty('--heart-empty', `url(${Models.iconURL('health', '#3a3f5c')})`);
    css.setProperty('--lock', `url(${Models.iconURL('lock', '#ffd54f')})`);

    // The chosen ship turns on the start screen
    const preview = document.getElementById('ship-preview');
    (function spin() {
        if (game.state !== 'menu') return;
        const t = performance.now() / 1000;
        Voxel.still(preview, Models.ship(game.hero.id), { phi: 0.62, yaw: Math.sin(t * 0.6) * 0.7, roll: Math.sin(t * 1.1) * 0.55, fill: 0.86 });
        requestAnimationFrame(spin);
    })();

    Arcade.run(game);
    Models.warmUp();

    const camBtn = document.getElementById('cam-btn');
    const showView = () => {
        camBtn.textContent = VIEW_NAMES[game.viewMode];
        camBtn.setAttribute('aria-label', `Camera: ${VIEW_NAMES[game.viewMode].toLowerCase()}`);
    };
    camBtn.addEventListener('click', () => { game.cycleView(); showView(); camBtn.blur(); });
    showView();

    // ---------- Input ----------
    let drag = null, lastTap = -1e9;
    view.canvas.addEventListener('pointerdown', e => {
        e.preventDefault();
        // A double tap, or a tap with a second finger, is a barrel roll
        const now = performance.now();
        if (drag || now - lastTap < 280) game.barrelRoll();
        lastTap = now;
        if (!drag) drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    });
    window.addEventListener('pointermove', e => {
        if (!drag || drag.id !== e.pointerId) return;
        if (game.state === 'playing' && !Arcade.ui.paused) game.moveShip((e.clientX - drag.x) * DRAG_GAIN, (e.clientY - drag.y) * DRAG_GAIN);
        drag.x = e.clientX;
        drag.y = e.clientY;
    });
    const lift = e => { if (drag && drag.id === e.pointerId) drag = null; };
    window.addEventListener('pointerup', lift);
    window.addEventListener('pointercancel', lift);

    const KEYS = { arrowleft: 'left', a: 'left', arrowright: 'right', d: 'right', arrowup: 'up', w: 'up', arrowdown: 'down', s: 'down' };
    document.addEventListener('keydown', e => {
        if (!e.repeat && game.isActive() && !Arcade.ui.paused) {
            if (e.key === ' ' || e.key === 'Shift') { game.barrelRoll(); e.preventDefault(); }
            if (e.key === 'v' || e.key === 'V') { game.cycleView(); showView(); }
        }
        const k = KEYS[e.key.toLowerCase()];
        if (!k || !game.isActive()) return;
        keys[k] = true;
        e.preventDefault();
    });
    document.addEventListener('keyup', e => {
        const k = KEYS[e.key.toLowerCase()];
        if (k) keys[k] = false;
    });
    game.onPause = () => { for (const k in keys) keys[k] = false; drag = null; };
})();
