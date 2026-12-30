// ============================================
// VOXEL - sprite stacking with a real camera
// A model is a small grid of voxels, baked into stacks of 2D slices. Drawing the
// slices one over another, each with its own offset, gives a solid 3D look.
// Every model can be sliced along x, y or z; the stack that faces the camera best
// is used, so a model can turn any way up and the camera can go from straight
// above to right behind the ship.
//
// World: x across the lane, y along it (towards the player), h up.
// Model: the same axes, so z is the side that a top-down camera sees.
// ============================================
(function () {
    'use strict';

    const PX = 4;            // baked pixels per voxel
    const GLOW = 0x1000000;  // add to a colour to keep it unshaded (lights, eyes, lava)

    function canvas(w, h) {
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.ceil(w));
        c.height = Math.max(1, Math.ceil(h));
        return c;
    }

    // ---------- Models ----------
    class Model {
        // color(x, y, z) gets coordinates measured from the middle and returns 0xRRGGBB or null
        constructor(w, d, h, color, pivot = [0, 0, 0]) {
            this.dim = [w, d, h];
            this.pivot = pivot;
            const raw = new Int32Array(w * d * h).fill(-1);
            const at = (x, y, z) => (x < 0 || y < 0 || z < 0 || x >= w || y >= d || z >= h ? -1 : raw[x + w * (y + d * z)]);
            for (let z = 0; z < h; z++) for (let y = 0; y < d; y++) for (let x = 0; x < w; x++) {
                const c = color(x + 0.5 - w / 2, y + 0.5 - d / 2, z + 0.5 - h / 2);
                if (c !== null && c !== undefined && c !== false) raw[x + w * (y + d * z)] = c;
            }
            // Light comes from the top left; crevices are darker
            this.rgb = new Int32Array(raw.length).fill(-1);
            this.surface = [];
            for (let z = 0; z < h; z++) for (let y = 0; y < d; y++) for (let x = 0; x < w; x++) {
                const i = x + w * (y + d * z), c = raw[i];
                if (c < 0) continue;
                const open = (a, b, e) => at(x + a, y + b, z + e) < 0;
                let k = 0.62;
                if (open(0, 0, 1)) k = 1.04;
                else if (open(-1, 0, 0)) k = 0.88;
                else if (open(0, 1, 0)) k = 0.8;
                else if (open(1, 0, 0) || open(0, -1, 0)) k = 0.7;
                let near = 0;
                for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (!open(a, b, 1)) near++;
                if (k > 1) k -= near * 0.045;
                k *= 0.9 + 0.14 * (z + 1) / h + ((x * 7 + y * 13 + z * 5) % 5) * 0.008;
                if (c >= GLOW) k = 1;
                const ch = s => Math.min(255, Math.round(((c >> s) & 255) * k));
                this.rgb[i] = (ch(16) << 16) | (ch(8) << 8) | ch(0);
                if (k > 0.65) this.surface.push([x + 0.5 - w / 2, y + 0.5 - d / 2, z + 0.5 - h / 2, `rgb(${ch(16)},${ch(8)},${ch(0)})`]);
            }
            this.stacks = [];
        }

        // Slices across one axis, side by side in one image
        stack(axis) {
            if (this.stacks[axis]) return this.stacks[axis];
            const [w, d] = this.dim;
            const [ab, ac] = [[1, 2], [0, 2], [0, 1]][axis];
            const n = this.dim[axis], nb = this.dim[ab], nc = this.dim[ac];
            const small = canvas((nb + 2) * n, nc);
            const g = small.getContext('2d');
            const img = g.createImageData(small.width, nc);
            const boxes = [];
            const p = [0, 0, 0];
            for (let i = 0; i < n; i++) {
                let b0 = nb, b1 = -1, c0 = nc, c1 = -1;
                p[axis] = i;
                for (let c = 0; c < nc; c++) for (let b = 0; b < nb; b++) {
                    p[ab] = b;
                    p[ac] = c;
                    const v = this.rgb[p[0] + w * (p[1] + d * p[2])];
                    if (v < 0) continue;
                    const o = (c * small.width + i * (nb + 2) + b) * 4;
                    img.data[o] = v >> 16;
                    img.data[o + 1] = (v >> 8) & 255;
                    img.data[o + 2] = v & 255;
                    img.data[o + 3] = 255;
                    b0 = Math.min(b0, b); b1 = Math.max(b1, b); c0 = Math.min(c0, c); c1 = Math.max(c1, c);
                }
                boxes.push(b1 < 0 ? null : [b0, c0, b1 - b0 + 1, c1 - c0 + 1]);
            }
            g.putImageData(img, 0, 0);
            const big = canvas(small.width * PX, nc * PX);
            const bg = big.getContext('2d');
            bg.imageSmoothingEnabled = false;
            bg.drawImage(small, 0, 0, big.width, big.height);
            return (this.stacks[axis] = { img: big, white: null, n, nb, nc, ab, ac, boxes });
        }

        bake(...axes) { for (const a of axes) this.stack(a); return this; }
    }

    function whiten(stack) {
        const c = canvas(stack.img.width, stack.img.height);
        const g = c.getContext('2d');
        g.drawImage(stack.img, 0, 0);
        g.globalCompositeOperation = 'source-atop';
        g.fillStyle = 'rgba(255,255,255,0.5)';
        g.fillRect(0, 0, c.width, c.height);
        return (stack.white = c);
    }

    // ---------- Camera ----------
    // phi: angle above the horizon (90° looks straight down)
    // The point (ax, ay, ah) is placed at screen height sy (0..1), at `scale` pixels per unit.
    class Camera {
        aim({ w, h, phi, focal, scale, ax, ay, ah = 0, sy = 0.5, roll = 0 }) {
            this.w = w;
            this.h = h;
            this.phi = phi;
            this.F = focal * h;
            this.sin = Math.sin(phi);
            this.cos = Math.cos(phi);
            const d = this.F / scale, u = h * (0.5 - sy) / scale;
            this.x = ax;
            this.y = ay + d * this.cos + u * this.sin;
            this.z = ah + d * this.sin - u * this.cos;
            this.rs = Math.sin(roll);
            this.rc = Math.cos(roll);
            return this;
        }

        // Returns { x, y, s } with s = pixels per world unit there; s is 0 behind the camera
        project(x, y, h = 0) {
            const X = x - this.x, dy = y - this.y, dh = h - this.z;
            const Z = -(dy * this.cos + dh * this.sin);
            if (Z < 24) return { x: 0, y: 0, s: 0 };
            const s = this.F / Z, u = X * s, v = (dy * this.sin - dh * this.cos) * s;
            return { x: this.w / 2 + u * this.rc - v * this.rs, y: this.h / 2 + u * this.rs + v * this.rc, s };
        }

        // Screen height of the horizon (may be far off screen)
        horizon() { return this.h / 2 - this.F * this.sin / Math.max(0.02, this.cos); }
    }

    // ---------- Drawing ----------
    let quality = 1;
    const ax3 = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];

    // o: yaw (about h), pitch (top turns to the player), roll (right side dips), spin (about the model's own z),
    //    flash (white), tall (stretch along z), mirror (left to right)
    function draw(ctx, cam, model, x, y, h, unit, o = {}) {
        const { yaw = 0, pitch = 0, roll = 0, spin = 0, flash = false, tall = 1, mirror = false } = o;
        const cs = Math.cos(spin), ss = Math.sin(spin), cr = Math.cos(roll), sr = Math.sin(roll);
        const cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw);
        for (let a = 0; a < 3; a++) {
            let vx = a === 0 ? (mirror ? -cs : cs) : a === 1 ? -ss : 0;
            let vy = a === 0 ? (mirror ? -ss : ss) : a === 1 ? cs : 0;
            let vz = a === 2 ? tall : 0;
            let t = vx * cr + vz * sr; vz = -vx * sr + vz * cr; vx = t;
            t = vy * cp + vz * sp; vz = -vy * sp + vz * cp; vy = t;
            t = vx * cy - vy * sy; vy = vx * sy + vy * cy; vx = t;
            const e = ax3[a];
            e[0] = vx * unit; e[1] = vy * unit; e[2] = vz * unit;
        }
        const pv = model.pivot;
        for (let a = 0; a < 3; a++) if (pv[a]) { x -= ax3[a][0] * pv[a]; y -= ax3[a][1] * pv[a]; h -= ax3[a][2] * pv[a]; }

        // Pick the stack whose slices face the camera
        const toX = cam.x - x, toY = cam.y - y, toH = cam.z - h;
        let axis = 2, best = -1, facing = 1;
        for (let a = 0; a < 3; a++) {
            const e = ax3[a];
            const f = (e[0] * toX + e[1] * toY + e[2] * toH) / (a === 2 ? tall : 1);
            if (Math.abs(f) > best) { best = Math.abs(f); axis = a; facing = f; }
        }
        const mid = cam.project(x, y, h);
        if (!mid.s || mid.s * unit < 0.12) return;
        const reach = Math.max(...model.dim) * unit * mid.s * Math.max(1, tall);
        if (mid.x < -reach || mid.x > cam.w + reach || mid.y < -reach || mid.y > cam.h + reach) return;

        const st = model.stack(axis);
        const img = flash ? st.white || whiten(st) : st.img;
        const ea = ax3[axis], eb = ax3[st.ab], ec = ax3[st.ac];
        // How far apart neighbouring slices land on screen
        const p0 = cam.project(x + ea[0], y + ea[1], h + ea[2]);
        const gap = Math.hypot(p0.x - mid.x, p0.y - mid.y);
        const sub = quality < 1 ? 1 : Math.max(1, Math.min(4, Math.ceil(gap / 1.5)));
        const skip = gap < 0.55 && st.n > 6 ? 2 : 1;

        const base = ctx.getTransform();
        const k = base.a, bx = base.e, by = base.f;
        const down = v => v[1] * cam.sin - v[2] * cam.cos;
        const toward = v => v[1] * cam.cos + v[2] * cam.sin;
        const bd = down(eb), bt = toward(eb), cd = down(ec), ct = toward(ec);
        const steps = st.n * sub;
        for (let q = 0; q < steps; q += skip) {
            const j = facing > 0 ? q : steps - 1 - q;
            const i = Math.floor(j / sub);
            const box = st.boxes[i];
            if (!box) continue;
            const t = (j + 0.5) / sub - st.n / 2;
            // Middle of the slice in camera space, then the slice axes with perspective
            const X = x + ea[0] * t - cam.x, dy = y + ea[1] * t - cam.y, dh = h + ea[2] * t - cam.z;
            const Z = -(dy * cam.cos + dh * cam.sin);
            if (Z < 24) continue;
            const s = cam.F / Z, D = dy * cam.sin - dh * cam.cos;
            const u1 = s * (eb[0] + X / Z * bt), v1 = s * (bd + D / Z * bt);
            const u2 = s * (ec[0] + X / Z * ct), v2 = s * (cd + D / Z * ct);
            const ob = box[0] - st.nb / 2, oc = box[1] - st.nc / 2;
            const ou = X * s + u1 * ob + u2 * oc, ov = D * s + v1 * ob + v2 * oc;
            const { rc, rs } = cam;
            ctx.setTransform(
                k * (u1 * rc - v1 * rs), k * (u1 * rs + v1 * rc),
                k * (u2 * rc - v2 * rs), k * (u2 * rs + v2 * rc),
                k * (cam.w / 2 + ou * rc - ov * rs) + bx, k * (cam.h / 2 + ou * rs + ov * rc) + by
            );
            ctx.drawImage(img, (i * (st.nb + 2) + box[0]) * PX, box[1] * PX, box[2] * PX, box[3] * PX, 0, 0, box[2], box[3]);
        }
        ctx.setTransform(base);
    }

    // One model filling a small canvas, for menus
    const stillCam = new Camera();
    function still(c, model, o = {}) {
        const g = c.getContext('2d');
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.clearRect(0, 0, c.width, c.height);
        stillCam.aim({ w: c.width, h: c.height, phi: o.phi || 0.75, focal: 6, scale: 1, ax: 0, ay: 0 });
        draw(g, stillCam, model, 0, 0, 0, c.width * (o.fill || 0.8) / Math.max(model.dim[0], model.dim[1]), o);
    }

    // Soft round light, drawn with 'lighter'
    const glows = new Map();
    function glow(ctx, color, x, y, r, alpha = 1) {
        let c = glows.get(color);
        if (!c) {
            c = canvas(64, 64);
            const g = c.getContext('2d');
            const n = g.createRadialGradient(32, 32, 0, 32, 32, 32);
            n.addColorStop(0, color);
            n.addColorStop(0.3, color + '88');
            n.addColorStop(1, color + '00');
            g.fillStyle = n;
            g.fillRect(0, 0, 64, 64);
            glows.set(color, c);
        }
        ctx.globalAlpha = Math.min(1, alpha);
        ctx.drawImage(c, x - r, y - r, r * 2, r * 2);
    }

    window.Voxel = {
        GLOW, Model, Camera, draw, still, glow, canvas,
        get quality() { return quality; },
        set quality(q) { quality = q; }
    };
})();
