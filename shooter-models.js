// ============================================
// SPACE LANE SHOOTER - voxel models
// Each model is a function from a position (measured from its middle) to a colour.
// Ships point up the lane (-y). Faces look out of the top (+z) so that they can
// be stood up towards the camera.
// ============================================
(function () {
    const { Model, GLOW } = Voxel;
    const { abs, hypot, sin, cos, atan2, floor, max, min, PI } = Math;
    const lerp = (a, b, t) => a + (b - a) * t;
    const sat = v => max(0, min(1, v));
    const lit = c => c + GLOW;
    const cache = new Map();
    const make = (key, fn) => () => { if (!cache.has(key)) cache.set(key, fn()); return cache.get(key); };
    // Cheap repeatable noise
    const noise = (x, y, z) => sin(x * 1.7 + 3.1 * z) * cos(y * 1.3 - x * 0.7) + sin(z * 2.1 + y * 0.9) * 0.6;
    const hash = (a, b, c = 0) => { const v = sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return v - floor(v); };

    // ---------- Ships ----------
    const ships = {
        fighter: () => new Model(33, 34, 11, (x, y, z) => {
            const a = abs(x);
            const r = lerp(0.8, 4.2, sat((y + 17) / 13)) * (y > 10 ? 0.85 : 1);
            if (y > -6 && y < 3 && z > 0.5 && (a / 2.7) ** 2 + ((z - 1.5) / 3.4) ** 2 + ((y + 1.5) / 4.6) ** 2 < 1) return y < -2 ? lit(0x9af4ff) : 0x2aa8e0;
            if (y < 14 && (a / r) ** 2 + (z / (r * 0.85)) ** 2 < 1) return y < -11 ? 0xe8354a : abs(a - 2.5) < 0.6 && z > 0 ? 0x9fb2cc : 0xf0f5ff;
            if (a > 5 && a < 7 && z > -1 && z < 5.2 && y > 6 + z * 0.8 && y < 15) return z > 3 ? 0xff4a5e : 0xd8e2f2;
            if (a > 14 && a < 16.5 && abs(z + 1) < 1.2 && y > -7 && y < 11) return y < -5 ? lit(0xff8a5a) : 0x6a7a94;
            if (abs(z + 1) < 1 && a < 15 && y > a * 0.62 - 1 && y < 12 - a * 0.12) return a > 9 && a < 12 ? 0xe8354a : y > 9 - a * 0.12 ? 0x7f8fa8 : 0xd3deee;
            if (a > 1.2 && a < 5.4 && abs(z) < 2.2 && y > 8 && y < 16) return y > 15 ? lit(0xffb347) : 0x4c5a72;
            return null;
        }),
        warrior: () => new Model(35, 35, 13, (x, y, z) => {
            const r = hypot(x, y), t = atan2(y, x);
            if (z > 0 && (r / 6.5) ** 2 + ((z - 0.5) / 6) ** 2 < 1) return z > 3.5 ? lit(0xc8ffe8) : 0x35d8a0;
            const thick = 3.6 * (1 - (r / 17.5) ** 2) + 0.7;
            if (r < 17.4 && abs(z + 1) < thick) {
                if (r > 14 && abs(z + 1) < 1) return (floor((t + PI) / (PI / 8)) % 2) ? lit(0xffd54f) : 0x6a7590;
                if (r > 8 && r < 9.3) return 0x4d5874;
                return z < -1 ? 0x59647f : (abs(sin(t * 4)) < 0.12 ? 0x7d8aa6 : 0xb9c5dc);
            }
            if (r < 5 && z < -3 && z > -6) return lit(0x5ce0ff);
            return null;
        }),
        blaster: () => new Model(33, 34, 11, (x, y, z) => {
            const a = abs(x);
            if (a > 8 && a < 13 && hypot(a - 10.5, z) < 2.7 && y > -15 && y < 14) return y < -13 ? lit(0xffe27a) : y > 12.5 ? lit(0xff7a1a) : (floor(y + 20) % 6 < 1 ? 0x5a2410 : 0xe8601c);
            if ((a / 4.5) ** 2 + (z / 3.8) ** 2 + ((y - 1) / 13) ** 2 < 1) return z > 1.4 && y < 0 && y > -7 ? lit(0xfff0a0) : a < 1 ? 0xffd54f : 0xc23a14;
            if (abs(z) < 1 && a < 10 && y > -1 + a * 0.1 && y < 9) return 0x8a2c10;
            if (abs(z) < 0.9 && a >= 13 && y > a - 11 && y < 11) return 0xffb03c;
            return null;
        }),
        phantom: () => new Model(35, 28, 9, (x, y, z) => {
            const a = abs(x);
            const front = -13 + a * 1.05, back = 5 + (a < 5 ? a * 0.9 : a < 11 ? 9.5 - a * 0.9 : (a - 11) * 1.1);
            const thick = max(0.6, 3.6 * (1 - a / 15));
            if (y > front && y < back && abs(z) < thick) {
                if (z > 0.5 && a < 1.8 && y > -8 && y < -2) return lit(0xd9a6ff);
                if (y - front < 1.5) return lit(0x9a5cff);
                if (y > back - 1.2 && a < 8) return lit(0xc08bff);
                return (floor(a / 3) + floor((y + 20) / 4)) % 2 ? 0x3a3358 : 0x2c2646;
            }
            return null;
        }),
        dragon: () => new Model(37, 38, 13, (x, y, z) => {
            const a = abs(x);
            if (y < -10 && (a / 4) ** 2 + (z / 3.4) ** 2 + ((y + 13.5) / 5) ** 2 < 1) return a > 1.5 && a < 3 && z > 1.2 && y < -13 && y > -16 ? lit(0xfff04a) : y < -16.5 ? 0x9be04a : 0x3fae48;
            if (a > 1.6 && a < 3.2 && y > -11 && y < -6 && z > 1.5 && z < 6 && abs(y + 11 - (z - 1.5)) < 1.4) return 0xffe6a8;
            const r = y < 4 ? lerp(3, 4.4, sat((y + 10) / 8)) : lerp(4.4, 0.8, sat((y - 4) / 13));
            if (y >= -10 && y < 17 && (a / r) ** 2 + (z / r) ** 2 < 1) return z < -r * 0.4 ? 0xd9e67a : floor(y + 30) % 4 === 0 && a < 1 ? 0xffb03c : 0x2f9a42;
            if (y > 13 && a < 4 && a < 18.5 - y + 1 && abs(z) < 1) return 0xff7a2c;
            const lift = (a - 4) * 0.28;
            if (a > 3 && a < 18 && abs(z - lift) < 1 && y > -6 + abs(a - 11) * 0.5 && y < 7 + 2.5 * abs(sin(a * 0.62)) - a * 0.18) return floor(a) % 5 === 0 ? 0x1f7434 : 0x7fd44a;
            return null;
        }),
        star: () => new Model(35, 35, 11, (x, y, z) => {
            const r = hypot(x, y), t = atan2(x, -y);
            const k = abs(((t / (2 * PI / 5) + 10.5) % 1) - 0.5) * 2;
            const edge = lerp(7.5, 17.4, k ** 1.25 * 0.6 + k * 0.4);
            const thick = 4.6 * (1 - r / edge) + 0.7;
            if (r < 3.4 && z > 0 && z < 5) return lit(0xffffff);
            if (r < edge && abs(z) < thick) return r > edge - 1.6 ? 0xfff2b0 : k > 0.82 ? lit(0xffe680) : 0xffb91e;
            return null;
        })
    };

    // ---------- Flat pixel art made solid ----------
    // rows: strings; key: character -> colour. Rounded towards the edges.
    function extrude(rows, scale, depth, key, round = 1) {
        const H = rows.length, W = rows[0].length;
        const at = (i, j) => (i < 0 || j < 0 || i >= W || j >= H ? '.' : rows[j][i]);
        return new Model(W * scale, H * scale, depth, (x, y, z) => {
            const px = x + W * scale / 2, py = y + H * scale / 2;
            const c = at(floor(px / scale), floor(py / scale));
            if (c === '.') return null;
            if (round && abs(z) > depth / 2 - 1) {
                for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (at(floor((px + a) / scale), floor((py + b) / scale)) === '.') return null;
            }
            const v = key[c];
            return typeof v === 'function' ? v(x, y, z) : v;
        });
    }

    const enemies = {
        invader0: () => extrude([
            '...b...b...',
            '....b.b....',
            '...aaaaa...',
            '..aeeaeea..',
            '.aaeeaeeaa.',
            'aaaaaaaaaaa',
            'b.aaaaaaa.b',
            'b.a.....a.b',
            '...cc.cc...'], 2, 8, invKey),
        invader1: () => extrude([
            '...b...b...',
            'b...b.b...b',
            'b..aaaaa..b',
            'b.aeeaeea.b',
            'aaaeeaeeaaa',
            '.aaaaaaaaa.',
            '..aaaaaaa..',
            '...a...a...',
            '..c.....c..'], 2, 8, invKey),
        bat: () => new Model(13, 18, 11, (x, y, z) => {
            const a = abs(x);
            if (a > 0.8 && a < 3 && y < 5 && y > 1 && hypot(a - 2, y - 3.5) < 1.5 && z > 1.5) return lit(0xff4a4a);
            if ((a / 5) ** 2 + ((y - 3) / 5) ** 2 + (z / 5) ** 2 < 1) return 0x7a5cd8;
            if ((a / 4) ** 2 + ((y + 3) / 6) ** 2 + (z / 4) ** 2 < 1) return 0x4a3aa0;
            if (a > 2 && a < 5 && z > 2 && z < 5.4 && abs(y - 1) < 2 - (z - 2) * 0.4) return 0xb48cff;
            if (a > 0.8 && a < 2.2 && y > 7 && z < 0 && z > -3) return 0xffffff;
            return null;
        }),
        wing: () => new Model(18, 16, 2, (x, y) => {
            const a = x + 9; // hinge at the left edge
            const back = 3 + 3.2 * abs(sin(a * 0.52)) - a * 0.1, front = -5 + a * 0.12 - (a > 12 ? 0 : sin(a * 0.26) * 2.4);
            if (y > front && y < back) return y < front + 1.6 ? 0xb48cff : floor(a) % 6 === 0 ? 0x8a6cf0 : 0x5a42b8;
            return null;
        }, [-9, 0, 0]),
        robot: () => new Model(24, 24, 15, (x, y, z) => {
            const a = abs(x);
            if (a < 1 && y < -9 && abs(z) < 1) return y < -11 ? lit(0xff4a5e) : 0x8ea2ba;
            if (a < 7.5 && y > -9.5 && y < 0 && abs(z) < 5.4) {
                if (z > 4 && y > -7 && y < -3 && a > 1.5 && a < 5.5) return lit(0x46f0ff);
                if (z > 4 && y > -2.2 && a < 4.5) return floor(x + 20) % 2 ? 0x24303f : 0xdfe9f5;
                return y < -8 ? 0xb4c4d8 : 0x8ea2ba;
            }
            if (a < 9.5 && y >= 0 && y < 9 && abs(z) < 6) {
                if (z > 4.8 && hypot(x, y - 4) < 2.6) return lit(0xffb03c);
                return y < 1.4 ? 0x3c4a60 : (a > 7.5 ? 0x5a6c86 : 0x71859f);
            }
            if (a > 9.5 && a < 12 && y > 0 && y < 8 && abs(z) < 3) return 0xf2a53a;
            if (a > 9.8 && a < 11.8 && y >= 6 && y < 12 && abs(z) < 2) return y > 10.5 ? lit(0xff5c6c) : 0x3c4a60;
            if (a > 2 && a < 6 && y >= 9 && y < 12 && abs(z) < 3) return lit(0xff8a3c);
            return null;
        }),
        ...Object.fromEntries([0, 1, 2, 3].map(f => [`squid${f}`, () => new Model(26, 30, 15, (x, y, z) => {
            const a = abs(x);
            if (a > 1.6 && a < 6 && z > 2 && hypot(a - 3.8, y - 0.5) < 2.4) return hypot(a - 3.4, y - 1.2) < 1.1 ? 0x1a0510 : lit(0xffffff);
            if ((a / 9.5) ** 2 + ((y + 3) / 11) ** 2 + (z / 7) ** 2 < 1 && y < 5) return y < -9 ? 0xffa0b0 : (hash(floor(x / 3), floor(y / 3)) > 0.8 ? 0xffb8c0 : 0xf0506a);
            if (y >= 4 && y < 15) {
                for (const q of [-7.5, -3, 3, 7.5]) for (const zz of [-3, 3]) {
                    const w = sin(y * 0.55 + f * PI / 2 + q + zz) * 1.4 * (y / 12);
                    if (hypot(x - q - w, z - zz) < 2 - (y - 4) * 0.08) return y > 12.5 ? lit(0xffd0d8) : 0xc83a58;
                }
            }
            return null;
        })])),
        ...Object.fromEntries([0, 1, 2].map(f => [`rock${f}`, () => new Model(20, 20, 20, (x, y, z) => {
            const r = hypot(x, y * (1 + f * 0.12), z * (1.15 - f * 0.1));
            const n = noise(x * 0.32 + f * 5, y * 0.32, z * 0.32 + f);
            if (r > 8.1 + n * 1.25) return null;
            const crater = noise(x * 0.5 + 9 + f, y * 0.5 + 2, z * 0.5);
            return crater > 1 ? 0x5c4636 : n > 0.8 ? 0xc9a884 : hash(x, y, z) > 0.985 ? lit(0xffb35c) : 0x94775c;
        })]))
    };
    function skin(base, tip) { return (x, y, z) => (z > 1 ? base : tip); }
    const invKey = { a: skin(0x9a6cff, 0x6a3fd0), b: 0xd0b0ff, c: 0x6a3fd0, e: (x, y, z) => (z > 1 ? GLOW + 0xfff36a : 0x4a2a9a) };

    // ---------- Bosses ----------
    const bosses = {
        oni: () => new Model(46, 46, 24, (x, y, z) => {
            const a = abs(x);
            // horns
            for (let i = 0; i < 8; i++) {
                const hx = 10 + i * 0.95 + i * i * 0.05, hy = -12 - i * 1.35, r = 3.6 - i * 0.38;
                if (hypot(a - hx, y - hy, z - 2 - i * 0.4) < r) return i > 5 ? 0xffffff : 0xffe2a0;
            }
            // tusks
            if (a > 5.5 && a < 9 && y > 7 && y < 16 && z > 4 && z < 9 && hypot(a - 7.2, z - 6.5) < 2.1 * (y - 6) / 9) return 0xfff6dc;
            const r = (a / 17) ** 2 + ((y - 2) / 17) ** 2 + (z / 10.5) ** 2;
            const brow = a > 2 && a < 14 && abs(y + 6 + a * -0.45 + 3) < 1.9;
            if (brow && r < 1.35 && z > 2) return 0x3a0a0a;
            if (r < 1) {
                if (z > 3) {
                    if (a > 3.4 && a < 11 && abs(y + 1.5 - (a - 7) * -0.35) < 2.1) return a > 6 && a < 8.6 ? 0x2a0505 : lit(0xffe24a);
                    if (abs(y - 12) < 3 && a < 10) return abs(y - 12) > 1.6 && floor(a) % 3 < 2 ? 0xfff6dc : 0x2a0505;
                    if (a < 3.4 && y > 2 && y < 7) return 0xff7a5c;
                    if (a < 1.4 && y < -7) return 0xffb03c;
                }
                return hash(floor(x / 2), floor(y / 2), floor(z / 3)) > 0.85 ? 0xc42a22 : 0xe03c2c;
            }
            if (abs(a - 17.5) < 2.4 && abs(y - 3) < 4 && abs(z) < 3) return 0xb02420;
            // wild hair
            if (y < -9 && y > -18 - 3 * sin(x * 1.1) && a < 9 && z < 4 && z > -8) return 0x2a1420;
            return null;
        }),
        kraken: () => new Model(46, 40, 26, (x, y, z) => {
            const a = abs(x);
            if (a > 3 && a < 13 && z > 4 && hypot(a - 8, y - 6) < 4.4) return hypot(a - 7, y - 7) < 2 ? 0x180818 : hypot(a - 8, y - 6) < 3.6 ? lit(0xfff0a8) : 0x7a1a4a;
            const dome = (a / 17) ** 2 + ((y + 3) / 17) ** 2 + (z / 11.5) ** 2;
            if (dome < 1) return hash(floor(x / 4), floor(y / 4), floor(z / 4)) > 0.78 ? 0xffa6c0 : y < -13 ? 0xff86aa : 0xe04a7e;
            if (y > 6 && y < 17 && a < 13 && abs(z) < 7) return 0xb03268;
            return null;
        }),
        arm: () => new Model(9, 9, 9, (x, y, z) => {
            const r = hypot(x, y, z);
            if (r > 4.5) return null;
            return z > 2.4 && abs(x) < 2.2 ? 0xffc4d4 : 0xd0406f;
        }),
        eye: () => new Model(42, 42, 42, (x, y, z) => {
            const r = hypot(x, y, z);
            if (r > 20.5) return null;
            if (r < 16) return 0x501828;
            const d = hypot(x, y);
            if (z > 0) {
                if (d < 4.6) return 0x05060f;
                if (d < 5.6) return lit(0xffffff);
                if (d < 10.5) return (floor((atan2(y, x) + PI) * 5) % 2) ? lit(0x4ab8ff) : lit(0x2a86e8);
                if (d < 11.8) return 0x123a70;
            }
            const vein = abs(sin(atan2(y, x) * 5 + r + z * 0.35 + sin(z * 0.5) * 1.2));
            return z < 13 && vein < 0.13 ? 0xe0405a : z < -6 ? 0xd890a0 : 0xf3f0f4;
        }),
        jester: () => new Model(50, 48, 24, (x, y, z) => {
            const a = abs(x);
            // three-pointed hat with bells
            for (const [dx, up, c] of [[-1, 0, 0x8a3cf0], [1, 0, 0xffc02a], [0, 1, 0xe8304a]]) {
                for (let i = 0; i < 9; i++) {
                    const hx = dx * (4 + i * 2.1), hy = up ? -10 - i * 1.4 : -9 - i * 1.25 + i * i * 0.21, r = 6.4 - i * 0.55;
                    if (i === 8 && hypot(x - dx * 22, y - (up ? -22 : -3), z) < 2.6) return lit(0xffe680);
                    if (hypot(x - hx, y - hy, z * 0.8) < r) return c;
                }
            }
            const r = (a / 13.5) ** 2 + ((y - 5) / 15) ** 2 + (z / 10) ** 2;
            if (hypot(x, y - 5, z - 9.5) < 3.4) return lit(0xff4040);
            if (r < 1) {
                if (z > 2) {
                    if (a > 3.5 && a < 8.6 && abs(y + 0.5) < 2.4) return a < 6.6 && a > 4.6 ? 0x080818 : lit(0x9affd0);
                    if (a > 5 && a < 7 && y > -6 && y < 6) return 0x3a62e8;
                    const smile = 13.4 - a * a * 0.045;
                    if (a < 9.5 && abs(y - smile) < 2.4) return abs(y - smile) > 1.3 ? 0xd01838 : floor(x + 40) % 3 ? 0xffffff : 0x500818;
                    if (a > 8 && hypot(a - 10, y - 7) < 2.2) return 0xff8aa8;
                }
                return 0xf6f0ec;
            }
            // ruff
            if (y > 14 && y < 21 && a < 15 && abs(z) < 8 - (floor(x + 40) % 4) && a < 15 - abs(y - 17)) return floor((x + 40) / 4) % 2 ? 0xffc02a : 0x8a3cf0;
            return null;
        }),
        skull: () => new Model(42, 48, 26, (x, y, z) => {
            const a = abs(x);
            const inEye = hypot((a - 7) / 1.1, y + 1.5) < 4.7;
            if (inEye && z > 2) return z < 5 ? (hypot(a - 7, y + 1.5) < 2 ? lit(0xff3030) : 0x14060c) : null;
            if (z > 5 && y > 4 && y < 10 && a < (y - 3) * 0.55) return z < 7 ? 0x14060c : null;
            const cran = (a / 17) ** 2 + ((y + 6) / 16) ** 2 + (z / 12) ** 2;
            const cheek = (a / 12.5) ** 2 + ((y - 7) / 8) ** 2 + (z / 10.5) ** 2;
            if (cran < 1 || cheek < 1) {
                if (abs(x - 5 - sin(y * 0.9) * 1.6) < 0.7 && y < -9) return 0x6a6470;
                return z < 0 ? 0xb8b0bc : 0xf2ecdf;
            }
            if (y >= 13 && y < 16.5 && a < 8.5 && z > -4 && z < 8.5) return floor(x + 40) % 3 === 0 ? 0x2a1a22 : 0xfffbea;
            return null;
        }),
        jaw: () => new Model(24, 12, 20, (x, y, z) => {
            const a = abs(x);
            if (y < -2 && a < 8.5 && z > 5 && z < 8.6) return floor(x + 40) % 3 === 0 ? null : 0xfffbea;
            if ((a / 11) ** 2 + (y / 6) ** 2 + (z / 9.5) ** 2 < 1 && y > -3) return 0xddd5c8;
            return null;
        }, [0, -4, -4])
    };

    // ---------- Pickups ----------
    const ICONS = {
        double: ['.##...##.', '.##...##.', '.##...##.', '.##...##.', '.##...##.', '.##...##.', '.##...##.', '.##...##.', '.##...##.'],
        triple: ['#...#...#', '#...#...#', '##..#..##', '.#..#..#.', '.##.#.##.', '..#####..', '....#....', '....#....', '....#....'],
        rapid: ['.....##..', '....##...', '...##....', '..######.', '.....##..', '....##...', '...##....', '..##.....', '..#......'],
        laser: ['....#....', '....#....', '...###...', '...###...', '...###...', '...###...', '...###...', '.#######.', '.#######.'],
        spread: ['#..#.#..#', '.#.....#.', '...#.#...', '#...#...#', '.#.###.#.', '...###...', '....#....', '...###...', '...###...'],
        homing: ['....#....', '..#####..', '.#..#..#.', '.#.....#.', '###.#.###', '.#.....#.', '.#..#..#.', '..#####..', '....#....'],
        plasma: ['..#####..', '.#######.', '##..#####', '##.######', '#########', '#########', '#########', '.#######.', '..#####..'],
        piercing: ['....#....', '...###...', '..#####..', '....#....', '....#....', '....#....', '....#....', '..#####..', '....#....'],
        burst: ['#...#...#', '.#..#..#.', '..#...#..', '....#....', '##.###.##', '....#....', '..#...#..', '.#..#..#.', '#...#...#'],
        health: ['.##...##.', '####.####', '#########', '#########', '#########', '.#######.', '..#####..', '...###...', '....#....'],
        maxhealth: ['.##...##.', '####.####', '####.####', '##.....##', '####.####', '.###.###.', '..#####..', '...###...', '....#....'],
        shield: ['#########', '#########', '##..#..##', '##..#..##', '##.....##', '.##...##.', '.###.###.', '..#####..', '....#....'],
        bomb: ['......##.', '.....#..#', '....#....', '..#####..', '.##.####.', '.#.#####.', '.#######.', '.#######.', '..#####..'],
        lock: ['..#####..', '..#...#..', '..#...#..', '.#######.', '.#######.', '.###.###.', '.###.###.', '.#######.', '.#######.']
    };

    function coin(icon, color) {
        const rows = ICONS[icon];
        const dark = ((color >> 17) & 0x3f) << 16 | ((color >> 9) & 0x3f) << 8 | ((color >> 1) & 0x3f);
        return new Model(17, 17, 5, (x, y, z) => {
            const a = abs(x), b = abs(y);
            if (max(a, b) > 8.5 || a + b > 13.5) return null;
            const rim = max(a, b) > 7 || a + b > 11.8;
            if (rim) return z > -2 && z < 2 ? lit(color) : color;
            if (z > 1 || z < -1) {
                const ch = (rows[floor(y + 4.5)] || '')[floor((z < 0 ? -x : x) + 4.5)];
                if (ch === '#') return lit(0xffffff);
                if (abs(z) > 1.4) return null;
            }
            return dark;
        });
    }

    const items = {
        gem: () => new Model(13, 13, 17, (x, y, z) => {
            const a = abs(x) + abs(y);
            if (a + abs(z) * 0.8 > 6.8) return null;
            return x + y > 0 ? (z > 0 ? lit(0x8ff6ff) : 0x2ab4e0) : z > 0 ? 0x4adcf5 : 0x1a7fc0;
        }),
        ring: () => new Model(34, 5, 34, (x, y, z) => {
            const r = hypot(x, z), t = floor((atan2(z, x) + PI) / (PI / 8));
            if (abs(r - 14.6) > 2.2 || hypot(r - 14.6, y) > 2.6) return null;
            return t % 2 ? lit(0xffd54f) : lit(0xff9a2a);
        }),
        pylon: () => new Model(12, 12, 40, (x, y, z) => {
            const a = max(abs(x), abs(y));
            if (a > (floor(z + 40) % 10 < 2 ? 6 : 4.8)) return null;
            if (floor(z + 40) % 10 === 5 && a > 3.8) return lit(0xff4a5e);
            return floor(z + 40) % 10 < 2 ? 0xd8a83a : 0x4a5470;
        })
    };

    // ---------- Scenery: one set for each sector ----------
    const scenery = {
        city: [0, 1, 2].map(v => () => new Model(12, 12, 18, (x, y, z) => {
            const a = max(abs(x), abs(y)), top = 9 - v * 1.5;
            const size = v === 0 ? (z > 2 ? 3.6 : 5.4) : v === 1 ? 5.4 - max(0, floor((z + 9) / 5)) * 1 : (abs(x) < 2 || abs(y) < 2 ? 5.6 : 4.4);
            if (z > top || a > size) return null;
            if (z > top - 1 && a > size - 1) return lit([0x3ac8ff, 0xff5ad0, 0x7a8cff][v]);
            if (a > size - 1 && hash(floor(x + 9), floor(z), floor(y + 9) + v) > 0.8 && floor(z + 20) % 2) return lit(hash(x, z, y) > 0.5 ? 0xffd98a : 0x6ad8ff);
            return z > top - 1 ? 0x33427e : 0x222d62;
        })),
        crystal: [0, 1, 2].map(v => () => new Model(14, 14, 18, (x, y, z) => {
            for (const [cx, cy, lx, ly, hh, r] of [[0, 0, 0.1 * (v - 1), 0.05, 9 - v, 3.2], [3.5, 2, 0.22, 0.12, 2 - v, 2.2], [-3.5, -1.5, -0.24, 0.05, 0 + v, 2.4], [0.5, -4, 0, -0.2, -2 + v, 1.8]]) {
                const t = z + 9, px = x - cx - lx * t, py = y - cy - ly * t;
                const w = r * min(1, (hh - z) / 4);
                if (z < hh && abs(px) + abs(py) * 0.8 < w) return z > hh - 1.6 ? lit(0xffb0f0) : px > 0 ? 0x7a2a80 : 0xb84ab8;
            }
            return hypot(x, y) < 6 && z < -7 ? 0x3a1748 : null;
        })),
        reef: [0, 1, 2].map(v => () => new Model(14, 14, 16, (x, y, z) => {
            const r = hypot(x, y), cap = 3 - v * 2.5;
            if (z >= cap && z < cap + 4.5 && r < 6.8 * Math.sqrt(1 - ((z - cap) / 4.6) ** 2)) return hash(floor(x / 2), floor(y / 2), floor(z / 2)) > 0.76 ? lit(0x9affd8) : [0x1f9a80, 0x2a8a9c, 0x4a9a58][v];
            if (z < cap && r < 1.8 + max(0, -z - 5) * 0.6) return 0x1c5a54;
            return null;
        })),
        forge: [0, 1, 2].map(v => () => new Model(14, 14, 18, (x, y, z) => {
            const r = hypot(x, y) + noise(x * 0.8 + v * 3, y * 0.8, z * 0.4) * 0.7, t = (z + 9) / 18;
            const size = v === 2 ? 6.4 - t * 3.4 : 6.2 * (1 - t) ** 0.8 + 0.6;
            if (z > 8 - v * 2 || r > size) return null;
            if (v === 2 && z > 2.5 && r < 2) return lit(0xffb03c);
            return abs(noise(x * 0.5 + v, y * 0.5, z * 0.5)) < 0.12 ? lit(0xff6a1a) : z > 4 ? 0x7a3c2e : 0x5a2a24;
        })),
        bones: [0, 1, 2].map(v => () => new Model(18, 12, 16, (x, y, z) => {
            if (v === 0) { // ribs
                const r = hypot(x * 0.92, z + 7);
                return floor(y + 20) % 4 < 2 && abs(y) < 5.5 && r > 6 && r < 8 + (z > 5 ? -1 : 0) && z > -8 ? 0x8c8898 : null;
            }
            if (v === 1) return max(abs(x), abs(y)) < 3.6 - (z + 8) * 0.1 && z < 7 ? (z > 5.5 ? lit(0xb0b0ff) : floor(z + 20) % 5 === 0 ? 0x3a3a50 : 0x5a5870) : null;
            const a = abs(x);
            if (y > 3 && a > 1.4 && a < 4.6 && abs(z + 1) < 2) return 0x0c0a14;
            return (a / 6.4) ** 2 + (y / 5.6) ** 2 + ((z + 1.5) / 6.4) ** 2 < 1 ? 0x8a8494 : null;
        }))
    };

    const lazy = (prefix, set) => Object.fromEntries(Object.entries(set).map(([k, fn]) => [k, make(prefix + k, fn)]));
    const ship = lazy('ship-', ships), enemy = lazy('enemy-', enemies), boss = lazy('boss-', bosses), item = lazy('item-', items);
    const coins = new Map();

    window.Models = {
        ICONS,
        ship: id => ship[id](),
        enemy: id => enemy[id](),
        boss: id => boss[id](),
        item: id => item[id](),
        coin(icon, color) {
            const key = icon + color;
            if (!coins.has(key)) coins.set(key, coin(icon, parseInt(color.slice(1), 16)));
            return coins.get(key);
        },
        scenery: (set, i) => make(`scenery-${set}${i}`, scenery[set][i])(),
        // Everything a run can need, built a piece at a time so the menu stays smooth
        warmUp() {
            const jobs = [
                ...Object.values(enemy).map(f => () => f().bake(1, 2)),
                ...Object.values(item).map(f => () => f().bake(1, 2)),
                ...[0, 1, 2].map(i => () => enemy[`rock${i}`]().bake(0)),
                ...Object.keys(scenery).flatMap(set => [0, 1, 2].map(i => () => this.scenery(set, i).bake(1, 2))),
                ...Object.values(boss).map(f => () => f().bake(1, 2))
            ];
            const next = () => {
                const job = jobs.shift();
                if (!job) return;
                job();
                setTimeout(next, 12);
            };
            setTimeout(next, 200);
        },
        // Icon as a small image, for the HUD and menus
        iconURL(icon, color) {
            const c = Voxel.canvas(9, 9), g = c.getContext('2d');
            g.fillStyle = color;
            ICONS[icon].forEach((row, y) => [...row].forEach((ch, x) => { if (ch === '#') g.fillRect(x, y, 1, 1); }));
            return c.toDataURL();
        }
    };
})();
