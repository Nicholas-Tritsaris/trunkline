/** Gathers what stands near the car, as plain numbers for the engine: ground, houses, bridges, lamps, trees, signs, and what the car can run into. */
import { KIND, children } from '../../core/unify.js';
import { TYPES, TYPE_IDS } from '../../core/langs.js';
import { HALF, SHORE, RING, DECK, GROW, neck, rows, height, turn } from './roads.js';
import { CASTS } from './gl.js';

const TAU = Math.PI * 2, hyp = Math.hypot, rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255), lin = c => c.map(v => v ** 1.25);
const COLORS = TYPE_IDS.map(t => lin(rgb(TYPES[t].color))), GREEN = [0.06, 0.30, 0.15], STEEL = [0.56, 0.58, 0.60], WOOD = [0.42, 0.29, 0.17], CARD = [0.72, 0.52, 0.26];
/** The same number for the same place every time, so nothing on the map ever moves. */
const luck = (a, b = 0) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
const SAND = 0, GRASS = 1, PAVED = 2, MAIN = 3, BRIDGE = 4, PLAIN = 5, STREET = 6, FOAM = 7, STONE = 8, PAINT = 9, SHADE = 10;

/** How far in front of a sign no tree may stand, so that it can be read. */
const CLEAR = { project: 16, exit: 14, brown: 14 };
export class World {
  constructor(G, L, roads, { types = null } = {}) { this.G = G; this.L = L; this.roads = roads; this.types = types; this.rows = new Map(); this.packs = G.packages.filter(p => p.reach > 1); this.lit = -1; }
  rowsOf(i) { let r = this.rows.get(i); if (!r) this.rows.set(i, r = rows(this.G, this.L, i)); return r; }

