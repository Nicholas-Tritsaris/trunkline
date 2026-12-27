/**
 * Places every node. The result never depends on chance, so a map looks the same each time it is opened.
 *
 *   files         stand in street-grid blocks inside their folder's district, grouped by type
 *   folders       are districts, packed around the folder that contains them
 *   repositories  are islands, drawn together by the links between them
 *   packages      sit in the water between the repositories that share them
 *
 * Returns { x, y, r, own, bounds }: centre and radius of each node; own = radius of a folder's own block of files.
 */
import { KIND, children } from './unify.js';
import { TYPE_IDS, TYPES } from './langs.js';

const GAP = 1.6, STREET = 3.4, PAD = 5; // space between tiles, between rows, and round a block

/** Front-chain circle packing (Wang et al. 2006, as used by d3-hierarchy). Mutates x and y; returns the enclosing radius. */
export function pack(c) {
  const n = c.length; if (!n) return 0;
  const a0 = c[0]; a0.x = 0; a0.y = 0; if (n === 1) return a0.r;
  const b0 = c[1]; a0.x = -b0.r; b0.x = a0.r; b0.y = 0;
  if (n > 2) {
    const N = o => ({ o, next: null, prev: null });
    const place = (b, a, k) => {
      const dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy;
      if (d2) {
        const a2 = (a.r + k.r) ** 2, b2 = (b.r + k.r) ** 2;
        if (a2 > b2) { const x = (d2 + b2 - a2) / (2 * d2), y = Math.sqrt(Math.max(0, b2 / d2 - x * x)); k.x = b.x - x * dx - y * dy; k.y = b.y - x * dy + y * dx; }
        else { const x = (d2 + a2 - b2) / (2 * d2), y = Math.sqrt(Math.max(0, a2 / d2 - x * x)); k.x = a.x + x * dx - y * dy; k.y = a.y + x * dy + y * dx; }
      } else { k.x = a.x + k.r; k.y = a.y; }
    };
    const hits = (a, b) => { const dr = a.r + b.r - 1e-6, dx = b.x - a.x, dy = b.y - a.y; return dr > 0 && dr * dr > dx * dx + dy * dy; };
    const score = nd => { const a = nd.o, b = nd.next.o, ab = a.r + b.r, dx = (a.x * b.r + b.x * a.r) / ab, dy = (a.y * b.r + b.y * a.r) / ab; return dx * dx + dy * dy; };
    place(b0, a0, c[2]);
    let a = N(a0), b = N(b0), k = N(c[2]);
    a.next = k.prev = b; b.next = a.prev = k; k.next = b.prev = a;
    pack: for (let i = 3; i < n; i++) {
      k = N(c[i]); place(a.o, b.o, k.o);
      let j = b.next, q = a.prev, sj = b.o.r, sk = a.o.r;
      do {
        if (sj <= sk) { if (hits(j.o, k.o)) { b = j; a.next = b; b.prev = a; i--; continue pack; } sj += j.o.r; j = j.next; }
        else { if (hits(q.o, k.o)) { a = q; a.next = b; b.prev = a; i--; continue pack; } sk += q.o.r; q = q.prev; }
      } while (j !== q.next);
      k.prev = a; k.next = b; a.next = b.prev = b = k;
      let aa = score(a), t = k; while ((t = t.next) !== b) { const ca = score(t); if (ca < aa) { a = t; aa = ca; } }
      b = a.next;
    }
  }
  // Enclosing circle: a few steps toward the farthest edge is within a percent of exact.
  let cx = 0, cy = 0, w = 0; for (const o of c) { const m = o.r * o.r; cx += o.x * m; cy += o.y * m; w += m; } cx /= w; cy /= w;
  let step = 0.5, R = 0;
  for (let t = 0; t < 60; t++) { let far = null; R = 0; for (const o of c) { const d = Math.hypot(o.x - cx, o.y - cy) + o.r; if (d > R) { R = d; far = o; } } cx += (far.x - cx) * step * 0.2; cy += (far.y - cy) * step * 0.2; step *= 0.93; }
  R = 0; for (const o of c) R = Math.max(R, Math.hypot(o.x - cx, o.y - cy) + o.r);
  for (const o of c) { o.x -= cx; o.y -= cy; } return R;
}

