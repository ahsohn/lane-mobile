// ============================================
// LEMON CHOMPER - Pac-Man Style Game
// Positions are in tiles. Movers sit on a tile and travel toward the next one.
// ============================================
(function () {
    const { fx, sound, clamp, pick, view } = Arcade;

    const COLS = 19;
    const ROWS = 21;
    const DOOR = { x: 9, y: 7 };       // tile just above the cat house door
    const START = { x: 9, y: 15 };
    const FRUIT_AT = { x: 9, y: 11 };
    const PLAYER_SPEED = 0.125;
    const EXTRA_LIFE = 10000;

    // Left half plus centre column; the right half is mirrored.
    // # wall, . lemon, o mango, - door, H cat house, space = empty
    const MAZES = [
        [
            '##########', '#........#', '#o##.###.#', '#.........', '#.##.#.###', '#....#...#', '####.###.#',
            '   #.#....', '####.#.##-', '.......#HH', '####.#.###', '   #.#....', '####.#.###', '#........#',
            '#.##.###.#', '#o.#......', '##.#.#.###', '#....#...#', '#.######.#', '#.........', '##########'
        ],
        [
            '##########', '#....#....', '#o##.#.##.', '#.##...##.', '#....#....', '#.##.#.##.', '#.##.#.##.',
            '#....#....', '####.#.##-', '.......#HH', '####.#.###', '#....#....', '#.##.##.##', '#.##......',
            '#....##.##', '#o##......', '#.##.##.##', '#.........', '#.##.###.#', '#.........', '##########'
        ],
        [
            '##########', '#........#', '#.####.#.#', '#o#....#..', '#.#.##.##.', '#...#.....', '#.#.#.###.',
            '#.#.......', '#.#.##.##-', '....##.#HH', '#.#.##.###', '#.#.......', '#.#.##.###', '#...#....#',
            '#.#.#.##.#', '#o#.......', '#.###.#.##', '#.....#...', '#.###.###.', '#.........', '##########'
        ]
    ].map(rows => rows.map(r => r + r.slice(0, 9).split('').reverse().join('')));

    const PALETTES = [
        { wall: '#3f6bff', fill: '#0d1440', flash: '#ffffff' },
        { wall: '#ff5fa2', fill: '#3a0d2a', flash: '#ffffff' },
        { wall: '#2ed19a', fill: '#06302a', flash: '#ffffff' },
        { wall: '#ff9a3d', fill: '#3a1d08', flash: '#ffffff' },
        { wall: '#a77bff', fill: '#21103f', flash: '#ffffff' }
    ];

    const CATS = [
        { id: 'chase', name: 'Ginger', color: '#ff6a3d', dark: '#c23f18', corner: { x: 17, y: -2 }, wait: 0 },
        { id: 'ambush', name: 'Rosie', color: '#ff9ed2', dark: '#d2659f', corner: { x: 1, y: -2 }, wait: 90 },
        { id: 'flank', name: 'Smokey', color: '#79d7ee', dark: '#3d9fb9', corner: { x: 18, y: 22 }, wait: 330 },
        { id: 'shy', name: 'Honey', color: '#ffd060', dark: '#d39a1d', corner: { x: 0, y: 22 }, wait: 620 }
    ];

    const FRUITS = [['🍒', 100], ['🍓', 300], ['🍊', 500], ['🍎', 700], ['🍍', 1000], ['🥝', 2000]];
    const DIRS = [{ x: 0, y: -1 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 0 }];

    const SONG = {
        bpm: 126,
        tracks: [
            { type: 'square', vol: 0.035, len: 1.1, notes: 'g4 . b4 . d5 . b4 . c5 . a4 . f#4 . a4 . g4 . b4 . d5 . g5 . f#5 . d5 . a4 . . . e4 . g4 . b4 . g4 . a4 . c5 . e5 . c5 . b4 . d5 . a4 . f#4 . g4 . . . . . . .' },
            { type: 'triangle', vol: 0.15, len: 1.6, notes: 'g2 . . g2 . . d3 . a2 . . a2 . . d2 . g2 . . g2 . . b2 . d3 . . d3 . . a2 . e2 . . e2 . . b2 . a2 . . a2 . . e3 . d2 . . d2 . . d3 . g2 . . b2 . . d3 .' },
            { type: 'sine', vol: 0.045, notes: 'h . . h . . h .' }
        ]
    };

    const sfx = {
        chomp(even) { sound.tone(even ? 420 : 330, 0.07, 'triangle', 0.13, { to: even ? 620 : 210 }); },
        mango() { sound.arp([392, 523, 659, 784], 0.06, 0.14, 'square', 0.06); },
        cat(n) { const f = 440 * Math.pow(1.25, n); sound.arp([f, f * 1.25, f * 1.5, f * 2], 0.05, 0.13, 'square', 0.07); },
        fruit() { sound.arp([659, 784, 988, 1319], 0.06, 0.15, 'triangle', 0.13); },
        death() { for (let i = 0; i < 9; i++) sound.tone(620 - i * 55, 0.13, 'sawtooth', 0.07, { delay: i * 0.09, to: 420 - i * 40 }); },
        level() { sound.arp([523, 659, 784, 1047, 784, 1047, 1319], 0.11, 0.22, 'triangle', 0.14); },
        ready() { sound.arp([392, 494, 587, 784], 0.13, 0.2, 'square', 0.06); }
    };

    const wrap = x => (x + COLS) % COLS;
    const dist2 = (ax, ay, bx, by) => (ax - bx) ** 2 + (ay - by) ** 2;

    const game = {
        state: 'menu', // menu, ready, playing, dying, cleared, over
        time: 0,
        tile: 20,
        ox: 0,
        oy: 0,
        level: 1,
        score: 0,
        lives: 3,
        tiles: MAZES[0].map(r => r.split('')),
        cats: [],
        player: null,

        isActive() { return ['ready', 'playing', 'dying', 'cleared'].includes(this.state); },

        layout(w, h) {
            this.w = w;
            this.h = h;
            const portrait = h >= w;
            const touch = matchMedia('(pointer: coarse)').matches;
            const top = portrait ? 62 : 6;
            const bottom = portrait && touch ? (h < 700 ? 172 : 206) : 10;
            this.tile = Math.min((w - 8) / COLS, (h - top - bottom) / ROWS);
            this.ox = (w - this.tile * COLS) / 2;
            this.oy = top + Math.max(0, (h - top - bottom - this.tile * ROWS) / 2);
            this.paintWalls();
        },

        // ---------- Level setup ----------
        start() {
            this.score = 0;
            this.lives = 3;
            this.level = 1;
            this.catsEaten = 0;
            this.gotExtra = false;
            this.loadLevel();
        },

        loadLevel() {
            const maze = MAZES[(this.level - 1) % MAZES.length];
            this.tiles = maze.map(r => r.split(''));
            this.lemonsLeft = this.tiles.flat().filter(t => t === '.' || t === 'o').length;
            this.lemonsTotal = this.lemonsLeft;
            this.fruit = null;
            this.fruitsShown = 0;
            this.homeward = this.distancesTo(DOOR.x, DOOR.y);
            this.paintWalls();
            this.resetActors();
            if (this.level > 1) fx.say(`LEVEL ${this.level}`, '#ffd93b', '', 100);
        },

        resetActors() {
            this.player = { x: START.x, y: START.y, dx: 0, dy: 0, p: 0, want: { x: 0, y: 0 }, face: 1, angle: 0, mouth: 0 };
            this.cats = CATS.map((c, i) => ({
                ...c, i, mode: i === 0 ? 'roam' : 'house', timer: Math.round(c.wait * Math.max(0.4, 1 - this.level * 0.08)),
                x: i === 0 ? DOOR.x : 8 + ((i + 1) % 3), y: i === 0 ? DOOR.y : 9,
                dx: i === 0 ? -1 : 0, dy: 0, p: 0, scared: false
            }));
            this.fright = 0;
            this.chain = 0;
            this.modeTime = 0;
            this.state = 'ready';
            sound.playSong(null);
            sfx.ready();
            this.updateHUD();
            Arcade.after(110, () => {
                this.state = 'playing';
                sound.playSong(SONG);
            });
        },

        distancesTo(x, y) {
            const d = Array.from({ length: ROWS }, () => new Array(COLS).fill(Infinity));
            d[y][x] = 0;
            const queue = [[x, y]];
            for (const [cx, cy] of queue) {
                for (const v of DIRS) {
                    const nx = wrap(cx + v.x), ny = cy + v.y;
                    if (this.open(nx, ny) && d[ny][nx] === Infinity) {
                        d[ny][nx] = d[cy][cx] + 1;
                        queue.push([nx, ny]);
                    }
                }
            }
            return d;
        },

        open(x, y) {
            const t = this.tiles[y] && this.tiles[y][wrap(x)];
            return t !== undefined && t !== '#' && t !== '-' && t !== 'H';
        },

        // ---------- Update ----------
        update() {
            this.time++;
            if (this.state !== 'playing') return;

            this.movePlayer();
            this.eat();
            if (this.state !== 'playing') return;

            if (this.fright > 0) {
                this.fright--;
                if (this.fright === 0) {
                    this.cats.forEach(c => { c.scared = false; });
                    sound.tempo = 1;
                }
            } else {
                this.modeTime++;
            }
            const chasing = this.isChasing();
            if (chasing !== this.wasChasing) {
                this.wasChasing = chasing;
                this.cats.forEach(c => this.reverse(c));
            }
            this.cats.forEach(c => this.moveCat(c));
            this.checkCats();

            if (this.fruit && --this.fruit.time <= 0) this.fruit = null;
        },

        // Cats alternate between wandering to their corners and hunting
        isChasing() {
            const t = this.modeTime / 60;
            const rest = Math.max(2, 7 - this.level);
            let edge = 0;
            for (let i = 0; i < 4; i++) {
                edge += i < 2 ? rest : rest * 0.7;
                if (t < edge) return false;
                edge += 20;
                if (t < edge) return true;
            }
            return true;
        },

        steer(x, y) {
            if (this.player) this.player.want = { x, y };
        },

        reverse(m) {
            if (m.mode !== 'roam' || (!m.dx && !m.dy)) return;
            m.x = wrap(m.x + m.dx);
            m.y += m.dy;
            m.dx = -m.dx;
            m.dy = -m.dy;
            m.p = 1 - m.p;
        },

        movePlayer() {
            const b = this.player;
            const { x: wx, y: wy } = b.want;
            if (wx || wy) {
                if ((b.dx || b.dy) && wx === -b.dx && wy === -b.dy) {
                    b.x = wrap(b.x + b.dx);
                    b.y += b.dy;
                    b.dx = wx;
                    b.dy = wy;
                    b.p = 1 - b.p;
                } else if ((wx !== b.dx || wy !== b.dy) && b.p < 0.28 && this.open(b.x + wx, b.y + wy)) {
                    // Turning a moment late still counts
                    b.dx = wx;
                    b.dy = wy;
                    b.p = 0;
                }
            }
            if (b.dx || b.dy) {
                b.p += PLAYER_SPEED * (this.fright > 0 ? 1.08 : 1);
                b.mouth += 0.35;
                if (b.dx) b.face = b.dx;
                if (b.p >= 1) {
                    b.x = wrap(b.x + b.dx);
                    b.y += b.dy;
                    b.p -= 1;
                    if ((wx || wy) && this.open(b.x + wx, b.y + wy)) {
                        b.dx = wx;
                        b.dy = wy;
                    }
                    if (!this.open(b.x + b.dx, b.y + b.dy)) {
                        b.dx = b.dy = 0;
                        b.p = 0;
                    }
                }
            }
            const angle = b.dy * Math.PI / 2;
            b.angle += (angle - b.angle) * 0.4;
        },

        eat() {
            const b = this.player;
            const x = wrap(Math.round(b.x + b.dx * b.p));
            const y = Math.round(b.y + b.dy * b.p);
            const t = this.tiles[y][x];
            const s = this.tile;
            const px = this.ox + (x + 0.5) * s;
            const py = this.oy + (y + 0.5) * s;

            if (t === '.' || t === 'o') {
                this.tiles[y][x] = ' ';
                this.lemonsLeft--;
                if (t === '.') {
                    this.addScore(10);
                    sfx.chomp(this.lemonsLeft % 2);
                    fx.burst(px, py, 3, '#ffe45c', { speed: 1.6, size: 2, life: 16 });
                } else {
                    this.addScore(50);
                    this.scareCats();
                    fx.ring(px, py, '#ffb347', s * 5);
                    fx.burst(px, py, 14, ['#ffb347', '#ffe45c', '#ff7a3d'], { speed: 4, life: 26 });
                    fx.shake(3);
                    sfx.mango();
                    Arcade.buzz(25);
                }
                const eaten = this.lemonsTotal - this.lemonsLeft;
                if (eaten === Math.floor(this.lemonsTotal * 0.35) || eaten === Math.floor(this.lemonsTotal * 0.7)) {
                    const [char, points] = FRUITS[Math.min(FRUITS.length - 1, this.level - 1)];
                    this.fruit = { char, points, time: 570 };
                }
                if (this.lemonsLeft === 0) this.clearLevel();
            }
            if (this.fruit && x === FRUIT_AT.x && y === FRUIT_AT.y) {
                this.addScore(this.fruit.points);
                fx.popup(px, py, `+${this.fruit.points}`, '#ff8fc2', 20);
                fx.burst(px, py, 14, ['#ff8fc2', '#fff'], { speed: 4 });
                sfx.fruit();
                this.fruit = null;
            }
        },

        addScore(n) {
            this.score += n;
            if (!this.gotExtra && this.score >= EXTRA_LIFE) {
                this.gotExtra = true;
                this.lives++;
                fx.say('EXTRA PARROT!', '#7dff9a', '', 90);
                sfx.fruit();
            }
            this.updateHUD();
        },

        scareCats() {
            this.fright = this.frightTotal = Math.max(150, 440 - this.level * 30);
            this.chain = 0;
            sound.tempo = 1.25;
            this.cats.forEach(c => {
                if (c.mode === 'eaten' || c.mode === 'entering') return;
                c.scared = true;
                this.reverse(c);
            });
        },

        moveCat(c) {
            if (c.mode === 'house') {
                c.dy = Math.sin(this.time * 0.12 + c.i) > 0 ? -1 : 1; // eyes only
                if (--c.timer <= 0) c.mode = 'leaving';
                return;
            }
            if (c.mode === 'leaving' || c.mode === 'entering') {
                // Straight line through the door: centre first, then up; reversed to go in
                const v = c.mode === 'leaving' ? 0.05 : 0.13;
                const gy = c.mode === 'leaving' ? DOOR.y : 9;
                c.dx = Math.sign(DOOR.x - c.x);
                if (Math.abs(c.x - DOOR.x) > v) { c.x += c.dx * v; c.dy = 0; return; }
                c.x = DOOR.x;
                c.dx = 0;
                c.dy = Math.sign(gy - c.y);
                if (Math.abs(c.y - gy) > v) { c.y += c.dy * v; return; }
                c.y = gy;
                if (c.mode === 'entering') {
                    c.mode = 'leaving';
                    c.scared = false;
                    return;
                }
                c.mode = 'roam';
                c.p = 0;
                c.dx = Math.random() < 0.5 ? -1 : 1;
                c.dy = 0;
                return;
            }

            const inTunnel = c.y === 9 && (c.x < 3 || c.x > 15);
            const hunting = Math.min(0.121, 0.1 + this.level * 0.004);
            c.p += c.mode === 'eaten' ? 0.24 : c.scared ? 0.062 : inTunnel ? 0.065 : hunting;
            if (c.p < 1) return;
            c.p -= 1;
            c.x = wrap(c.x + c.dx);
            c.y += c.dy;

            if (c.mode === 'eaten' && c.x === DOOR.x && c.y === DOOR.y) {
                c.mode = 'entering';
                c.p = 0;
                return;
            }
            this.chooseTurn(c);
        },

        chooseTurn(c) {
            const ways = DIRS.filter(d => this.open(c.x + d.x, c.y + d.y) &&
                (c.mode === 'eaten' || d.x !== -c.dx || d.y !== -c.dy));
            let best;
            if (!ways.length) {
                best = { x: -c.dx, y: -c.dy };
            } else if (c.mode === 'eaten') {
                const cost = d => this.homeward[c.y + d.y][wrap(c.x + d.x)];
                best = ways.reduce((a, b) => (cost(b) < cost(a) ? b : a));
            } else if (c.scared) {
                best = pick(ways);
            } else {
                const t = this.wasChasing ? this.target(c) : c.corner;
                const cost = d => dist2(c.x + d.x, c.y + d.y, t.x, t.y);
                best = ways.reduce((a, b) => (cost(b) < cost(a) ? b : a));
            }
            c.dx = best.x;
            c.dy = best.y;
        },

        target(c) {
            const b = this.player;
            switch (c.id) {
                case 'ambush': return { x: b.x + b.dx * 4, y: b.y + b.dy * 4 };
                case 'flank': { // opposite side of the player from Ginger
                    const lead = this.cats[0];
                    return { x: 2 * (b.x + b.dx * 2) - lead.x, y: 2 * (b.y + b.dy * 2) - lead.y };
                }
                case 'shy': return dist2(c.x, c.y, b.x, b.y) > 49 ? b : c.corner;
                default: return b;
            }
        },

        checkCats() {
            const b = this.player;
            const bx = b.x + b.dx * b.p, by = b.y + b.dy * b.p;
            for (const c of this.cats) {
                if (c.mode !== 'roam') continue;
                const cx = c.x + c.dx * c.p, cy = c.y + c.dy * c.p;
                if (dist2(bx, by, cx, cy) > 0.42) continue;
                if (!c.scared) { this.die(); return; }

                c.scared = false;
                c.mode = 'eaten';
                const points = 200 * Math.pow(2, Math.min(this.chain, 3));
                sfx.cat(this.chain);
                this.chain++;
                this.catsEaten++;
                this.addScore(points);
                const px = this.ox + (cx + 0.5) * this.tile, py = this.oy + (cy + 0.5) * this.tile;
                fx.popup(px, py - 10, `+${points}`, '#7df3ff', 18 + this.chain * 3);
                fx.burst(px, py, 18, [c.color, '#fff'], { speed: 5 });
                fx.ring(px, py, c.color, this.tile * 3);
                fx.shake(5);
                Arcade.freeze(14);
                Arcade.buzz(35);
            }
        },

        die() {
            this.state = 'dying';
            this.deathStart = this.time;
            this.lives--;
            sound.playSong(null);
            sfx.death();
            fx.shake(8);
            Arcade.freeze(18);
            Arcade.buzz([60, 40, 90]);
            const b = this.player;
            Arcade.after(45, () => fx.burst(
                this.ox + (b.x + b.dx * b.p + 0.5) * this.tile, this.oy + (b.y + b.dy * b.p + 0.5) * this.tile,
                26, ['#35d04c', '#ff5a5a', '#3f8cff', '#ffd93b'], { speed: 4, life: 50, gravity: 0.05 }));
            Arcade.after(100, () => {
                this.updateHUD();
                if (this.lives > 0) this.resetActors();
                else this.gameOver();
            });
        },

        clearLevel() {
            this.state = 'cleared';
            this.clearedAt = this.time;
            sound.playSong(null);
            sfx.level();
            Arcade.buzz([30, 30, 30, 30, 80]);
            fx.say('ALL LEMONS EATEN!', '#ffd93b', '+500', 110);
            this.addScore(500);
            Arcade.after(130, () => {
                this.level++;
                this.loadLevel();
            });
        },

        gameOver() {
            this.state = 'over';
            Arcade.showGameOver({
                score: this.score,
                key: 'lemonChomperHighScore',
                stats: [['Level', this.level], ['Cats chased off', this.catsEaten]]
            });
        },

        updateHUD() {
            document.getElementById('score').textContent = this.score.toLocaleString();
            document.getElementById('level').textContent = `Level ${this.level}`;
            document.getElementById('lives').textContent = '🦜'.repeat(Math.max(0, this.lives));
        },

        // ---------- Drawing ----------
        // Walls are drawn once per level as rounded neon outlines
        paintWalls() {
            const res = view.dpr;
            const s = this.tile;
            const make = color => {
                const c = document.createElement('canvas');
                c.width = Math.ceil(s * COLS * res);
                c.height = Math.ceil(s * ROWS * res);
                const g = c.getContext('2d');
                g.scale(res * s, res * s);
                g.lineCap = 'round';
                g.lineJoin = 'round';
                const wall = (x, y) => this.tiles[y] && this.tiles[y][x] === '#';
                const trace = () => {
                    g.beginPath();
                    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
                        if (!wall(x, y)) continue;
                        g.moveTo(x + 0.5, y + 0.5);
                        g.lineTo(x + 0.5, y + 0.5);
                        if (wall(x + 1, y)) { g.moveTo(x + 0.5, y + 0.5); g.lineTo(x + 1.5, y + 0.5); }
                        if (wall(x, y + 1)) { g.moveTo(x + 0.5, y + 0.5); g.lineTo(x + 0.5, y + 1.5); }
                        if (wall(x + 1, y) && wall(x, y + 1) && wall(x + 1, y + 1)) g.rect(x + 0.5, y + 0.5, 1, 1);
                    }
                    g.stroke();
                };
                const pal = PALETTES[(this.level - 1) % PALETTES.length];
                g.shadowColor = color || pal.wall;
                g.shadowBlur = s * 0.35 * res;
                g.strokeStyle = color || pal.wall;
                g.lineWidth = 0.66;
                trace();
                g.shadowBlur = 0;
                g.strokeStyle = pal.fill;
                g.lineWidth = 0.46;
                trace();
                return c;
            };
            this.walls = make();
            this.wallsLit = make('#ffffff');
        },

        draw(ctx) {
            const { w, h, tile: s, ox, oy } = this;
            ctx.fillStyle = '#07071a';
            ctx.fillRect(-20, -20, w + 40, h + 40);

            const flash = this.state === 'cleared' && Math.floor((this.time - this.clearedAt) / 12) % 2 === 1;
            ctx.drawImage(flash ? this.wallsLit : this.walls, ox, oy, s * COLS, s * ROWS);

            ctx.save();
            ctx.beginPath();
            ctx.rect(ox, oy, s * COLS, s * ROWS);
            ctx.clip();
            ctx.translate(ox, oy);
            ctx.scale(s, s);

            ctx.fillStyle = '#ffb3d6';
            ctx.fillRect(9, 8.42, 1, 0.16);

            for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
                const t = this.tiles[y][x];
                if (t === '.') Arcade.emoji(ctx, '🍋', x + 0.5, y + 0.5, 0.46);
                else if (t === 'o') Arcade.emoji(ctx, '🥭', x + 0.5, y + 0.5, 0.88 + Math.sin(this.time * 0.1) * 0.14);
            }
            if (this.fruit && (this.fruit.time > 120 || this.time % 16 < 10)) {
                Arcade.emoji(ctx, this.fruit.char, FRUIT_AT.x + 0.5, FRUIT_AT.y + 0.5 + Math.sin(this.time * 0.1) * 0.06, 1);
            }

            const hideCats = this.state === 'cleared' || (this.state === 'dying' && this.time - this.deathStart > 5);
            if (this.player) this.drawPolly(ctx);
            if (!hideCats) this.cats.forEach(c => this.drawCat(ctx, c));
            ctx.restore();

            fx.draw(ctx);
            if (this.state === 'ready') {
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.font = `900 ${s * 1.05}px ${Arcade.FONT}`;
                ctx.lineWidth = 5;
                ctx.lineJoin = 'round';
                ctx.strokeStyle = '#07071a';
                ctx.strokeText('READY!', ox + 9.5 * s, oy + 11.55 * s);
                ctx.fillStyle = '#ffd93b';
                ctx.fillText('READY!', ox + 9.5 * s, oy + 11.55 * s);
            }
        },

        drawPolly(ctx) {
            const b = this.player;
            let size = 1.12;
            let spin = 0;
            if (this.state === 'dying') {
                const k = clamp((this.time - this.deathStart) / 45, 0, 1);
                size *= 1 - k;
                spin = k * 9;
                if (k >= 1) return;
            }
            ctx.save();
            ctx.translate(b.x + b.dx * b.p + 0.5, b.y + b.dy * b.p + 0.5);
            ctx.scale(size * b.face, size);
            ctx.rotate(b.angle + spin);
            const open = b.dx || b.dy ? (0.5 + 0.5 * Math.sin(b.mouth)) * 0.55 : 0.12;
            const circle = (x, y, r, color) => {
                ctx.fillStyle = color;
                ctx.beginPath();
                ctx.arc(x, y, r, 0, Math.PI * 2);
                ctx.fill();
            };
            const oval = (x, y, rx, ry, a, color) => {
                ctx.fillStyle = color;
                ctx.beginPath();
                ctx.ellipse(x, y, rx, ry, a, 0, Math.PI * 2);
                ctx.fill();
            };
            if (this.fright > 0) circle(0, 0, 0.6 + Math.sin(this.time * 0.25) * 0.04, 'rgba(255,190,60,0.28)');
            // Tail, crest, body
            oval(-0.46, 0.1, 0.24, 0.09, 0.3, '#3f8cff');
            oval(-0.44, 0, 0.22, 0.08, 0, '#ff4d4d');
            oval(-0.12, -0.4, 0.09, 0.17, -0.6, '#ff4d4d');
            oval(0, -0.43, 0.08, 0.15, -0.1, '#ffb02e');
            circle(0, 0, 0.42, '#2fc648');
            oval(0.02, 0.14, 0.26, 0.24, 0, '#a5ec5b');
            // Wing flaps while moving
            const flap = Math.sin(b.mouth) * 0.35;
            ctx.save();
            ctx.translate(-0.12, 0.04);
            ctx.rotate(flap);
            oval(-0.1, 0.06, 0.24, 0.14, 0.35, '#1d8f3a');
            oval(-0.16, 0.12, 0.16, 0.07, 0.35, '#3f8cff');
            ctx.restore();
            // Beak: two halves that open around the direction of travel
            ctx.fillStyle = '#ff9d2e';
            ctx.beginPath();
            ctx.moveTo(0.26, -0.16);
            ctx.quadraticCurveTo(0.62, -0.18 - open * 0.45, 0.6, 0.1 - open * 0.62);
            ctx.quadraticCurveTo(0.45, 0 - open * 0.2, 0.28, 0.04);
            ctx.fill();
            ctx.fillStyle = '#d9731a';
            ctx.beginPath();
            ctx.moveTo(0.28, 0.02);
            ctx.lineTo(0.5, 0.1 + open * 0.42);
            ctx.quadraticCurveTo(0.34, 0.22 + open * 0.2, 0.22, 0.14);
            ctx.fill();
            // Eye
            circle(0.13, -0.16, 0.13, '#fff');
            circle(0.17, -0.16, 0.07, '#16161c');
            circle(0.19, -0.19, 0.025, '#fff');
            ctx.restore();
        },

        drawCat(ctx, c) {
            const roam = c.mode === 'roam' || c.mode === 'eaten';
            const x = c.x + (roam ? c.dx * c.p : 0) + 0.5;
            const bob = c.mode === 'house' ? Math.sin(this.time * 0.12 + c.i) * 0.12 : Math.abs(Math.sin(this.time * 0.2 + c.i)) * -0.05;
            const y = c.y + (roam ? c.dy * c.p : 0) + 0.5 + bob;
            const gone = c.mode === 'eaten' || c.mode === 'entering';
            const ending = this.fright < 120 && Math.floor(this.fright / 12) % 2 === 0;
            const body = c.scared ? (ending ? '#f2f2ff' : '#3e57e8') : c.color;
            const dark = c.scared ? (ending ? '#ff6b6b' : '#2438a8') : c.dark;

            ctx.save();
            ctx.translate(x, y);
            ctx.scale(1.12, 1.12);
            if (!gone) {
                ctx.fillStyle = body;
                for (const k of [-1, 1]) {
                    ctx.beginPath();
                    ctx.moveTo(k * 0.42, -0.04);
                    ctx.lineTo(k * 0.38, -0.5);
                    ctx.lineTo(k * 0.05, -0.32);
                    ctx.fill();
                }
                ctx.fillStyle = dark;
                for (const k of [-1, 1]) {
                    ctx.beginPath();
                    ctx.moveTo(k * 0.34, -0.2);
                    ctx.lineTo(k * 0.33, -0.4);
                    ctx.lineTo(k * 0.17, -0.3);
                    ctx.fill();
                }
                ctx.fillStyle = body;
                ctx.beginPath();
                ctx.ellipse(0, 0.04, 0.45, 0.39, 0, 0, Math.PI * 2);
                ctx.fill();
                ctx.strokeStyle = dark;
                ctx.lineWidth = 0.05;
                ctx.lineCap = 'round';
                ctx.beginPath();
                for (const k of [-0.1, 0, 0.1]) { ctx.moveTo(k, -0.32); ctx.lineTo(k * 0.8, -0.2); }
                ctx.stroke();
            }
            if (c.scared) {
                ctx.fillStyle = ending ? '#ff4d4d' : '#ffe9c4';
                ctx.beginPath();
                ctx.arc(-0.16, -0.02, 0.06, 0, Math.PI * 2);
                ctx.arc(0.16, -0.02, 0.06, 0, Math.PI * 2);
                ctx.fill();
                ctx.strokeStyle = ctx.fillStyle;
                ctx.lineWidth = 0.05;
                ctx.beginPath();
                for (let i = 0; i <= 6; i++) ctx.lineTo(-0.24 + i * 0.08, 0.22 + (i % 2 ? -0.05 : 0.03));
                ctx.stroke();
            } else {
                for (const k of [-1, 1]) {
                    ctx.fillStyle = '#fff';
                    ctx.beginPath();
                    ctx.ellipse(k * 0.18, -0.02, 0.13, 0.15, 0, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.fillStyle = '#18182a';
                    ctx.beginPath();
                    ctx.ellipse(k * 0.18 + c.dx * 0.05, -0.02 + c.dy * 0.06, 0.055, 0.1, 0, 0, Math.PI * 2);
                    ctx.fill();
                }
                if (!gone) {
                    ctx.fillStyle = '#ff7f9c';
                    ctx.beginPath();
                    ctx.moveTo(-0.05, 0.14); ctx.lineTo(0.05, 0.14); ctx.lineTo(0, 0.2);
                    ctx.fill();
                    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
                    ctx.lineWidth = 0.025;
                    ctx.beginPath();
                    for (const k of [-1, 1]) {
                        ctx.moveTo(k * 0.18, 0.2); ctx.lineTo(k * 0.52, 0.14);
                        ctx.moveTo(k * 0.18, 0.24); ctx.lineTo(k * 0.52, 0.28);
                    }
                    ctx.stroke();
                }
            }
            ctx.restore();
        }
    };

    game.mazes = MAZES;
    Arcade.run(game);
    game.updateHUD();

    // ---------- Input ----------
    // Swipes fire as soon as the finger moves far enough and can be chained
    // without lifting.
    let swipe = null;
    view.canvas.addEventListener('pointerdown', e => { e.preventDefault(); swipe = { id: e.pointerId, x: e.clientX, y: e.clientY }; });
    window.addEventListener('pointermove', e => {
        if (!swipe || e.pointerId !== swipe.id) return;
        const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 18) return;
        if (Math.abs(dx) > Math.abs(dy)) game.steer(Math.sign(dx), 0);
        else game.steer(0, Math.sign(dy));
        swipe.x = e.clientX;
        swipe.y = e.clientY;
    });
    const endSwipe = e => { if (swipe && e.pointerId === swipe.id) swipe = null; };
    window.addEventListener('pointerup', endSwipe);
    window.addEventListener('pointercancel', endSwipe);

    const pad = document.getElementById('dpad');
    const arms = {};
    for (const k of ['up', 'down', 'left', 'right']) arms[k] = pad.querySelector(`.${k}`);
    const lightPad = name => { for (const k in arms) arms[k].classList.toggle('on', k === name); };
    const usePad = e => {
        const r = pad.getBoundingClientRect();
        const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
        if (Math.hypot(dx, dy) < 12) return;
        const [name, x, y] = Math.abs(dx) > Math.abs(dy)
            ? (dx > 0 ? ['right', 1, 0] : ['left', -1, 0])
            : (dy > 0 ? ['down', 0, 1] : ['up', 0, -1]);
        game.steer(x, y);
        lightPad(name);
    };
    pad.addEventListener('pointerdown', e => { e.preventDefault(); pad.setPointerCapture(e.pointerId); usePad(e); });
    pad.addEventListener('pointermove', e => { if (e.buttons || e.pointerType === 'touch') usePad(e); });
    pad.addEventListener('pointerup', () => lightPad(null));
    pad.addEventListener('pointercancel', () => lightPad(null));

    const KEYS = {
        ArrowUp: [0, -1], w: [0, -1], W: [0, -1], ArrowDown: [0, 1], s: [0, 1], S: [0, 1],
        ArrowLeft: [-1, 0], a: [-1, 0], A: [-1, 0], ArrowRight: [1, 0], d: [1, 0], D: [1, 0]
    };
    document.addEventListener('keydown', e => {
        if (!KEYS[e.key]) return;
        e.preventDefault();
        game.steer(...KEYS[e.key]);
    });
})();