  /** Everything within `far` units of a point. `rich` is less on a phone: fewer trees, lamps and parcels. */
  gather(cx, cy, far, rich = 1) {
    const { G, L, roads } = this, ox = Math.round(cx), oy = Math.round(cy), near = roads.isl.filter(q => hyp(q.x - cx, q.y - cy) < q.r + SHORE + far), ways = roads.ways.filter(w => { const mx = (w.ax + w.bx) / 2, my = (w.ay + w.by) / 2; return hyp(mx - cx, my - cy) < w.len / 2 + far; });
    const shore = [], grass = [], paved = [], road = [], top = [], soft = [], shade = [], houses = [], boxes = [], under = [], trees = [], pools = [], signs = [], block = new Grid(16), solid = new Grid(16), house = [];
    const seen = (x, y, r) => hyp(x - cx, y - cy) < far + r;
    const disc = (to, x, y, r, m, a = 0, b = 0, c = 0) => { if (seen(x, y, r)) to.push(x - ox, y - oy, r + 0.4, r + 0.4, 0, 0, m, 0, x - ox, y - oy, 0, r, a, b, c, 0); };
    const strip = (to, ax, ay, bx, by, w, m, round = false, b = 0) => { const l = hyp(bx - ax, by - ay); if (!seen((ax + bx) / 2, (ay + by) / 2, l / 2 + w)) return; to.push((ax + bx) / 2 - ox, (ay + by) / 2 - oy, l / 2 + 0.4 + (round ? w : 0), w + 0.4, Math.atan2(by - ay, bx - ax), round ? 1 : 2, m, 0, ax - ox, ay - oy, bx - ox, by - oy, w, b, 0, 0); };
    const loop = (to, x, y, r0, r1, m) => { const rm = (r0 + r1) / 2, n = Math.max(6, Math.min(600, Math.ceil(TAU * rm / 22))), st = TAU / n, hw = (r1 - r0) / 2 + r1 * (1 - Math.cos(st / 2)) + 0.4, hl = r1 * Math.sin(st / 2) + 0.4; for (let i = 0; i < n; i++) { const a = (i + 0.5) * st, px = x + Math.cos(a) * rm, py = y + Math.sin(a) * rm; if (seen(px, py, hl)) to.push(px - ox, py - oy, hl, hw, a + Math.PI / 2, 0, m, 0, x - ox, y - oy, r0, r1, 0, 0, 0, 0); } };
    const box = (x, y, z, hx, hy, hz, t, c, m = 0) => boxes.push(x - ox, y, z - oy, t, hx, hy, hz, m, c[0], c[1], c[2]);
    const cast = (x, y, hx, hy, h, t = 0) => shade.push(x - ox, y - oy, hx, hy, h, t, 0, 0);
    /** A board on two posts, turned to face the angle `to`. */
    const board = (x, y, up, w, h, to, spec, { posts = 2, back = STEEL, post = STEEL, wide = 0.7 } = {}) => {
      const t = to - Math.PI / 2, c = Math.cos(t), s = Math.sin(t), nx = Math.cos(to), ny = Math.sin(to); box(x - nx * 0.05, up, y - ny * 0.05, w + 0.03, h + 0.03, 0.045, t, back, 1); for (let i = 0; i < posts; i++) { const k = posts === 1 ? 0 : (i ? 1 : -1) * w * wide; box(x - nx * 0.12 + c * k, up / 2 + h * 0.3, y - ny * 0.12 + s * k, 0.05 * Math.max(1, w / 2), up / 2 + h * 0.3, 0.05 * Math.max(1, w / 2), t, post, 1); solid.add({ x: x + c * k, y: y + s * k, r: 0.12 }, x + c * k, y + s * k, 0.2); }
      if (CLEAR[spec.kind]) wayside(x, y, x + nx * CLEAR[spec.kind], y + ny * CLEAR[spec.kind], w + 0.9); cast(x, y, w, 0.05, up + h, t); signs.push({ ...spec, x, z: y, y: up, w, h, turn: t, d: hyp(x - cx, y - cy) });
    };
    const lamp = (x, y, to) => { box(x, 1.2, y, 0.035, 1.2, 0.035, 0, [0.20, 0.24, 0.22], 1); box(x + Math.cos(to) * 0.4, 2.42, y + Math.sin(to) * 0.4, 0.42, 0.025, 0.025, to, [0.20, 0.24, 0.22], 1); box(x + Math.cos(to) * 0.72, 2.385, y + Math.sin(to) * 0.72, 0.13, 0.03, 0.055, to, [0.95, 0.90, 0.78], 2); pools.push(x + Math.cos(to) * 0.9 - ox, y + Math.sin(to) * 0.9 - oy, 5, 5, 0, 1, 0, 0, x + Math.cos(to) * 0.9 - ox, y + Math.sin(to) * 0.9 - oy, x + Math.cos(to) * 0.9 - ox + 0.001, y + Math.sin(to) * 0.9 - oy, 4.6, 0.16, 0, 0); solid.add({ x, y, r: 0.1 }, x, y, 0.2); };
    const wayside = (ax, ay, bx, by, w) => block.add({ ax, ay, bx, by, w }, (ax + bx) / 2, (ay + by) / 2, hyp(bx - ax, by - ay) / 2 + w);

    /* ---------- islands ---------- */
    for (const q of near) {
      loop(shore, q.x, q.y, q.r + 0.2, q.r + SHORE + 2.4, FOAM); loop(shore, q.x, q.y, q.r + 0.4, q.r + SHORE + 1.4, SAND); loop(grass, q.x, q.y, q.r + 1.4, q.r + SHORE, GRASS); loop(road, q.x, q.y, q.ring - HALF, q.ring + HALF, MAIN);
      const st = [[q.root, 0]]; while (st.length) {
        const [i, deep] = st.pop(), own = L.own[i], x = L.ox[i], y = L.oy[i]; if (!seen(L.x[i], L.y[i], L.r[i] + GROW + 3)) continue;
        if (seen(x, y, own + GROW + 2)) {
          const row = this.rowsOf(i); disc(shore, x, y, own + GROW + 2.4, FOAM); disc(shore, x, y, own + GROW + 1.4, SAND); disc(grass, x, y, own + GROW, GRASS); block.add({ x, y, r: own - 0.4 }, x, y, own);
          if (row.n) { disc(paved, x, y, own - 0.35, PAVED, row.step, row.at, row.half); if (own > 8.5) loop(road, x, y, own - 4.1, own - 1.0, STREET); } else { disc(paved, x, y, Math.max(1.5, own - 2.5), STONE); if (seen(x, y, 0)) { trees.push(x - ox, y - oy, 3.4, luck(i), 0.24, 0.38, 0.14, 1.1); disc(soft, x + 1.2, y + 0.9, 1.6, SHADE, 1.6); solid.add({ x, y, r: 0.3 }, x, y, 0.4); } }
          for (const c of children(G, i)) {
            if (G.kind[c] !== KIND.FILE || (this.types && !this.types[G.type[c]])) continue; const X = L.x[c], Y = L.y[c], r = L.r[c] * 0.95; if (!seen(X, Y, 8)) continue; const h = height(G, L, c), s = luck(c, 3), low = h < 3.4 && s < 0.62 && r > 1.4, C = COLORS[G.type[c]], v = 0.86 + luck(c, 9) * 0.24;
            houses.push(X - ox, Y - oy, r, r * (low ? 0.86 : 1), low ? h * 0.72 : h, low ? r * 0.52 : 0, s, c === this.lit ? 1 : 0, C[0] * v, C[1] * v, C[2] * v); cast(X, Y, r, r, h); const H = { i: c, x: X, y: Y, hx: r, hy: r, h: low ? h * 0.72 : h }; house.push(H); solid.add(H, X, Y, r);
          }
        }
        for (const c of children(G, i)) if (G.kind[c] === KIND.FOLDER) {
          const w = neck(L, i, c), X = L.ox[c], Y = L.oy[c]; strip(shore, x, y, X, Y, w + 2.4, FOAM); strip(shore, x, y, X, Y, w + 1.4, SAND); strip(grass, x, y, X, Y, w, GRASS); st.push([c, deep + 1]);
          const d = hyp(X - x, Y - y) || 1, a = Math.max(0, own - 1.6) / d, b = 1 - Math.max(0, L.own[c] - 1.6) / d; if (a < b) { const p = [x + (X - x) * a, y + (Y - y) * a, x + (X - x) * b, y + (Y - y) * b]; strip(road, ...p, 1.25, STREET); wayside(...p, 1.9); }
          if (seen(X, Y, -far * 0.55)) { const u = (x - X) / d, v = (y - Y) / d, k = L.own[c] + 0.9, sx = X + u * k - v * 2.1, sy = Y + v * k + u * 2.1; if (G.lines[c] || G.size[c]) board(sx, sy, 1.35, 0.95, 0.24, Math.atan2(v, u), { kind: 'street', key: 's' + c, node: c }, { posts: 2, back: GREEN, wide: 0.86 }); }
        }
      }
      for (const s of q.streets) { strip(road, s.ax, s.ay, s.bx, s.by, 1.35, STREET); wayside(s.ax, s.ay, s.bx, s.by, 2.1); const ux = Math.cos(s.ang), uy = Math.sin(s.ang), at = q.ring - HALF; strip(top, q.x + ux * (at - 0.7), q.y + uy * (at - 0.7), q.x + ux * (at + 0.42), q.y + uy * (at + 0.42), 1.28, PLAIN); }
      this.furnish(q, { board, lamp, strip, top, seen, cx, cy, rich, box });
    }
    /* ---------- bridges ---------- */
    for (const w of ways) {
      const ux = (w.bx - w.ax) / w.len, uy = (w.by - w.ay) / w.len, t = Math.atan2(uy, ux), at = (k, v) => [w.ax + ux * k - uy * v, w.ay + uy * k + ux * v], a = HALF - 0.15, b = w.len - HALF + 0.15; if (b <= a) continue; wayside(...at(0, 0), ...at(w.len, 0), 3);
      strip(road, ...at(a, 0), ...at(b, 0), DECK, BRIDGE); for (const [k, s] of [[HALF, 1], [w.len - HALF, -1]]) { strip(top, ...at(k - 0.45 * s, 0), ...at(k + 0.5 * s, 0), HALF * 0.97, PLAIN); for (let i = 0; i < 4; i++) { const v = s * (0.22 + i * 0.4); strip(top, ...at(k + 0.42 * s, v), ...at(k + 0.42 * s, v + s * 0.24), 0.07, PAINT); } }
      const r0 = SHORE - RING - 0.7, r1 = w.len - r0, mid = (r0 + r1) / 2, hl = (r1 - r0) / 2; if (hl < 0.5) continue; const main = w.high ? [0.62, 0.44, 0.12] : GREEN;
      for (const v of [-DECK + 0.14, DECK - 0.14]) { const [x, y] = at(mid, v); box(x, 0.44, y, hl, 0.035, 0.035, t, main, 1); box(x, 0.26, y, hl, 0.022, 0.022, t, main, 1); box(x, 0.06, y, hl, 0.06, 0.05, t, [0.62, 0.61, 0.58]); for (let k = r0; k <= r1 + 0.01; k += (r1 - r0) / Math.max(1, Math.round((r1 - r0) / 3))) { const [X, Y] = at(k, v); if (seen(X, Y, -far * 0.4)) box(X, 0.23, Y, 0.035, 0.23, 0.035, t, main, 1); } }
      const [mx, my] = at(mid, 0); under.push(mx - ox, -0.2, my - oy, t, hl + 1.2, 0.19, DECK - 0.02, 0, 0.50, 0.49, 0.46); for (let k = r0 + 4; k < r1 - 2; k += 11) { const [X, Y] = at(k, 0); under.push(X - ox, -0.8, Y - oy, t, 0.5, 0.6, DECK - 0.5, 0, 0.44, 0.43, 0.41); }
      for (let k = r0 + 9, i = 0; k < r1 - 5; k += rich ? 17 : 34, i++) { const s = i % 2 ? 1 : -1, [X, Y] = at(k, s * (DECK - 0.1)); if (seen(X, Y, -far * 0.35)) lamp(X, Y, t - s * Math.PI / 2); }
      // On the left where a bridge begins: where it goes, how far, and how many links it stands for.
      for (const [from, to, k, s] of [[w.a, w.b, Math.min(7, w.len * 0.3), 1], [w.b, w.a, w.len - Math.min(7, w.len * 0.3), -1]]) { const [X, Y] = at(k, -s * (DECK + 1.72)); if (!seen(X, Y, -far * 0.4)) continue; board(X, Y, 2.35, 1.6, 0.8, s > 0 ? t + Math.PI : t, { kind: 'way', key: `g${w.i}:${s}`, way: w, from, to }, { posts: 0 }); for (const v of [DECK + 0.3, DECK + 2.7]) { const [px, py] = at(k + 0.12 * s, -s * v); box(px, 1.0, py, 0.07, 2.1, 0.07, t, STEEL, 1); } }
    }
    /* ---------- trees, parcels ---------- */
    this.plant(near, { trees, soft, disc, block, solid, seen, rich, cx, cy, far, ox, oy });
    if (rich) for (const p of this.packs) { const x = L.x[p.id], y = L.y[p.id]; if (!seen(x, y, -20) || roads.land(x, y, -5)) continue; const r = Math.min(3.4, L.r[p.id] * 0.32 + 0.6), t = luck(p.id) * TAU; under.push(x - ox, -0.42, y - oy, t, r * 1.5, 0.16, r * 1.2, 3, ...WOOD); box(x, r * 0.62 - 0.26, y, r, r * 0.62, r * 0.8, t, CARD); box(x, r * 1.24 - 0.255, y, r * 1.004, 0.012, r * 0.09, t, [0.80, 0.70, 0.50]); house.push({ i: p.id, x, y, hx: r, hy: r * 0.8, h: r * 1.24 - 0.26, turn: t, pack: true }); }
    const ground = [grass, paved, road, top, soft]; signs.sort((a, b) => a.d - b.d);
    return { org: [ox, oy], shore, ground, shade, houses, boxes, under, trees, pools, signs, solid, house, near, x: cx, y: cy, far };
  }

