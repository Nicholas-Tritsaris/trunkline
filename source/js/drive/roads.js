/**
 * The road network of the test drive, worked out from the map: every island gets a ring road round its coast, and
 * bridges join the rings so that every project can be reached by car. No drawing here, only places, so it can be tested.
 * Distances are the map's own units. One unit is 2.5 metres on the road.
 */
import { KIND, children, title } from '../../core/unify.js';
import { LINK_ID, TYPES, TYPE_IDS } from '../../core/langs.js';

export const METRES = 2.5, KMH = METRES * 3.6;
export const HALF = 1.7, LANE = 0.86;             // half the width of a main road, and how far from its middle a car keeps
export const RING = 5, SHORE = 8.6, DECK = 2.35;  // from an island's edge to its ring road and to the sea; half the width of a bridge
export const GROW = 8;                            // how much wider than its files a district's land is
const TAU = Math.PI * 2, hyp = Math.hypot, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const turn = a => { a = (a + Math.PI) % TAU; return (a < 0 ? a + TAU : a) - Math.PI; };
/** From one angle to another round a ring, the given way or else the shorter one. */
const round = (from, to, dir) => { const d = turn(to - from); return !dir || Math.sign(d) === dir || Math.abs(d) < 1e-7 ? d : d + dir * TAU; };
/** How far a point is from a stretch of straight road, and how far along it. */
export function along(px, py, ax, ay, bx, by) { const dx = bx - ax, dy = by - ay, q = dx * dx + dy * dy || 1e-9, t = clamp(((px - ax) * dx + (py - ay) * dy) / q, 0, 1); return [hyp(px - ax - dx * t, py - ay - dy * t), t]; }
const side = (ax, ay, bx, by, cx, cy) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
const crosses = (p, q) => side(p.ax, p.ay, p.bx, p.by, q.ax, q.ay) * side(p.ax, p.ay, p.bx, p.by, q.bx, q.by) < 0 && side(q.ax, q.ay, q.bx, q.by, p.ax, p.ay) * side(q.ax, q.ay, q.bx, q.by, p.bx, p.by) < 0;