/** Cells of a street grid in order of distance from the middle, kept for reuse. */
const CELLS = new Map();
function cells(n, tall) { // tall: height of a row against the width of a column
  tall = Math.round(tall * 20) / 20; let g = CELLS.get(tall); if (!g) CELLS.set(tall, g = { reach: 0, list: [] });
  while (g.list.length < n) {
    const m = g.reach += 8, lim = (m + 0.5) ** 2; g.list = [];
    for (let i = -m; i <= m; i++) for (let j = -m; j <= m; j++) { const d = i * i + j * j * tall * tall; if (d <= lim) g.list.push([i, j, d + (Math.atan2(j, i) + Math.PI) * 0.01]); }
    g.list.sort((a, b) => a[2] - b[2]);
  }
  return g.list;
}

export function layout(G) {
  const { N, kind } = G, x = new Float32Array(N), y = new Float32Array(N), r = new Float32Array(N), own = new Float32Array(N);
  const order = TYPE_IDS.map(() => 0);
  for (let i = 0; i < N; i++) if (kind[i] === KIND.FILE) {
    const text = TYPES[TYPE_IDS[G.type[i]]].text && G.lines[i];
    r[i] = Math.min(7.5, 2.6 + (text ? Math.log2(1 + G.lines[i] / 45) : Math.log2(1 + G.size[i] / 60000)) * 0.85);
  }

  /* 1. Districts, deepest folder first. Children always have higher indexes than their folder. */
  const kids = new Map();
  for (let i = N - 1; i >= 0; i--) {
    if (kind[i] > KIND.FOLDER) continue;
    const files = [], sub = [];
    for (const c of children(G, i)) (kind[c] === KIND.FILE ? files : sub).push(c);
    order.fill(0); for (const f of files) order[G.type[f]]++;
    files.sort((a, b) => order[G.type[b]] - order[G.type[a]] || G.type[a] - G.type[b] || r[b] - r[a]);
    let R0 = 0;
    if (files.length) {
      // Folders with thousands of files get smaller tiles, so one bulk folder cannot swamp the map.
      const crowd = Math.min(1, (1400 / files.length) ** 0.3); if (crowd < 1) for (const f of files) r[f] *= crowd;
      const sizes = files.map(f => r[f]).sort((a, b) => a - b), cell = 2 * sizes[Math.floor(sizes.length * 0.92)] + GAP * crowd, rowGap = (STREET - GAP) * crowd, at = cells(files.length, (cell + rowGap) / cell);
      // Small folders look better as a compact block than as a cross around the centre cell.
      const cols = Math.ceil(Math.sqrt(files.length)), small = files.length <= 16, rows = Math.ceil(files.length / cols);
      files.forEach((f, k) => {
        r[f] = Math.min(r[f], (cell - GAP * crowd) / 2);
        if (small) { const row = Math.floor(k / cols), inRow = Math.min(cols, files.length - row * cols); x[f] = (k % cols - (inRow - 1) / 2) * cell; y[f] = (row - (rows - 1) / 2) * (cell + rowGap); }
        else { x[f] = at[k][0] * cell; y[f] = at[k][1] * (cell + rowGap); }
        R0 = Math.max(R0, Math.hypot(x[f], y[f]) + r[f] * 1.25);
      });
    }
    own[i] = R0 ? R0 + PAD : sub.length ? 5 : 7;
    const items = [{ i, r: own[i], self: true, x: 0, y: 0 }];
    sub.sort((a, b) => r[b] - r[a]); for (const s of sub) items.push({ i: s, r: r[s], x: 0, y: 0 });
    if (items.length === 1) r[i] = own[i]; else r[i] = pack(items) + 1.5;
    kids.set(i, items);
  }

  /* 2. Islands: pull linked repositories together, keep everything else apart. */
  const R = G.repos, n = R.length, at = new Map(R.map((q, i) => [q.root, i])), W = new Map();
  const pull = (a, b, w) => { if (a === b) return; const k = a < b ? a * n + b : b * n + a; W.set(k, (W.get(k) || 0) + w); };
  for (let l = 0; l < G.M; l++) { const a = G.repo[G.src[l]], b = G.repo[G.dst[l]]; if (a >= 0 && b >= 0 && a !== b) pull(at.get(a), at.get(b), 1); }
  const users = new Map(); for (const p of G.packages) users.set(p.id, new Map());
  for (let l = 0; l < G.M; l++) if (kind[G.dst[l]] === KIND.PACKAGE) { const m = users.get(G.dst[l]), q = at.get(G.repo[G.src[l]]); m.set(q, (m.get(q) || 0) + 1); }
  for (const m of users.values()) if (m.size > 1 && m.size < 12) { const q = [...m.keys()]; for (let i = 0; i < q.length; i++) for (let j = i + 1; j < q.length; j++) pull(q[i], q[j], 0.5 / (q.length - 1)); }

  const margin = 26 + 6 * Math.log2(1 + n);
  const owners = new Map(); const ownerOf = q => (q.kind === 'gist' ? 'gist:' : q.id.split('/')[0].toLowerCase());
  const isl = R.map((q, i) => ({ i, r: r[q.root] + margin / 2, x: 0, y: 0, vx: 0, vy: 0, o: ownerOf(q) }));
  for (const q of isl) { const o = owners.get(q.o) || owners.set(q.o, { x: 0, y: 0, m: 0 }).get(q.o); o.m++; }
  // Start from a packing that already sets related islands side by side.
  const degree = isl.map(() => 0); for (const [k, w] of W) { degree[Math.floor(k / n)] += w; degree[k % n] += w; }
  const near = isl.map(() => []); for (const [k, w] of W) { const a = Math.floor(k / n), b = k % n; near[a].push([b, w]); near[b].push([a, w]); }
  const big = [...isl].sort((a, b) => (a.o === 'gist:') - (b.o === 'gist:') || b.r * (1 + Math.log2(1 + degree[b.i])) - a.r * (1 + Math.log2(1 + degree[a.i])));
  const seq = [], done = new Set();
  while (seq.length < n) {
    let best = null, bs = -1; const byOwner = seq.length ? seq[seq.length - 1].o : '';
    for (const q of big) { if (done.has(q.i)) continue; let s = q.o === 'gist:' ? -0.5 : q.o === byOwner ? 0.4 : 0; for (const [m, w] of near[q.i]) if (done.has(m)) s += Math.log2(1 + w); if (s > bs || !best) { bs = s; best = q; } }
    done.add(best.i); seq.push(best);
  }
  if (n) pack(seq);
  const springs = [...W].map(([k, w]) => [isl[Math.floor(k / n)], isl[k % n], Math.min(1, Math.log2(1 + w) / 7)]);
  const rounds = n < 2 ? 0 : n > 600 ? 80 : 260;
  for (let t = 0; t < rounds; t++) {
    const cool = 1 - t / rounds;
    for (const [a, b, w] of springs) { const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, f = ((d - a.r - b.r) / d) * 0.05 * w * cool; a.x += dx * f; a.y += dy * f; b.x -= dx * f; b.y -= dy * f; }
    for (const o of owners.values()) o.x = o.y = 0; for (const q of isl) { const o = owners.get(q.o); o.x += q.x / o.m; o.y += q.y / o.m; }
    for (const q of isl) { const o = owners.get(q.o); q.x += (o.x - q.x) * 0.03 * cool - q.x * 0.005 * cool; q.y += (o.y - q.y) * 0.03 * cool - q.y * 0.022 * cool; }
    for (let s = 0; s < 3; s++) for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const a = isl[i], b = isl[j], dx = b.x - a.x, dy = b.y - a.y, need = a.r + b.r, d2 = dx * dx + dy * dy;
      if (d2 < need * need) { const d = Math.sqrt(d2) || 0.01, push = (need - d) / d / (a.r + b.r) * 1.0; a.x -= dx * push * b.r; a.y -= dy * push * b.r; b.x += dx * push * a.r; b.y += dy * push * a.r; }
    }
  }

  // Last word to the no-overlap rule, whatever the pulls left behind.
  for (let t = 0; t < 400; t++) {
    let hit = false; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const a = isl[i], b = isl[j], dx = b.x - a.x, dy = b.y - a.y, need = a.r + b.r - margin * 0.3; if (Math.abs(dx) >= need || Math.abs(dy) >= need) continue; const d = Math.hypot(dx, dy) || 0.01; if (d >= need) continue;
      hit = true; const push = (need - d + 0.5) / d / (a.r + b.r); a.x -= dx * push * b.r; a.y -= dy * push * b.r; b.x += dx * push * a.r; b.y += dy * push * a.r;
    }
    if (!hit) break;
  }

  /* 3. Carry districts and files along with their island. Each island turns so its busiest side faces its neighbours. */
  const walk = (i, cx, cy) => {
    x[i] = cx; y[i] = cy;
    for (const it of kids.get(i)) {
      if (it.self) { G0x[i] = cx + it.x; G0y[i] = cy + it.y; for (const c of children(G, i)) if (kind[c] === KIND.FILE) { x[c] += G0x[i]; y[c] += G0y[i]; } }
      else walk(it.i, cx + it.x, cy + it.y);
    }
  };
  const G0x = new Float32Array(N), G0y = new Float32Array(N); // centre of a folder's own block
  for (const q of isl) walk(R[q.i].root, q.x, q.y);

  /* 4. Packages. */
  const sea = [];
  for (const p of G.packages) {
    const m = users.get(p.id); let sx = 0, sy = 0, w = 0; for (const [q, c] of m) { const k = Math.sqrt(c) / Math.max(1, isl[q].r / 200); sx += isl[q].x * k; sy += isl[q].y * k; w += k; }
    r[p.id] = 4.5 + 1.6 * Math.log2(p.reach); if (m.size > 1) sea.push({ id: p.id, x: sx / w, y: sy / w, hx: sx / w, hy: sy / w, r: r[p.id] + 9 });
  }
  sea.sort((a, b) => b.r - a.r || a.id - b.id);
  sea.forEach((s, k) => { const a = k * 2.39996; s.x += Math.cos(a) * (4 + k * 0.6); s.y += Math.sin(a) * (4 + k * 0.6); });
  const laps = sea.length * n > 200000 ? 30 : 90;
  for (let t = 0; t < laps; t++) {
    const grid = new Map(), C = 46; const key = (a, b) => a * 73856093 ^ b * 19349663;
    for (const s of sea) { const k = key(Math.floor(s.x / C), Math.floor(s.y / C)); (grid.get(k) || grid.set(k, []).get(k)).push(s); }
    for (const s of sea) {
      s.x += (s.hx - s.x) * 0.02; s.y += (s.hy - s.y) * 0.02;
      const gx = Math.floor(s.x / C), gy = Math.floor(s.y / C);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const o of grid.get(key(gx + a, gy + b)) || []) if (o !== s) { const dx = s.x - o.x, dy = s.y - o.y, d = Math.hypot(dx, dy) || 0.1, need = s.r + o.r; if (d < need) { const f = (need - d) / d * 0.5; s.x += dx * f; s.y += dy * f; } }
      for (const q of isl) { const dx = s.x - q.x, dy = s.y - q.y, need = q.r - margin / 2 + s.r + 2; if (Math.abs(dx) < need && Math.abs(dy) < need) { const d = Math.hypot(dx, dy) || 0.1; if (d < need) { const f = (need - d) / d; s.x += dx * f; s.y += dy * f; } } }
    }
  }
  for (const s of sea) { x[s.id] = s.x; y[s.id] = s.y; }
  // Packages only one repository uses line its coast.
  const coast = isl.map(() => []);
  for (const p of G.packages) if (users.get(p.id).size === 1) coast[[...users.get(p.id).keys()][0]].push(p.id);
  coast.forEach((list, q) => {
    const c = isl[q]; let ring = 0, k = 0; const R0 = r[R[q].root] + 13;
    while (k < list.length) { const rr = R0 + ring * 15, cap = Math.max(6, Math.floor(2 * Math.PI * rr / 15)); const m = Math.min(cap, list.length - k); for (let j = 0; j < m; j++, k++) { const a = -Math.PI / 2 + (j + ring * 0.5) / Math.max(m, cap * 0.999) * 2 * Math.PI; x[list[k]] = c.x + Math.cos(a) * rr; y[list[k]] = c.y + Math.sin(a) * rr; } ring++; }
  });

  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const grow = i => { x0 = Math.min(x0, x[i] - r[i]); y0 = Math.min(y0, y[i] - r[i]); x1 = Math.max(x1, x[i] + r[i]); y1 = Math.max(y1, y[i] + r[i]); };
  for (const q of R) grow(q.root); for (const s of sea) grow(s.id);
  if (!R.length) { x0 = y0 = -100; x1 = y1 = 100; }
  // True extent of each island, which is usually smaller than the circle it was packed in.
  const extent = new Map(R.map(q => { const e = [Infinity, Infinity, -Infinity, -Infinity]; for (let i = q.root; i < q.file0; i++) { e[0] = Math.min(e[0], G0x[i] - own[i]); e[1] = Math.min(e[1], G0y[i] - own[i]); e[2] = Math.max(e[2], G0x[i] + own[i]); e[3] = Math.max(e[3], G0y[i] + own[i]); } return [q.root, e]; }));
  return { x, y, r, own, ox: G0x, oy: G0y, extent, bounds: [x0, y0, x1, y1], margin };
}