  /** What belongs to one project: its big boards, the signs to its neighbours, its lamps, and brown signs with things worth knowing. */
  furnish(q, { board, lamp, strip, seen, rich }) {
    const on = (a, r) => [q.x + Math.cos(a) * r, q.y + Math.sin(a) * r], cw = Math.PI / 2, big = (x, y, to) => { if (seen(x, y, 0)) board(x, y, 3.05, 3.1, 1.55, to, { kind: 'project', key: 'p' + q.i, isl: q }, { back: WOOD, post: WOOD, wide: 0.8 }); };
    for (const p of q.ports) {
      big(...on(p.ang, q.r + 0.5), p.ang); const off = Math.min(0.5, 7.5 / q.ring);
      for (const s of [-1, 1]) { const a = p.ang + s * off, [x, y] = on(a, q.ring + HALF + 1.15); if (seen(x, y, -60) && !q.ports.some(o => o !== p && Math.abs(turn(o.ang - a)) * q.ring < 4)) board(x, y, 1.45, 1.2, 0.6, a + s * cw, { kind: 'exit', key: `e${p.way.i}:${q.i}:${s}`, to: p.to, side: s }); }
    }
    if (!q.ports.length) big(...on(-cw, q.ring - HALF - 3.6), -cw - cw + 0.6);
    // Halfway between two bridges, a brown sign on each side of the road.
    const gaps = q.ports.length ? q.ports.map((p, i) => { const n = q.ports[(i + 1) % q.ports.length], g = q.ports.length === 1 ? TAU : (n.ang - p.ang + TAU) % TAU; return [g, p.ang + g / 2]; }) : [[TAU, 0.6]]; let k = 0;
    for (const [g, m] of gaps.sort((a, b) => b[0] - a[0]).slice(0, 3)) { if (g * q.ring < 34) continue; for (const s of [1, -1]) { const a = m - s * 6 / q.ring, [x, y] = on(a, s > 0 ? q.ring + HALF + 1.5 : q.ring - HALF - 1.6); if (seen(x, y, -60)) board(x, y, 1.6, 1.5, 0.75, a - s * cw, { kind: 'brown', key: `b${q.i}:${k}`, isl: q, n: k }); k++; } }
    if (rich) { const n = Math.max(4, Math.round(TAU * q.ring / 26)); for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * TAU, [x, y] = on(a, q.ring + HALF + 0.45); if (seen(x, y, -140) && !q.ports.some(p => Math.abs(turn(p.ang - a)) * q.ring < 3.6)) lamp(x, y, a + Math.PI); } }
    void strip;
  }

  /** Trees round the districts and along the ring roads, never on a road or in a house. */
  plant(near, { trees, soft, disc, block, solid, seen, rich, cx, cy, far, ox, oy }) {
    const { G, L } = this, reach = Math.min(far, rich ? 210 : 130); let left = rich ? 1500 : 500;
    const put = (x, y, s, q) => { if (left <= 0 || hyp(x - cx, y - cy) > reach) return; const d = hyp(x - q.x, y - q.y); if (Math.abs(d - q.ring) < HALF + 0.9 || d > q.r + SHORE - 0.5) return; for (const b of block.at(x, y)) if (b.r !== undefined ? hyp(x - b.x, y - b.y) < b.r + 0.5 : seg(x, y, b) < b.w) return; const k = 1.7 + luck(s, 5) * 1.9, g = luck(s, 7); trees.push(x - ox, y - oy, k, luck(s) * TAU, 0.20 + g * 0.16, 0.34 + g * 0.10, 0.12 + luck(s, 8) * 0.05, 0.8 + luck(s, 11) * 0.5); disc(soft, x + CASTS[0] * k * 0.55, y + CASTS[1] * k * 0.55, k * 0.55, SHADE, k * 0.55); solid.add({ x, y, r: 0.14 }, x, y, 0.3); left--; };
    for (const q of near) {
      const st = [q.root]; while (st.length) { const i = st.pop(); if (!seen(L.x[i], L.y[i], L.r[i] - far + reach)) continue; const o = L.own[i], n = Math.max(5, Math.floor(TAU * (o + 3) / 6.5)); if (hyp(L.ox[i] - cx, L.oy[i] - cy) < reach + o + 6) for (let k = 0; k < n; k++) { const s = i * 31 + k; if (luck(s, 1) < 0.3) continue; const a = (k + luck(s, 2)) / n * TAU, r = o + 1.4 + luck(s, 4) * 4.4; put(L.ox[i] + Math.cos(a) * r, L.oy[i] + Math.sin(a) * r, s, q); } for (const c of children(G, i)) if (G.kind[c] === KIND.FOLDER) st.push(c); }
      const n = Math.floor(TAU * q.ring / 9); if (hyp(q.x - cx, q.y - cy) < q.ring + reach) for (let k = 0; k < n; k++) { const s = q.root * 17 + k + 0.5; if (luck(s, 1) < 0.35) continue; const a = (k + luck(s, 2)) / n * TAU, r = luck(s, 6) < 0.5 ? q.ring - HALF - 1.2 - luck(s, 4) * 1.6 : q.ring + HALF + 1.0 + luck(s, 4) * 0.6; if (!q.ports.some(p => Math.abs(turn(p.ang - a)) * q.ring < 6.5)) put(q.x + Math.cos(a) * r, q.y + Math.sin(a) * r, s, q); }
    }
  }
}
const seg = (x, y, s) => { const dx = s.bx - s.ax, dy = s.by - s.ay, t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (y - s.ay) * dy) / (dx * dx + dy * dy || 1))); return hyp(x - s.ax - dx * t, y - s.ay - dy * t); };
/** Things sorted into squares, so that only the ones close by are looked at. */
export class Grid {
  constructor(size) { this.s = size; this.m = new Map(); }
  key(a, b) { return a * 131071 + b; }
  add(o, x, y, r) { const { s } = this; for (let a = Math.floor((x - r) / s); a <= Math.floor((x + r) / s); a++) for (let b = Math.floor((y - r) / s); b <= Math.floor((y + r) / s); b++) { const k = this.key(a, b); (this.m.get(k) || this.m.set(k, []).get(k)).push(o); } }
  at(x, y) { return this.m.get(this.key(Math.floor(x / this.s), Math.floor(y / this.s))) || []; }
}