export class Roads {
  /** @param off islands hidden on the map: they are left out here too */
  constructor(G, L, off = new Set()) {
    this.G = G; this.L = L;
    this.isl = G.repos.filter(R => !off.has(R.root)).map((R, i) => ({ i, R, root: R.root, name: R.kind === 'gist' ? title(R) : R.id.split('/')[1] || R.id, x: L.x[R.root], y: L.y[R.root], r: L.r[R.root], ring: L.r[R.root] + RING, ports: [] }));
    this.at = new Map(this.isl.map(q => [q.root, q])); this.ways = []; this.joined(); this.build(); this.avenues();
  }
  /** Links between each pair of islands, as on the map. */
  joined() {
    const { G } = this, pairs = new Map(), HIGH = new Set([LINK_ID.repodep, LINK_ID.code, LINK_ID.asset, LINK_ID.doc]);
    for (let l = 0; l < G.M; l++) { const a = this.at.get(G.repo[G.src[l]]), b = this.at.get(G.repo[G.dst[l]]); if (!a || !b || a === b) continue; const k = Math.min(a.i, b.i) * 65536 + Math.max(a.i, b.i), p = pairs.get(k) || pairs.set(k, { a: Math.min(a.i, b.i), b: Math.max(a.i, b.i), n: 0, high: 0 }).get(k); p.n++; if (HIGH.has(G.ltype[l])) p.high++; }
    this.pairs = pairs; for (const q of this.isl) q.friends = []; for (const p of pairs.values()) { this.isl[p.a].friends.push([this.isl[p.b], p.n]); this.isl[p.b].friends.push([this.isl[p.a], p.n]); } for (const q of this.isl) q.friends.sort((a, b) => b[1] - a[1] || a[0].i - b[0].i);
  }
  between(a, b) { return this.pairs.get(Math.min(a.i, b.i) * 65536 + Math.max(a.i, b.i)); }
  span(a, b) { const d = hyp(b.x - a.x, b.y - a.y) || 1e-6, ux = (b.x - a.x) / d, uy = (b.y - a.y) / d; return { a, b, ax: a.x + ux * a.ring, ay: a.y + uy * a.ring, bx: b.x - ux * b.ring, by: b.y - uy * b.ring, len: Math.max(0.5, d - a.ring - b.ring), angA: Math.atan2(uy, ux), angB: Math.atan2(-uy, -ux) }; }
  /** Whether a straight bridge would run over a third island. */
  clear(w) { for (const c of this.isl) { if (c === w.a || c === w.b) continue; const lim = c.r + SHORE + 3; if (Math.abs(c.x - (w.ax + w.bx) / 2) > lim + w.len / 2 || Math.abs(c.y - (w.ay + w.by) / 2) > lim + w.len / 2) continue; if (along(c.x, c.y, w.ax, w.ay, w.bx, w.by)[0] < lim) return false; } return true; }
  fits(w) { for (const [q, ang] of [[w.a, w.angA], [w.b, w.angB]]) for (const p of q.ports) if (Math.abs(turn(p.ang - ang)) * q.ring < 11) return false; for (const o of this.ways) if (o.a !== w.a && o.a !== w.b && o.b !== w.a && o.b !== w.b && crosses(o, w)) return false; return true; }
  lay(w) { const p = this.between(w.a, w.b); w.i = this.ways.length; w.n = p ? p.n : 0; w.high = !!p?.high; this.ways.push(w); w.a.ports.push({ way: w, ang: w.angA, to: w.b, x: w.ax, y: w.ay }); w.b.ports.push({ way: w, ang: w.angB, to: w.a, x: w.bx, y: w.by }); }
  build() {
    const { isl } = this, n = isl.length; if (n < 2) return; const has = new Set(), key = (a, b) => Math.min(a.i, b.i) * 65536 + Math.max(a.i, b.i), gap = (a, b) => hyp(a.x - b.x, a.y - b.y) - a.ring - b.ring;
    // The shortest set of bridges that joins everything. Its bridges never run over a third island.
    const from = new Int32Array(n).fill(0), best = new Float64Array(n).fill(Infinity), inn = new Uint8Array(n); inn[0] = 1; for (let i = 1; i < n; i++) best[i] = gap(isl[0], isl[i]);
    for (let k = 1; k < n; k++) { let m = -1; for (let i = 0; i < n; i++) if (!inn[i] && (m < 0 || best[i] < best[m])) m = i; inn[m] = 1; has.add(key(isl[m], isl[from[m]])); this.lay(this.span(isl[from[m]], isl[m])); for (let i = 0; i < n; i++) if (!inn[i]) { const g = gap(isl[m], isl[i]); if (g < best[i]) { best[i] = g; from[i] = m; } } }
    // Then a bridge for each real link between projects, busiest first, where there is room for one.
    const want = [...this.pairs.values()].sort((p, q) => q.high - p.high || q.n - p.n || p.a - q.a || p.b - q.b).slice(0, 4000), usual = this.ways.reduce((s, w) => s + w.len, 0) / this.ways.length;
    for (const p of want) { const a = isl[p.a], b = isl[p.b]; if (has.has(key(a, b))) continue; const w = this.span(a, b); if (w.len < usual * 6 + 60 && this.fits(w) && this.clear(w)) { has.add(key(a, b)); this.lay(w); } }
    // And a few more between neighbours, so that a drive seldom has to turn back.
    for (const a of isl) { if (a.ports.length > 1) continue; const near = isl.filter(b => b !== a && !has.has(key(a, b))).map(b => [gap(a, b), b]).sort((p, q) => p[0] - q[0]).slice(0, 7); for (const [, b] of near) { const w = this.span(a, b); if (w.len < usual * 4 + 40 && this.fits(w) && this.clear(w)) { has.add(key(a, b)); this.lay(w); break; } } }
    for (const q of isl) q.ports.sort((p, o) => p.ang - o.ang);
  }
  /** Streets from the ring road into the island, to the districts that lie nearest to it. */
  avenues() {
    const { G, L } = this;
    for (const q of this.isl) {
      const list = []; for (let i = q.root; i < q.R.file0; i++) { if (!(L.own[i] > 0)) continue; const d = hyp(L.ox[i] - q.x, L.oy[i] - q.y); list.push({ i, d, room: q.r - d - L.own[i], ang: Math.atan2(L.oy[i] - q.y, L.ox[i] - q.x), own: L.own[i], files: G.kidAt[i + 1] - G.kidAt[i] }); }
      list.sort((a, b) => a.room - b.room || b.files - a.files); q.streets = []; const far = ang => Math.min(9, ...q.ports.map(p => Math.abs(turn(p.ang - ang)) * q.ring), ...q.streets.map(s => Math.abs(turn(s.ang - ang)) * q.ring));
      const free = list.slice(0, 60).filter(s => s.d < 1.5 || far(s.ang) >= 9); for (const s of free.length ? free : list.slice(0, 1)) {
        if (q.streets.length >= 5) break; if (q.streets.length && s.room > 14) break;
        // A district in the very middle can be entered from any side, so take the side farthest from the bridges.
        if (s.d < 1.5) { let best = 0, b = -1; for (let k = 0; k < 24; k++) { const a = -Math.PI / 2 + k / 24 * TAU, f = Math.min(50, ...q.ports.map(p => Math.abs(turn(p.ang - a)) * q.ring)); if (f > b + 0.01) { b = f; best = a; } } s.ang = best; }
        else if (q.streets.length && far(s.ang) < 9) continue;
        const from = s.d < 1.5 ? 0 : s.d; q.streets.push({ ang: s.ang, node: s.i, ax: q.x + Math.cos(s.ang) * (from + Math.max(0, s.own - 2.6)), ay: q.y + Math.sin(s.ang) * (from + Math.max(0, s.own - 2.6)), bx: q.x + Math.cos(s.ang) * q.ring, by: q.y + Math.sin(s.ang) * q.ring });
      }
    }
  }

