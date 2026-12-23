// ============================================
// SPACE LANE SHOOTER
// The game world always runs "upward": x is across the lane, y is along it
// and enemies come from y = 0. On portrait screens that is drawn as is; on
// landscape screens the lane is drawn left to right.
// ============================================
(function () {
    const { fx, sound, store, clamp, lerp, rand, pick, emoji, view } = Arcade;

    const SHIP_SIZE = 44;
    const DRAG_GAIN = 1.3;
    const KEY_SPEED = 6.2;
    const CHAIN_FRAMES = 190;
    const KILLS_PER_MULT = 8;
    const MAX_MULT = 8;
    const SHIELD_FRAMES = 420;
    const TAU = Math.PI * 2;

    // `cost` is the best score needed to unlock
    const CHARACTERS = [
        { id: 'fighter', icon: '🚀', name: 'Fighter', perk: 'fast and balanced', cost: 0, hp: 4, tilt: -Math.PI / 4 },
        { id: 'warrior', icon: '🛸', name: 'Warrior', perk: '6 hearts, slower guns', cost: 0, hp: 6, rate: 1.2 },
        { id: 'blaster', icon: '🔥', name: 'Blaster', perk: 'fires 30% faster, 3 hearts', cost: 5000, hp: 3, rate: 0.7 },
        { id: 'phantom', icon: '👻', name: 'Phantom', perk: 'tiny hitbox, long recovery', cost: 15000, hp: 4, r: 5, safe: 1.7 },
        { id: 'dragon', icon: '🐉', name: 'Dragon', perk: '40% more damage', cost: 40000, hp: 4, dmg: 1.4 },
        { id: 'star', icon: '⭐', name: 'Star', perk: 'attracts pickups, starts with Homing', cost: 100000, hp: 4, magnet: true, weapon: 'homing' }
    ];

    // rate: frames between shots. fire(g, x, y, dmg) adds bullets.
    const shot = (g, x, y, angle, speed, o) => g.shots.push({
        x, y, vx: Math.sin(angle) * speed, vy: -Math.cos(angle) * speed, r: 5, len: 2, color: '#7df3ff', width: 4, life: 200, hit: null, ...o
    });
    const WEAPONS = {
        basic: {
            name: 'Blaster', rate: 9,
            fire(g, x, y, d) {
                const xs = [[0], [-7, 7], [-7, 7], [-12, 0, 12]][Math.min(g.gun, 4) - 1];
                for (const o of xs) shot(g, x + o, y, 0, 13, { dmg: d * (g.gun === 3 ? 1.3 : 1) });
            }
        },
        double: { name: 'Double', icon: '⏸️', rate: 7, ammo: 120, fire(g, x, y, d) { for (const o of [-11, 11]) shot(g, x + o, y, 0, 14, { dmg: d * 1.3, color: '#8dff9a' }); } },
        triple: { name: 'Triple', icon: '🔱', rate: 9, ammo: 100, fire(g, x, y, d) { for (const a of [-0.2, 0, 0.2]) shot(g, x, y, a, 13, { dmg: d * 1.3, color: '#ffd54f' }); } },
        rapid: { name: 'Rapid', icon: '⚡', rate: 3, ammo: 220, fire(g, x, y, d) { shot(g, x + rand(-6, 6), y, rand(-0.05, 0.05), 16, { dmg: d * 0.85, color: '#fff27a', width: 3 }); } },
        laser: { name: 'Laser', icon: '🔆', rate: 3, ammo: 260, fire(g, x, y, d) { shot(g, x, y, 0, 24, { dmg: d * 0.6, color: '#ff5c8a', width: 6, len: 1.6, pierce: true }); } },
        spread: { name: 'Shotgun', icon: '💥', rate: 17, ammo: 70, fire(g, x, y, d) { for (let i = -3; i <= 3; i++) shot(g, x, y, i * 0.13, rand(11, 14), { dmg: d * 1.5, color: '#ffa04a', life: 32 }); } },
        homing: { name: 'Homing', icon: '🎯', rate: 9, ammo: 110, fire(g, x, y, d) { g.alt = -(g.alt || 1); shot(g, x + g.alt * 10, y, g.alt * 0.5, 9, { dmg: d * 1.7, color: '#c08bff', home: true, len: 2.5 }); } },
        plasma: { name: 'Plasma', icon: '🔮', rate: 21, ammo: 50, fire(g, x, y, d) { shot(g, x, y, 0, 8, { dmg: d * 5, color: '#b45cff', r: 14, orb: true, splash: 85 }); } },
        piercing: { name: 'Lance', icon: '🗡️', rate: 13, ammo: 80, fire(g, x, y, d) { shot(g, x, y, 0, 18, { dmg: d * 2.8, color: '#e8fbff', width: 7, len: 3, pierce: true, r: 8 }); } },
        burst: { name: 'Burst', icon: '🎆', rate: 20, ammo: 80, fire(g) { for (let i = 0; i < 4; i++) Arcade.after(1 + i * 2, () => { if (g.state === 'playing') for (const o of [-5, 5]) shot(g, g.ship.x + o, g.ship.y - 20, 0, 15, { dmg: g.damage() * 1.2, color: '#ff9ee4' }); }); } }
    };
    const SPECIALS = Object.keys(WEAPONS).filter(k => k !== 'basic');

    const POWERUPS = {
        weapon: { color: '#ffd54f' },
        health: { icon: '❤️', color: '#ff6b7d', text: '+1 HEART' },
        maxhealth: { icon: '💖', color: '#ff7ad9', text: 'MAX HEARTS UP' },
        shield: { icon: '🛡️', color: '#5cb8ff', text: 'SHIELD' },
        score: { icon: '💎', color: '#7df3ff' },
        bomb: { icon: '💣', color: '#ff8a3c' }
    };

    const ENEMIES = {
        invader: { icon: '👾', hp: 2, size: 36, points: 30, color: '#b48cff' },
        bat: { icon: '🦇', hp: 1, size: 34, points: 40, color: '#8a7bff' },
        robot: { icon: '🤖', hp: 7, size: 42, points: 90, color: '#7df3ff' },
        squid: { icon: '🦑', hp: 11, size: 46, points: 130, color: '#ff7a8a' },
        meteor: { hp: 4, size: 40, points: 20, color: '#c9a27a' }
    };

    const BOSSES = [
        { icon: '👹', name: 'ONI WARLORD', attacks: ['fan', 'charge', 'ring'], color: '#ff5a3c' },
        { icon: '🐙', name: 'VOID KRAKEN', attacks: ['spiral', 'rain', 'summon'], color: '#ff7a9e' },
        { icon: '👁️', name: 'THE WATCHER', attacks: ['beams', 'ring', 'fan'], color: '#7dc8ff' },
        { icon: '🤡', name: 'COSMIC JESTER', attacks: ['charge', 'spiral', 'summon'], color: '#ffb03c' },
        { icon: '💀', name: 'DEATH ITSELF', attacks: ['beams', 'spiral', 'rain', 'charge'], color: '#e8e8ff' }
    ];

    const THEMES = [
        { sky: ['#070a24', '#141a48'], cloud: '#3a55d8', planet: '#5c8ae8' },
        { sky: ['#140722', '#331346'], cloud: '#c03aa8', planet: '#e87ab0' },
        { sky: ['#041a1e', '#0b3a3c'], cloud: '#1fae90', planet: '#62d8a8' },
        { sky: ['#1e0a08', '#45180f'], cloud: '#e0602a', planet: '#f0a050' },
        { sky: ['#0b0b12', '#24243a'], cloud: '#7a7ab8', planet: '#b0b0d8' }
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
        ship: { x: 210, y: 700, tilt: 0 },
        hero: CHARACTERS[0],
        warp: 0,

        isActive() { return this.state === 'playing' || this.state === 'dying'; },

        layout(w, h) {
            this.w = w;
            this.h = h;
            this.wide = w > h;
            const across = Math.min(w, h), along = Math.max(w, h);
            this.scale = Math.min(across / 420, along / 720);
            this.W = across / this.scale;
            this.H = along / this.scale;
            if (!this.stars) {
                this.stars = Array.from({ length: 90 }, () => ({ x: Math.random(), y: Math.random(), z: rand(0.2, 1) }));
                this.planet = { x: 0.8, y: 0.3 };
            }
            this.clampShip();
            this.paintSky();
        },

        // World to screen
        px(x, y) { return (this.wide ? this.H - y : x) * this.scale; },
        py(x, y) { return (this.wide ? x : y) * this.scale; },
        turn(angle) { return this.wide ? angle + Math.PI / 2 : angle; },

        burst(x, y, n, color, o = {}) {
            fx.burst(this.px(x, y), this.py(x, y), n, color, { gravity: 0, ...o, speed: (o.speed || 4) * this.scale, size: (o.size || 3) * this.scale });
        },
        ring(x, y, color, r, width) { fx.ring(this.px(x, y), this.py(x, y), color, r * this.scale, width); },
        popup(x, y, text, color, size = 16) {
            fx.popup(clamp(this.px(x, y), 50, this.w - 50), Math.max(80, this.py(x, y)), text, color, size);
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
            this.ship = { x: this.W / 2, y: this.H * 0.82, tilt: 0 };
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
            this.wavesLeft = 4 + Math.min(this.sector, 4);
            this.waveTime = 0;
            this.waveGap = 100;
            this.lastWave = null;
            this.warp = 80;
            fx.say(`SECTOR ${this.sector}`, '#38e8ff', this.sector === 1 ? 'Clear whole waves for power-ups' : '', 90);
        },

        mult() { return Math.min(MAX_MULT, 1 + Math.floor(this.chain / KILLS_PER_MULT)); },
        damage() { return (this.hero.dmg || 1) * (1 + 0.14 * (this.sector - 1)); },

        // ---------- Waves ----------
        spawn(type, x, y, group, o = {}) {
            const t = ENEMIES[type];
            const hp = t.hp * (1 + 0.22 * (this.sector - 1));
            this.enemies.push({ type, ...t, x, y, x0: x, hp, max: hp, t: 0, flash: 0, group, move: 'sine', speed: 1.8, amp: 30, phase: 0, spin: rand(-0.04, 0.04), r: t.size * 0.42, ...o });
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
            const hp = Math.round(120 + 85 * (this.sector - 1) + 12 * (this.sector - 1) ** 2);
            this.boss = {
                ...b, boss: true, x: this.W / 2, y: -90, hp, max: hp, t: 0, flash: 0, size: 118, r: 48,
                points: 1500 + 1000 * (this.sector - 1), next: 0, attack: null, wait: 100, home: this.wide ? 145 : 195
            };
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
                    for (let x = 15; x < this.W; x += 34) if (Math.abs(x - gap) > 52) this.enemyShot(x, -10, Math.PI, rage ? 3.4 : 2.8);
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
            this.boss = null;
            this.bossKills++;
            this.beams = [];
            this.clearBullets(true);
            for (const e of [...this.enemies]) if (e !== b) this.kill(e);
            for (let i = 0; i < 9; i++) Arcade.after(i * 6 + 1, () => {
                const x = b.x + rand(-60, 60), y = b.y + rand(-60, 60);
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
                this.sector++;
                this.paintSky();
                this.startSector();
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
            this.burst(e.x, e.y, e.size > 40 ? 18 : 11, ['#fff', e.color, '#ffb03c'], { speed: 5 });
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
            if (this.safe > 0 || this.state !== 'playing') return;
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
                    note: news.length ? `Unlocked: ${news.map(c => `${c.icon} ${c.name}`).join(', ')}` : `You reached sector ${this.sector}`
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
            this.ship.y = clamp(this.ship.y, this.H * 0.22, this.H - 40);
        },

        // Screen-space movement in CSS pixels
        moveShip(sx, sy) {
            const dx = (this.wide ? sy : sx) / this.scale;
            const dy = (this.wide ? -sx : sy) / this.scale;
            this.ship.x += dx;
            this.ship.y += dy;
            this.ship.tilt = clamp(this.ship.tilt + dx * 0.03, -0.45, 0.45);
            this.clampShip();
        },

        update() {
            this.time++;
            const pace = this.warp > 0 ? 1 + this.warp-- * 0.09 : 1;
            for (const s of this.stars) {
                s.y += s.z * 0.0032 * pace;
                if (s.y > 1) { s.y -= 1; s.x = Math.random(); }
            }
            this.pace = pace;
            this.planet.y += 0.00035 * pace;
            if (this.planet.y > 1.4) this.planet = { x: rand(0.1, 0.9), y: -0.4 };
            if (this.state === 'menu' || this.state === 'over') return;
            if (this.scare > 0) this.scare--;

            if (this.state === 'playing') {
                this.updateShip();
                this.updateWaves();
            }
            this.updateShots();
            this.updateEnemies();
            this.updateBullets();
            this.updateDrops();
            this.updateHUD();
        },

        updateShip() {
            const s = this.ship;
            const kx = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
            const ky = (keys.down ? 1 : 0) - (keys.up ? 1 : 0);
            if (kx || ky) {
                const v = KEY_SPEED * this.scale / (kx && ky ? Math.SQRT2 : 1);
                this.moveShip(kx * v, ky * v);
            }
            s.tilt *= 0.86;
            if (this.safe > 0) this.safe--;
            if (this.shield > 0) this.shield--;
            if (this.chain > 0 && this.enemies.length && --this.chainTime <= 0) this.chain = 0;

            if (--this.cool <= 0) {
                const w = WEAPONS[this.weapon];
                this.cool = w.rate * (this.hero.rate || 1);
                w.fire(this, s.x, s.y - 20, this.damage() * (1 + (this.power - 1) * 0.35) * (this.weapon === 'basic' ? 1 : 1 + (this.gun - 1) * 0.3));
                sfx.shoot(this.weapon);
                if (this.weapon !== 'basic' && --this.ammo <= 0) { this.weapon = 'basic'; this.power = 1; }
            }
        },

        updateWaves() {
            if (this.boss || this.warp > 0) return;
            this.waveTime++;
            if (this.group && this.group.left > 0) {
                if (this.waveTime < 520 || this.wavesLeft === 0) return;
                this.waveGap = 0; // slow players get the next wave anyway
            }
            if (--this.waveGap > 0) return;
            if (this.wavesLeft > 0) {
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
                s.x += s.vx;
                s.y += s.vy;
                s.life--;
                for (const e of [...this.enemies]) {
                    if (s.life <= 0) break;
                    if (e.y < -10 || Math.abs(e.y - s.y) > e.r + s.r + Math.abs(s.vy) / 2 || Math.abs(e.x - s.x) > e.r + s.r) continue;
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
            this.shots = this.shots.filter(s => s.life > 0 && s.y > -20 && s.y < this.H + 40 && s.x > -30 && s.x < this.W + 30);
        },

        updateEnemies() {
            const ship = this.ship;
            for (const e of [...this.enemies]) {
                e.t++;
                if (e.flash > 0) e.flash--;
                if (e.boss) this.updateBoss(e);
                else this.moveEnemy(e);
                if (e.hp <= 0) continue;
                const gone = e.y > this.H + 50 || (e.move === 'sweep' && (e.dir > 0 ? e.x > this.W + 40 : e.x < -40));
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
                e.x += e.dir * speed;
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
            if (e.type === 'invader' && e.t % 90 === 45 && Math.random() < 0.13 + s * 0.05) this.enemyShot(e.x, e.y, this.aim(e), 3);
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
                    b.dead = true;
                    this.hitShip();
                }
            }
            this.bullets = this.bullets.filter(b => !b.dead && b.x > -20 && b.x < this.W + 20 && b.y > -30 && b.y < this.H + 20);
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
            set('health', this.maxHp > 5 ? `❤️ ${this.hp}/${this.maxHp}` : '❤️'.repeat(Math.max(0, this.hp)) + '🖤'.repeat(this.maxHp - Math.max(0, this.hp)));
        },

        // ---------- Drawing ----------
        paintSky() {
            const t = THEMES[(this.sector - 1) % THEMES.length];
            const c = document.createElement('canvas');
            c.width = Math.max(1, Math.round(this.w / 2));
            c.height = Math.max(1, Math.round(this.h / 2));
            const g = c.getContext('2d');
            const sky = g.createLinearGradient(0, 0, this.wide ? c.width : 0, this.wide ? 0 : c.height);
            sky.addColorStop(0, t.sky[this.wide ? 1 : 0]);
            sky.addColorStop(1, t.sky[this.wide ? 0 : 1]);
            g.fillStyle = sky;
            g.fillRect(0, 0, c.width, c.height);
            const big = Math.max(c.width, c.height);
            for (let i = 0; i < 7; i++) {
                const x = rand(0, c.width), y = rand(0, c.height), r = rand(0.2, 0.45) * big;
                const n = g.createRadialGradient(x, y, 0, x, y, r);
                n.addColorStop(0, t.cloud);
                n.addColorStop(1, 'transparent');
                g.globalAlpha = 0.13;
                g.fillStyle = n;
                g.fillRect(0, 0, c.width, c.height);
            }
            this.sky = c;
        },

        draw(ctx) {
            const S = this.scale;
            ctx.drawImage(this.sky, -20, -20, this.w + 40, this.h + 40);
            this.drawSpace(ctx);
            for (const m of this.beams) this.drawBeam(ctx, m);

            for (const d of this.drops) this.drawDrop(ctx, d);
            for (const s of this.shots) this.drawShot(ctx, s);
            for (const e of this.enemies) this.drawEnemy(ctx, e);
            if (this.state !== 'over' && this.state !== 'dying') this.drawShip(ctx);

            // Enemy bullets last so they are never hidden
            for (const [color, k] of [['#ff2f7d', 1.45], ['#ffd0e4', 0.95]]) {
                ctx.fillStyle = color;
                ctx.beginPath();
                for (const b of this.bullets) {
                    const x = this.px(b.x, b.y), y = this.py(b.x, b.y);
                    ctx.moveTo(x + b.r * k * S, y);
                    ctx.arc(x, y, b.r * k * S, 0, TAU);
                }
                ctx.fill();
            }
            fx.draw(ctx);
            if (this.state === 'playing') this.drawStatus(ctx);
            if (this.scare > 0) this.drawScare(ctx);
        },

        drawSpace(ctx) {
            const S = this.scale, t = THEMES[(this.sector - 1) % THEMES.length];
            const p = this.planet;
            const x = this.px(p.x * this.W, p.y * this.H), y = this.py(p.x * this.W, p.y * this.H), r = 62 * S;
            const g = ctx.createRadialGradient(x - r * 0.4, y - r * 0.4, r * 0.1, x, y, r);
            g.addColorStop(0, t.planet);
            g.addColorStop(1, t.sky[0]);
            ctx.globalAlpha = 0.75;
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(x, y, r, 0, TAU);
            ctx.fill();
            ctx.strokeStyle = t.planet;
            ctx.globalAlpha = 0.35;
            ctx.lineWidth = 5 * S;
            ctx.beginPath();
            ctx.ellipse(x, y, r * 1.7, r * 0.35, -0.35, -0.35, Math.PI + 0.35);
            ctx.stroke();

            ctx.strokeStyle = '#dfe9ff';
            ctx.lineCap = 'round';
            for (const s of this.stars) {
                const wx = s.x * this.W, wy = s.y * this.H, tail = s.z * (1 + ((this.pace || 1) - 1) * 7);
                ctx.globalAlpha = 0.25 + s.z * 0.65;
                ctx.lineWidth = s.z * 2 * S;
                ctx.beginPath();
                ctx.moveTo(this.px(wx, wy), this.py(wx, wy));
                ctx.lineTo(this.px(wx, wy - tail), this.py(wx, wy - tail));
                ctx.stroke();
            }
            ctx.globalAlpha = 1;
        },

        drawShot(ctx, s) {
            const S = this.scale, x = this.px(s.x, s.y), y = this.py(s.x, s.y);
            if (s.orb) {
                const r = (s.r + Math.sin(this.time * 0.5) * 2) * S;
                for (const [k, color, a] of [[1.5, s.color, 0.35], [1, s.color, 1], [0.5, '#fff', 0.9]]) {
                    ctx.globalAlpha = a;
                    ctx.fillStyle = color;
                    ctx.beginPath();
                    ctx.arc(x, y, r * k, 0, TAU);
                    ctx.fill();
                }
                ctx.globalAlpha = 1;
                return;
            }
            const bx = s.x - s.vx * s.len * 0.6, by = s.y - s.vy * s.len * 0.6;
            ctx.lineCap = 'round';
            for (const [k, color, a] of [[2.2, s.color, 0.3], [1, s.color, 1], [0.4, '#fff', 1]]) {
                ctx.globalAlpha = a;
                ctx.strokeStyle = color;
                ctx.lineWidth = s.width * k * S;
                ctx.beginPath();
                ctx.moveTo(x, y);
                ctx.lineTo(this.px(bx, by), this.py(bx, by));
                ctx.stroke();
            }
            ctx.globalAlpha = 1;
        },

        drawEnemy(ctx, e) {
            const S = this.scale;
            const rage = e.boss && e.raged;
            const jitter = e.boss && (e.attack === 'charge' && e.k < 45 || rage) ? 2 : 0;
            const x = this.px(e.x, e.y) + rand(-jitter, jitter), y = this.py(e.x, e.y) + rand(-jitter, jitter);
            const size = e.size * S * (1 + e.flash * 0.02);
            if (e.boss) {
                const glow = ctx.createRadialGradient(x, y, size * 0.3, x, y, size * (0.95 + Math.sin(this.time * 0.1) * 0.08));
                glow.addColorStop(0, rage ? '#ff2020' : e.color);
                glow.addColorStop(1, 'transparent');
                ctx.globalAlpha = 0.5;
                ctx.fillStyle = glow;
                ctx.fillRect(x - size * 1.1, y - size * 1.1, size * 2.2, size * 2.2);
                ctx.globalAlpha = 1;
            }
            ctx.save();
            ctx.translate(x, y);
            if (e.type === 'meteor') {
                ctx.rotate(e.t * e.spin);
                ctx.fillStyle = e.flash ? '#fff' : '#8d7560';
                ctx.beginPath();
                for (let i = 0; i < 9; i++) {
                    const a = i / 9 * TAU, r = size * (0.42 + ((i * 7) % 4) * 0.035);
                    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
                }
                ctx.closePath();
                ctx.fill();
                ctx.lineWidth = 2 * S;
                ctx.strokeStyle = '#c9ae92';
                ctx.stroke();
                ctx.fillStyle = 'rgba(50,35,25,0.55)';
                for (const [cx, cy, r] of [[-0.12, -0.1, 0.11], [0.16, 0.08, 0.08], [-0.06, 0.2, 0.06]]) {
                    ctx.beginPath();
                    ctx.arc(cx * size, cy * size, r * size, 0, TAU);
                    ctx.fill();
                }
            } else {
                if (e.type === 'bat') ctx.scale(1, 0.85 + Math.sin(e.t * 0.5) * 0.2);
                else ctx.rotate(Math.sin(e.t * 0.08) * 0.1);
                emoji(ctx, e.icon, 0, 0, size);
                if (e.flash) {
                    ctx.globalCompositeOperation = 'lighter';
                    emoji(ctx, e.icon, 0, 0, size);
                }
            }
            ctx.restore();
            if (!e.boss && e.max > 5 && e.hp < e.max && e.type !== 'meteor') {
                const w = size * 0.8;
                ctx.fillStyle = 'rgba(0,0,0,0.6)';
                ctx.fillRect(x - w / 2, y - size * 0.7, w, 4);
                ctx.fillStyle = '#ff5c6c';
                ctx.fillRect(x - w / 2, y - size * 0.7, w * Math.max(0, e.hp / e.max), 4);
            }
        },

        drawBeam(ctx, m) {
            const warn = m.t <= 55;
            const y0 = this.boss ? this.boss.y : 0;
            const line = (width, color, alpha) => {
                ctx.globalAlpha = alpha;
                ctx.strokeStyle = color;
                ctx.lineWidth = width * this.scale;
                ctx.lineCap = 'butt';
                ctx.beginPath();
                ctx.moveTo(this.px(m.x, warn ? 0 : y0), this.py(m.x, warn ? 0 : y0));
                ctx.lineTo(this.px(m.x, this.H + 20), this.py(m.x, this.H + 20));
                ctx.stroke();
            };
            if (warn) {
                line(m.width, '#ff3048', 0.12 + 0.12 * Math.sin(m.t * 0.5));
                line(2, '#ff8090', 0.8);
            } else {
                const k = m.t > 90 ? (98 - m.t) / 8 : Math.min(1, (m.t - 55) / 4);
                line(m.width * 1.4 * k, '#ff3048', 0.4);
                line(m.width * k, '#ff6a7a', 0.9);
                line(m.width * 0.5 * k, '#fff', 1);
            }
            ctx.globalAlpha = 1;
        },

        drawDrop(ctx, d) {
            const S = this.scale, x = this.px(d.x, d.y), y = this.py(d.x, d.y);
            if (d.kind === 'score') {
                emoji(ctx, '💎', x, y, (22 + Math.sin(d.t * 0.15) * 2) * S);
                return;
            }
            const p = POWERUPS[d.kind], r = (20 + Math.sin(d.t * 0.12) * 1.5) * S;
            ctx.fillStyle = 'rgba(8,12,34,0.85)';
            ctx.strokeStyle = p.color;
            ctx.lineWidth = 3 * S;
            ctx.beginPath();
            ctx.arc(x, y, r, 0, TAU);
            ctx.fill();
            ctx.stroke();
            ctx.globalAlpha = 0.35;
            ctx.beginPath();
            ctx.arc(x, y, r + 5 * S, d.t * 0.1, d.t * 0.1 + 4);
            ctx.stroke();
            ctx.globalAlpha = 1;
            emoji(ctx, d.weapon ? WEAPONS[d.weapon].icon : p.icon, x, y, 22 * S);
        },

        drawShip(ctx) {
            const S = this.scale, s = this.ship;
            const x = this.px(s.x, s.y), y = this.py(s.x, s.y);
            if (this.safe > 0 && this.shield <= 0 && Math.floor(this.time / 4) % 2) ctx.globalAlpha = 0.35;
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(this.turn(s.tilt));
            const flame = (22 + Math.random() * 12) * S; // engine
            for (const [w, l, c] of [[9, 1, '#ff7a1a'], [5, 0.6, '#ffe27a']]) {
                ctx.fillStyle = c;
                ctx.beginPath();
                ctx.moveTo(-w * S, 14 * S);
                ctx.quadraticCurveTo(0, 16 * S + flame * 1.4 * l, w * S, 14 * S);
                ctx.fill();
            }
            ctx.rotate(this.hero.tilt !== undefined ? this.hero.tilt : -this.turn(0));
            emoji(ctx, this.hero.icon, 0, 0, SHIP_SIZE * S);
            ctx.restore();
            ctx.globalAlpha = 1;
            // The spot that can actually be hit
            ctx.fillStyle = '#fff';
            ctx.strokeStyle = '#ff2f7d';
            ctx.lineWidth = 1.5 * S;
            ctx.beginPath();
            ctx.arc(x, y, this.shipR() * 0.4 * S, 0, TAU);
            ctx.fill();
            ctx.stroke();
            if (this.shield > 0 && (this.shield > 90 || Math.floor(this.time / 6) % 2)) {
                ctx.strokeStyle = '#8fd4ff';
                ctx.fillStyle = 'rgba(92,184,255,0.22)';
                ctx.lineWidth = 3 * S;
                ctx.beginPath();
                ctx.arc(x, y, 36 * S, 0, TAU);
                ctx.fill();
                ctx.stroke();
            }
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
            const b = this.boss;
            if (b) {
                const w = Math.min(this.w - 40, 460), x = (this.w - w) / 2, y = 84;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.font = `800 13px ${Arcade.FONT}`;
                ctx.fillStyle = '#fff';
                ctx.fillText(b.name, this.w / 2, y - 11);
                bar(x, y, w, 9, clamp(b.hp / b.max, 0, 1), b.raged ? '#ff3b3b' : b.color);
            }
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            const y = this.h - 24;
            if (this.weapon !== 'basic') {
                const w = WEAPONS[this.weapon];
                emoji(ctx, w.icon, 28, y - 4, 24);
                ctx.font = `800 13px ${Arcade.FONT}`;
                ctx.fillStyle = '#fff';
                ctx.fillText(`${w.name}${this.power > 1 ? ' LV' + this.power : ''}`, 48, y - 11);
                bar(48, y, 86, 6, this.ammo / w.ammo, '#ffd54f');
            }
            if (this.chain > 0) bar(this.w - 104, y, 86, 6, this.chainTime / CHAIN_FRAMES, '#8dff9a');
            if (this.chain > 0) {
                ctx.textAlign = 'right';
                ctx.font = `800 13px ${Arcade.FONT}`;
                ctx.fillStyle = '#d6ffdc';
                ctx.fillText(`${this.chain} chain`, this.w - 18, y - 11);
            }
        },

        drawScare(ctx) {
            const k = this.scare / 34;
            const size = Math.min(this.w, this.h) * (1.15 - k * 0.45);
            ctx.globalAlpha = Math.min(1, k * 1.8);
            const j = 9 * k;
            emoji(ctx, '💀', this.w / 2 + rand(-j, j), this.h * 0.42 + rand(-j, j), size);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.lineJoin = 'round';
            ctx.font = `900 ${size * 0.24}px ${Arcade.FONT}`;
            ctx.lineWidth = 10;
            ctx.strokeStyle = '#7a0a00';
            ctx.strokeText('BOOM!', this.w / 2, this.h * 0.42 + size * 0.58);
            ctx.fillStyle = '#ffd54f';
            ctx.fillText('BOOM!', this.w / 2, this.h * 0.42 + size * 0.58);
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
            const icon = document.createElement('span');
            icon.textContent = c.icon;
            b.append(icon);
            b.addEventListener('click', () => {
                if (!open) {
                    info.textContent = `🔒 ${c.name}: score ${c.cost.toLocaleString()} (${c.perk})`;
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

    Arcade.run(game);

    // ---------- Input ----------
    let drag = null;
    view.canvas.addEventListener('pointerdown', e => {
        e.preventDefault();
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