  /* ---------- where a car can be ---------- */
  /** The island a point is on, or the nearest one within `reach` of its shore. */
  island(x, y, reach = 0) { let best = null, b = reach; for (const q of this.isl) { const d = hyp(x - q.x, y - q.y) - q.r - SHORE; if (d < b) { b = d; best = q; } } return best; }
  /** Dry land, with `m` units to spare: a district, the ground between two, a ring road or a bridge. */
  land(x, y, m = 0) {
    const { G, L } = this;
    for (const q of this.isl) {
      const d = hyp(x - q.x, y - q.y); if (d > q.r + SHORE - m) continue; if (Math.abs(d - q.ring) < SHORE - RING - m) return true;
      const st = [q.root]; while (st.length) {
        const i = st.pop(); if (hyp(x - L.ox[i], y - L.oy[i]) < L.own[i] + GROW - m) return true;
        for (const c of children(G, i)) if (G.kind[c] === KIND.FOLDER && hyp(x - L.x[c], y - L.y[c]) < L.r[c] + GROW + 40) { if (along(x, y, L.ox[i], L.oy[i], L.ox[c], L.oy[c])[0] < neck(L, i, c) - m) return true; st.push(c); }
      }
    }
    for (const w of this.ways) if (Math.min(w.ax, w.bx) - 4 < x && Math.max(w.ax, w.bx) + 4 > x && Math.min(w.ay, w.by) - 4 < y && Math.max(w.ay, w.by) + 4 > y && along(x, y, w.ax, w.ay, w.bx, w.by)[0] < DECK - m) return true;
    return false;
  }
  /** The nearest point in the middle of a main road, and which way the road runs there. With a heading, only roads that run that way or against it count. */
  nearest(x, y, a) {
    let best = { d: Infinity }; const fits = dir => a === undefined || Math.abs(Math.sin(a - dir)) < 0.57;
    for (const q of this.isl) { const g = Math.atan2(y - q.y, x - q.x), d = Math.abs(hyp(x - q.x, y - q.y) - q.ring); if (d < best.d && fits(g + Math.PI / 2)) best = { d, isl: q, ang: g, x: q.x + Math.cos(g) * q.ring, y: q.y + Math.sin(g) * q.ring, dir: g + Math.PI / 2 }; }
    for (const w of this.ways) { if (!fits(w.angA)) continue; const [d, t] = along(x, y, w.ax, w.ay, w.bx, w.by); if (d < best.d) best = { d, way: w, t, x: w.ax + (w.bx - w.ax) * t, y: w.ay + (w.by - w.ay) * t, dir: w.angA }; }
    return best;
  }
  /** Where a car on a main road is heading: the ring or bridge it is on, the ring it meets next, the angle at which it does, and the way it goes round. */
  heading(car) {
    let at = this.nearest(car.x, car.y, car.a); if (at.d > 3) at = this.nearest(car.x, car.y); if (at.isl) { const c = Math.sin(car.a - at.ang); return { at, q: at.isl, ang: at.ang, dir: Math.abs(c) > 0.4 ? Math.sign(c) : 0, left: 0 }; }
    const w = at.way; if (!w) return null; const on = Math.cos(car.a - w.angA) >= 0; return { at, q: on ? w.b : w.a, ang: on ? w.angB : w.angA, dir: 0, left: (on ? 1 - at.t : at.t) * w.len, way: w, on };
  }

  /* ---------- finding the way ---------- */
  /** The quickest chain of bridges from one island to every other: Map(island -> { cost, key }). `start` is an angle on the first ring, and `dir` the way a car is already going round it: 1, -1, or 0 for a car that may set off either way. `came` is the bridge it has just crossed: to go back over it, it has to go all the way round. */
  spread(q, start = 0, dir = 0, came = null) {
    const cost = new Map(), via = new Map(), heap = [], out = new Map([[q.i, { cost: 0, port: null, prev: null }]]), push = (c, w, end, prev) => { const k = w.i * 2 + end; if (c >= (cost.get(k) ?? Infinity)) return; cost.set(k, c); via.set(k, prev); let i = heap.push([c, k]) - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], end = heap.pop(); if (heap.length) { heap[0] = end; let i = 0; for (;;) { let m = i; for (const c of [i * 2 + 1, i * 2 + 2]) if (c < heap.length && heap[c][0] < heap[m][0]) m = c; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    // Each step is a drive round part of a ring and then over a bridge. A key is a bridge and the end it is left by.
    for (const p of q.ports) push((p.way === came ? TAU : Math.abs(round(start, p.ang, dir))) * q.ring + p.way.len, p.way, p.way.a === q ? 1 : 0, -1);
    while (heap.length) { const [c, k] = pop(); if (c > cost.get(k)) continue; const w = this.ways[k >> 1], here = k & 1 ? w.b : w.a, ang = k & 1 ? w.angB : w.angA; if (!out.has(here.i)) out.set(here.i, { cost: c, key: k }); for (const p of here.ports) if (p.way !== w) push(c + Math.abs(turn(p.ang - ang)) * here.ring + p.way.len, p.way, p.way.a === here ? 1 : 0, k); }
    this.via = via; return out;
  }
  /** The bridges to cross, in order, to get from island `a` to island `b`. */
  route(a, b, start = 0, dir = 0, came = null) { if (a === b) return []; const got = this.spread(a, start, dir, came).get(b.i); if (!got) return null; const out = []; let k = got.key; while (k !== -1 && k !== undefined) { out.push({ way: this.ways[k >> 1], back: !(k & 1) }); k = this.via.get(k); } return out.reverse(); }
  /** The end of a chain of bridges: the island, and the angle at which its ring is reached. */
  arrival(steps) { const { way: w, back } = steps[steps.length - 1]; return back ? [w.a, w.angA] : [w.b, w.angB]; }
  /**
   * A line for a car that drives itself, from where it stands on a main road: to `goal`, or else to the nearest island `want` accepts,
   * and on towards the one after it, so that the car never has to turn round. `line.stop` is the point in front of the project's board. Where the only way on is back over the same bridge, it goes round the island first, or, if that is too far, the line ends there and `line.turn` says to turn the car round.
   */
  trip(car, want, goal = null) {
    const h = this.heading(car); if (!h) return null; const { q, ang, way: w } = h, dir = w ? 0 : h.dir || 1, head = [];
    if (w) { const n = Math.max(1, Math.round(h.left)), dx = Math.cos(h.on ? w.angA : w.angB), dy = Math.sin(h.on ? w.angA : w.angB); for (let i = 0; i < n; i++) head.push([h.at.x + dx * h.left * i / n + dy * LANE, h.at.y + dy * h.left * i / n - dx * LANE]); }
    let to = null, steps = []; if (goal ? q === goal : w && want(q)) to = q; else if (goal) { to = goal; steps = this.route(q, goal, ang, dir, w); } else { const one = this.next(q, ang, want, dir, w); if (one) { to = one.isl; steps = this.route(q, to, ang, dir, w); } } if (!steps) return null;
    if (!to) return Object.assign(this.line(q, ang, [], (dir || 1) * TAU, dir, head), { to: null, stop: -1 });
    const end = steps.length ? this.arrival(steps)[1] : ang, came = steps.length ? steps[steps.length - 1].way : w || null, two = this.next(to, end, o => o !== to && (goal || want(o)), 0, came), on = two ? this.route(to, two.isl, end, 0, came) : [], turnabout = !!came && on[0]?.way === came && TAU * to.ring > 900;
    const line = this.line(q, ang, turnabout ? steps : [...steps, ...on], two && !turnabout ? 0.3 : Math.min(3, 60 / to.ring), dir, head, w); line.turn = turnabout;
    line.to = to; line.last = !two; line.stop = q === to && !w ? 2 : line.pts.findIndex(p => hyp(p[0] - to.x, p[1] - to.y) < to.ring + 9); return line;
  }
  /** The nearest island by road that `want` accepts. */
  next(a, start, want, dir = 0, came = null) { let best = null; for (const [i, g] of this.spread(a, start, dir, came)) if (this.isl[i] !== a && want(this.isl[i]) && (!best || g.cost < best.cost)) best = { isl: this.isl[i], cost: g.cost }; return best; }
  /** Points to steer by, one unit apart and in the left lane, along part of a ring and then a list of bridges. The last ring is driven on to `past` radians beyond the arrival. */
  line(a, start, steps, past = 0, dir = 0, head = [], came = null) {
    const pts = head.slice(), arc = (q, from, to, dir = 0, whole = false) => { const d = whole ? TAU : round(from, to, dir), s = Math.sign(d) || 1, len = Math.abs(d) * q.ring, r = q.ring + s * LANE, n = Math.max(1, Math.round(len)); for (let i = 0; i <= n; i++) { const t = from + d * i / n; pts.push([q.x + Math.cos(t) * r, q.y + Math.sin(t) * r]); } };
    let q = a, ang = start;
    for (const { way: w, back } of steps) {
      const out = back ? w.angB : w.angA; arc(q, ang, out, q === a && !pts.length ? dir : 0, w === came); came = w; const [ax, ay, bx, by] = back ? [w.bx, w.by, w.ax, w.ay] : [w.ax, w.ay, w.bx, w.by], n = Math.max(1, Math.round(w.len)), dx = (bx - ax) / w.len, dy = (by - ay) / w.len;
      for (let i = 1; i < n; i++) { const t = i / n; pts.push([ax + (bx - ax) * t + dy * LANE, ay + (by - ay) * t - dx * LANE]); } q = back ? w.a : w.b; ang = back ? w.angA : w.angB;
    }
    if (past) { const d = Math.sign(past), t = Math.abs(past); for (let i = 0, n = Math.max(1, Math.round(t * q.ring)); i <= n; i++) { const u = ang + d * t * i / n; pts.push([q.x + Math.cos(u) * (q.ring + d * LANE), q.y + Math.sin(u) * (q.ring + d * LANE)]); } ang += past; }
    // Corners become curves a car can take.
    const out = pts.map((_, i) => { let x = 0, y = 0, n = 0; for (let k = -3; k <= 3; k++) { const o = pts[clamp(i + k, 0, pts.length - 1)], w = 4 - Math.abs(k); x += o[0] * w; y += o[1] * w; n += w; } return [x / n, y / n]; });
    return { pts: out, end: q, ang };
  }
}
/** Half the width of the ground between a folder's district and the one inside it. */
export function neck(L, i, c) { return clamp(Math.min(L.own[i], L.own[c]) * 0.9, 4, 34) / 2 + GROW; }

/** The rows a district's files stand in, so that streets can be painted between them: how far apart, where the first street is, and how wide. */
export function rows(G, L, i) {
  const ys = new Set(); let half = 0, n = 0; for (const c of children(G, i)) if (G.kind[c] === KIND.FILE) { ys.add(Math.round((L.y[c] - L.oy[i]) * 50)); half = Math.max(half, L.r[c]); n++; }
  if (ys.size < 2) return { n, step: 0, at: 0, half: 0 }; const s = [...ys].sort((a, b) => a - b); let step = Infinity; for (let k = 1; k < s.length; k++) step = Math.min(step, s[k] - s[k - 1]); step /= 50; return { n, step, at: s[0] / 50 + step / 2, half: Math.max(0.5, step / 2 - half - 0.25) };
}
/** How tall a file stands: long files are towers, short ones are houses. */
export function height(G, L, i) {
  const t = TYPES[TYPE_IDS[G.type[i]]], r = L.r[i], h = t.text && G.lines[i] ? 1.5 + 1.15 * Math.log2(1 + G.lines[i] / 28) : 1.4 + 0.42 * Math.log2(1 + G.size[i] / 30000); return Math.min(15, r * 5, h * Math.min(1, 0.45 + r / 5));
}
