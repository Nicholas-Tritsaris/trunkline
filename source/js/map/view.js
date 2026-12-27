/**
 * The map. Draws the whole account on one canvas and decides, like a road map, what is worth
 * showing at each scale: far out only islands and trunk roads, closer in streets, then every file.
 */
import { KIND, children, title, outLinks, inLinks, pathOf } from '../../core/unify.js';
import { LINKS, LINK_ID, TYPES, TYPE_IDS } from '../../core/langs.js';
import { PAPERS } from './papers.js';

const UI = 'Tahoma, "Lucida Grande", "DejaVu Sans Condensed", Verdana, sans-serif';
const SERIF = 'Georgia, "Times New Roman", serif';
const TAU = Math.PI * 2;
const HIGHWAY = new Set([LINK_ID.repodep, LINK_ID.code, LINK_ID.asset, LINK_ID.doc]);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class MapView {
  constructor(canvas, { icon, onHover, onPick, onOpen, onView, now = () => performance.now() } = {}) {
    this.c = canvas; this.ctx = canvas.getContext('2d'); this.icon = icon || (() => null); this.now = now;
    this.on = { hover: onHover || (() => { }), pick: onPick || (() => { }), open: onOpen || (() => { }), view: onView || (() => { }) };
    this.paper = PAPERS.atlas; this.w = 1; this.h = 1; this.dpr = 1;
    this.cam = { x: 0, y: 0, k: 1 }; this.sprites = new Map();
    this.links = LINKS.map(() => true); this.types = TYPE_IDS.map(() => true); this.off = new Set(); // hidden repositories
    this.packages = 'shared'; this.labels = true; this.focus = null; this.pick = -1; this.hover = -1; this.cost = 0;
  }

  setGraph(G, L) {
    this.G = G; this.L = L; this.focus = null; this.pick = -1; this.hover = -1; this.off = new Set();
    // Bend each street-level link through the district both ends share, so related links run together.
    const n = G.M, cx = this.cx = new Float32Array(n), cy = this.cy = new Float32Array(n);
    for (let l = 0; l < n; l++) {
      const a = G.src[l], b = G.dst[l], mx = (L.x[a] + L.x[b]) / 2, my = (L.y[a] + L.y[b]) / 2;
      if (G.repo[a] === G.repo[b] && G.repo[a] >= 0) {
        const up = new Set(); let p = a; while (p >= 0) { up.add(p); p = G.parent[p]; } p = b; while (p >= 0 && !up.has(p)) p = G.parent[p];
        if (p >= 0 && G.kind[p] <= KIND.FOLDER && !(G.parent[a] === G.parent[b])) { cx[l] = mx * 0.45 + L.ox[p] * 0.55; cy[l] = my * 0.45 + L.oy[p] * 0.55; }
        else { cx[l] = mx - (L.y[b] - L.y[a]) * 0.18; cy[l] = my + (L.x[b] - L.x[a]) * 0.18; }
      } else { cx[l] = mx - (L.y[b] - L.y[a]) * 0.12; cy[l] = my + (L.x[b] - L.x[a]) * 0.12; }
    }
    this.buildRoads();
    // Links per repository, so only visible islands are walked.
    this.repoLinks = new Map(G.repos.map(R => [R.root, []])); for (let l = 0; l < n; l++) { const r = G.repo[G.src[l]]; if (r >= 0 && r === G.repo[G.dst[l]]) this.repoLinks.get(r).push(l); }
    this.fit(false);
  }

  /** Totals of links between each pair of islands. */
  buildRoads() {
    const { G } = this, roads = new Map(), spurs = new Map();
    for (let l = 0; l < G.M; l++) {
      const a = G.repo[G.src[l]], b = G.repo[G.dst[l]], t = G.ltype[l]; if (!this.links[t]) continue;
      if (G.kind[G.dst[l]] === KIND.PACKAGE) { if (this.off.has(a)) continue; const k = G.dst[l] + ':' + a; const s = spurs.get(k); if (s) s.n++; else spurs.set(k, { p: G.dst[l], r: a, n: 1 }); continue; }
      if (a < 0 || b < 0 || a === b || this.off.has(a) || this.off.has(b)) continue;
      const k = Math.min(a, b) + ':' + Math.max(a, b), r = roads.get(k) || roads.set(k, { a: Math.min(a, b), b: Math.max(a, b), n: 0, by: LINKS.map(() => 0) }).get(k); r.n++; r.by[t]++;
    }
    this.roads = [...roads.values()].sort((p, q) => p.n - q.n); this.spurs = [...spurs.values()];
    for (const r of this.roads) { const code = r.by.reduce((s, v, i) => s + (HIGHWAY.has(i) ? v : 0), 0); r.kind = code ? 'highway' : r.by[LINK_ID.web] ? 'ferry' : r.by[LINK_ID.fork] ? 'fork' : 'copy'; }
    // Rank them, so that far out only the roads that matter are drawn: each island keeps its busiest two.
    const kept = new Map(); this.roads.slice().reverse().forEach((r, i) => { const a = kept.get(r.a) || 0, b = kept.get(r.b) || 0; r.rank = a < 2 || b < 2 ? i * 0.25 : i; kept.set(r.a, a + 1); kept.set(r.b, b + 1); });
  }
  /** Roads worth drawing at this scale. The rest appear as you come closer or point at an island. */
  roadsHere() { const z = this.cam.k / this.fitScale(), room = 26 + this.G.repos.length * 0.55 * Math.min(6, z) ; return this.roads.filter(r => r.rank < room && (this.inView((this.L.x[r.a] + this.L.x[r.b]) / 2, (this.L.y[r.a] + this.L.y[r.b]) / 2, Math.hypot(this.L.x[r.a] - this.L.x[r.b], this.L.y[r.a] - this.L.y[r.b]) / 2 + 20))); }

  /* ---------- camera ---------- */
  resize(w, h, dpr = 1) { this.w = w; this.h = h; this.dpr = dpr; this.c.width = Math.round(w * dpr); this.c.height = Math.round(h * dpr); this.snap = null; this.touch(); }
  sx(x) { return (x - this.cam.x) * this.cam.k + this.w / 2; }
  sy(y) { return (y - this.cam.y) * this.cam.k + this.h / 2; }
  toWorld(px, py) { return [(px - this.w / 2) / this.cam.k + this.cam.x, (py - this.h / 2) / this.cam.k + this.cam.y]; }
  fitScale() { const [a, b, c, d] = this.L.bounds; return Math.min(this.w / (c - a + 90), this.h / (d - b + 90)); }
  limits() { const f = this.fitScale(); return [f * 0.6, 14]; }
  fit(animate = true) { if (!this.L) return; const [a, b, c, d] = this.L.bounds; this.go((a + c) / 2, (b + d) / 2, Math.min(3, this.fitScale()), animate); }
  zoomTo(i, animate = true) {
    const { L, G } = this, file = G.kind[i] >= KIND.FILE, r = file ? 0 : Math.max(L.r[i], 14);
    this.go(L.x[i], L.y[i], file ? Math.max(this.cam.k, 4.2) : Math.min(8, Math.min(this.w, this.h) / (r * 2.5)), animate);
  }
  go(x, y, k, animate = true) {
    const [lo, hi] = this.L ? this.limits() : [0.01, 14]; k = clamp(k, lo, hi);
    const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!animate || reduce) { this.fly = null; Object.assign(this.cam, { x, y, k }); this.touch(); return; }
    this.fly = { from: { ...this.cam }, to: { x, y, k }, t0: this.now(), ms: 420 }; this.touch();
  }
  zoomBy(f, px = this.w / 2, py = this.h / 2, animate = false) {
    const [lo, hi] = this.limits(), base = this.fly ? this.fly.to : this.cam, k = clamp(base.k * f, lo, hi);
    const [wx, wy] = [(px - this.w / 2) / base.k + base.x, (py - this.h / 2) / base.k + base.y];
    this.go(wx - (px - this.w / 2) / k, wy - (py - this.h / 2) / k, k, animate);
  }
  panBy(dx, dy, animate = false) { const b = this.fly ? this.fly.to : this.cam; this.go(b.x - dx / b.k, b.y - dy / b.k, b.k, animate); }

  /* ---------- scheduling ---------- */
  touch(moving = false) { this.moving = moving || !!this.fly; if (this.queued) return; this.queued = true; requestAnimationFrame(() => { this.queued = false; this.frame(); }); }
  frame() {
    if (!this.G) return;
    if (this.fly) {
      const f = this.fly, t = clamp((this.now() - f.t0) / f.ms, 0, 1), e = 1 - (1 - t) ** 3, k = f.from.k * (f.to.k / f.from.k) ** e;
      // Move so that the zoom centre stays put on screen while the scale changes.
      const s = Math.abs(f.to.k - f.from.k) < 1e-6 ? e : (1 / f.from.k - 1 / k) / (1 / f.from.k - 1 / f.to.k);
      this.cam = { x: f.from.x + (f.to.x - f.from.x) * s, y: f.from.y + (f.to.y - f.from.y) * s, k }; if (t >= 1) { this.cam = { ...f.to }; this.fly = null; }
    }
    const quick = (this.fly || this.moving) && this.cost > 26 && this.snap;
    if (quick) this.blit(); else { const t = this.now(); this.draw(); this.cost = this.now() - t; if (this.cost > 26) this.keep(); else this.snap = null; }
    this.on.view(this.cam);
    if (this.fly) this.touch(true); else if (quick) { clearTimeout(this.settle); this.settle = setTimeout(() => { this.moving = false; this.touch(); }, 90); }
  }
  /** On slow frames keep a picture of the last full drawing and move that while the map is moving. */
  keep() { const s = this.snap?.c || document.createElement('canvas'); if (s.width !== this.c.width || s.height !== this.c.height) { s.width = this.c.width; s.height = this.c.height; } const x = s.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.drawImage(this.c, 0, 0); this.snap = { c: s, cam: { ...this.cam } }; }
  blit() {
    const { ctx, snap, cam, w, h, dpr } = this, f = cam.k / snap.cam.k, dx = (snap.cam.x - cam.x) * cam.k + w / 2 - w / 2 * f, dy = (snap.cam.y - cam.y) * cam.k + h / 2 - h / 2 * f;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = this.paper.water; ctx.fillRect(0, 0, w, h); ctx.drawImage(snap.c, dx, dy, w * f, h * f);
  }

  /* ---------- drawing ---------- */
  shown(i) { const { G } = this; const k = G.kind[i]; if (k === KIND.PACKAGE) { const p = G.pkgAt.get(i); return this.packages === 'all' || (this.packages === 'shared' && p.reach > 1); } if (this.off.has(G.repo[i])) return false; return k !== KIND.FILE || this.types[G.type[i]]; }
  inView(x, y, r) { const sx = this.sx(x), sy = this.sy(y), s = r * this.cam.k; return sx + s > -20 && sy + s > -20 && sx - s < this.w + 20 && sy - s < this.h + 20; }

  draw() {
    const { ctx, w, h, dpr, G, L, paper: P, cam } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.globalAlpha = 1; ctx.fillStyle = P.water; ctx.fillRect(0, 0, w, h); ctx.lineJoin = ctx.lineCap = 'round';
    this.boxes = []; this.drawGrid();
    const isl = this.visible = G.repos.filter(R => !this.off.has(R.root) && this.inView(L.x[R.root], L.y[R.root], L.r[R.root] + 30));
    const shapes = isl.map(R => this.shape(R));
    this.coast(shapes, 13, P.shelf);
    this.drawRoads(); this.drawSpurs();
    this.coast(shapes, 1.4 / cam.k, P.shade, 2.2, 3); this.coast(shapes, 1.3 / cam.k, P.coast); this.coast(shapes, 0, P.land);
    this.drawDistricts(isl); this.drawStreets(isl); this.drawLinks(isl); this.drawFiles(isl); this.drawPackages();
    if (this.focus) this.drawFocus();
    this.drawShields(); if (this.labels) this.drawLabels(isl);
    if (this.pick >= 0) this.ring(this.pick, true); if (this.hover >= 0 && this.hover !== this.pick) this.ring(this.hover, false);
  }

  drawGrid() {
    const { ctx, w, h, cam, paper: P } = this; let step = 40; while (step * cam.k < 38) step *= 2; while (step * cam.k > 90) step /= 2;
    ctx.strokeStyle = P.grid; ctx.lineWidth = 1; ctx.beginPath();
    const [x0, y0] = this.toWorld(0, 0), [x1, y1] = this.toWorld(w, h);
    for (let x = Math.floor(x0 / step) * step; x < x1; x += step) { const s = Math.round(this.sx(x)) + .5; ctx.moveTo(s, 0); ctx.lineTo(s, h); }
    for (let y = Math.floor(y0 / step) * step; y < y1; y += step) { const s = Math.round(this.sy(y)) + .5; ctx.moveTo(0, s); ctx.lineTo(w, s); }
    ctx.stroke();
  }

  /** Discs and necks that make up an island's outline at this scale. */
  shape(R) {
    const { G, L, cam } = this, discs = [], necks = []; const end = R.file0;
    for (let i = R.root; i < end; i++) {
      const o = L.own[i]; if (i !== R.root && L.r[i] * cam.k < 1.2) continue;
      if (!this.inView(L.x[i], L.y[i], L.r[i] + 16)) continue;
      discs.push(L.ox[i], L.oy[i], o); const p = G.parent[i];
      if (p >= 0) necks.push(L.ox[p], L.oy[p], L.ox[i], L.oy[i], clamp(Math.min(o, L.own[p]) * 0.9, 4, 34));
    }
    return { R, discs, necks };
  }
  coast(shapes, grow, color, dx = 0, dy = 0) {
    // Each island is filled on its own: one path holding every disc on the map is many times slower.
    const { ctx, cam } = this, k = cam.k; ctx.fillStyle = ctx.strokeStyle = color;
    for (const { discs, necks } of shapes) {
      const wide = new Map(); ctx.beginPath();
      for (let i = 0; i < discs.length; i += 3) { const x = this.sx(discs[i]) + dx, y = this.sy(discs[i + 1]) + dy, r = (discs[i + 2] + grow) * k; ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, TAU); }
      for (let i = 0; i < necks.length; i += 5) { const q = Math.round((necks[i + 4] + grow * 2) * k * 2) / 2; if (q < 0.5) continue; (wide.get(q) || wide.set(q, []).get(q)).push(necks[i], necks[i + 1], necks[i + 2], necks[i + 3]); }
      ctx.fill();
      for (const [q, a] of wide) { ctx.lineWidth = q; ctx.beginPath(); for (let i = 0; i < a.length; i += 4) { ctx.moveTo(this.sx(a[i]) + dx, this.sy(a[i + 1]) + dy); ctx.lineTo(this.sx(a[i + 2]) + dx, this.sy(a[i + 3]) + dy); } ctx.stroke(); }
    }
  }

  drawDistricts(isl) {
    const { ctx, G, L, cam, paper: P } = this, k = cam.k, bins = [[], []];
    for (const R of isl) for (let i = R.root; i < R.file0; i++) { const s = L.own[i] * k; if (s < 5 || !this.inView(L.ox[i], L.oy[i], L.own[i])) continue; let d = 0, p = i; while ((p = G.parent[p]) >= 0) d++; bins[d & 1].push(i); }
    bins.forEach((b, j) => {
      ctx.fillStyle = P.district[j]; ctx.beginPath(); for (const i of b) { const x = this.sx(L.ox[i]), y = this.sy(L.oy[i]), r = (L.own[i] - 1.6) * k; ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, TAU); } ctx.fill();
      ctx.strokeStyle = P.districtLine; ctx.lineWidth = 1; ctx.stroke();
    });
  }
  /** Folders inside folders, drawn as streets. */
  drawStreets(isl) {
    const { ctx, G, L, cam, paper: P } = this, k = cam.k, lines = [[], [], []];
    for (const R of isl) for (let i = R.root + 1; i < R.file0; i++) {
      if (L.r[i] * k < 7) continue; const p = G.parent[i]; const x0 = L.ox[p], y0 = L.oy[p], x1 = L.ox[i], y1 = L.oy[i], d = Math.hypot(x1 - x0, y1 - y0) || 1, a = Math.max(0, L.own[p] - 2) / d, b = 1 - Math.max(0, L.own[i] - 2) / d;
      if (a >= b) continue; lines[L.r[i] > 90 ? 0 : L.r[i] > 30 ? 1 : 2].push(x0 + (x1 - x0) * a, y0 + (y1 - y0) * a, x0 + (x1 - x0) * b, y0 + (y1 - y0) * b);
    }
    [[5.5, 3.5], [4, 2.4], [3, 1.6]].forEach(([wide, thin], j) => { const s = clamp(k * 1.7, 0.26, 2); for (const [lw, c] of [[wide * s, P.streetEdge], [thin * s, P.street]]) { ctx.strokeStyle = c; ctx.lineWidth = lw; ctx.lineCap = 'butt'; ctx.beginPath(); const a = lines[j]; for (let i = 0; i < a.length; i += 4) { ctx.moveTo(this.sx(a[i]), this.sy(a[i + 1])); ctx.lineTo(this.sx(a[i + 2]), this.sy(a[i + 3])); } ctx.stroke(); } });
    ctx.lineCap = 'round';
  }

  /** A small raised tile, drawn once per type and size and then stamped. */
  tile(type, s, tone = '') {
    const key = type + '|' + s + tone; let t = this.sprites.get(key); if (t) return t;
    const d = this.dpr, c = document.createElement('canvas'); c.width = c.height = Math.ceil((s + 3) * d); const x = c.getContext('2d'); x.scale(d, d);
    const col = type === 'pkg' ? '#d9a441' : TYPES[TYPE_IDS[type]].color, rad = s > 9 ? Math.min(3, s / 7) : 0;
    const box = (a, b, q, r) => { x.beginPath(); if (r) x.roundRect(a, b, q, q, r); else x.rect(a, b, q, q); };
    if (s >= 6) { x.fillStyle = 'rgba(40,40,30,.28)'; box(1.2, 1.6, s, rad); x.fill(); }
    x.fillStyle = shade(col, -this.paper.tileDark); box(0, 0, s, rad); x.fill();
    const g = x.createLinearGradient(0, 1, 0, s - 1); g.addColorStop(0, shade(col, 0.42)); g.addColorStop(0.48, shade(col, 0.1)); g.addColorStop(0.5, col); g.addColorStop(1, shade(col, -0.12)); x.fillStyle = g; box(1, 1, s - 2, Math.max(0, rad - 1)); x.fill();
    if (s >= 9) { x.strokeStyle = 'rgba(255,255,255,.55)'; x.lineWidth = 1; x.beginPath(); x.moveTo(1.5 + rad / 2, 1.5); x.lineTo(s - 1.5 - rad / 2, 1.5); x.stroke(); }
    this.sprites.set(key, c); return c;
  }
  drawFiles(isl, only = null) {
    const { ctx, G, L, cam } = this, k = cam.k, flat = new Map(), big = [];
    const put = i => {
      if (!this.types[G.type[i]]) return; const s = 2 * L.r[i] * k, x = this.sx(L.x[i]), y = this.sy(L.y[i]); if (x < -s || y < -s || x > this.w + s || y > this.h + s) return;
      // Below two pixels the gaps between tiles flicker into stripes, so the tiles close up into one paler tone.
      if (s < 5) { const shut = s < 1.9, t = shut ? ~G.type[i] : G.type[i]; (flat.get(t) || flat.set(t, []).get(t)).push(x, y, shut ? Math.max(s + 1.6 * k + 0.3, 0.9) : s); } else big.push(i, x, y, Math.round(s));
    };
    if (only) for (const i of only) put(i);
    else for (const R of isl) {
      // Skip whole districts that are off screen.
      for (let f = R.root; f < R.file0; f++) { if (!L.own[f] || !this.inView(L.ox[f], L.oy[f], L.own[f])) continue; for (const c of children(G, f)) if (G.kind[c] === KIND.FILE) put(c); }
    }
    for (const [t, a] of flat) { ctx.fillStyle = TYPES[TYPE_IDS[t < 0 ? ~t : t]].color; ctx.globalAlpha = t < 0 ? 0.62 : 1; ctx.beginPath(); for (let j = 0; j < a.length; j += 3) { const s = a[j + 2]; ctx.rect(a[j] - s / 2, a[j + 1] - s / 2, s, s); } ctx.fill(); } ctx.globalAlpha = 1;
    for (let j = 0; j < big.length; j += 4) {
      const s = big[j + 3], t = this.tile(G.type[big[j]], s), x = Math.round((big[j + 1] - s / 2) * this.dpr) / this.dpr, y = Math.round((big[j + 2] - s / 2) * this.dpr) / this.dpr;
      ctx.drawImage(t, x, y, s + 3, s + 3);
      if (s >= 24) { const im = this.icon(TYPES[TYPE_IDS[G.type[big[j]]]].icon); if (im) { const q = s >= 44 ? 32 : 16; ctx.imageSmoothingEnabled = false; ctx.drawImage(im, Math.round(x + (s - q) / 2), Math.round(y + (s - q) / 2), q, q); ctx.imageSmoothingEnabled = true; } }
    }
  }

  curve(l) { const { ctx, G, L, cx, cy } = this, a = G.src[l], b = G.dst[l]; ctx.moveTo(this.sx(L.x[a]), this.sy(L.y[a])); ctx.quadraticCurveTo(this.sx(cx[l]), this.sy(cy[l]), this.sx(L.x[b]), this.sy(L.y[b])); }
  drawLinks(isl) {
    const { ctx, G, L, cam, paper: P } = this, k = cam.k, by = LINKS.map(() => []);
    for (const R of isl) { if (L.r[R.root] * k < 110) continue; const list = this.repoLinks.get(R.root); if (list.length > 6000 && k < 0.5) continue; for (const l of list) { const t = G.ltype[l]; if (!this.links[t] || !this.shown(G.src[l]) || !this.shown(G.dst[l])) continue; const x0 = this.sx(L.x[G.src[l]]), x1 = this.sx(L.x[G.dst[l]]), y0 = this.sy(L.y[G.src[l]]), y1 = this.sy(L.y[G.dst[l]]); if ((x0 < 0 && x1 < 0) || (y0 < 0 && y1 < 0) || (x0 > this.w && x1 > this.w) || (y0 > this.h && y1 > this.h)) continue; by[t].push(l); } }
    const total = by.reduce((s, b) => s + b.length, 0); if (!total) return;
    ctx.globalAlpha = clamp(P.linkAlpha * (900 / (900 + total)) + 0.12, 0.12, P.linkAlpha) * clamp(k * 1.6, 0.6, 1.2); ctx.lineWidth = clamp(0.7 + k * 0.16, 0.8, 1.7);
    // Past a few thousand the lines blend into one tint anyway, so an even sample stands for the rest. Short paths stroke faster than one long one.
    const step = Math.max(1, Math.ceil(total / 3500));
    by.forEach((b, t) => { if (!b.length) return; ctx.strokeStyle = LINKS[t].color; const s = b.length > 200 ? step : 1; let c = 0; ctx.beginPath(); for (let j = 0; j < b.length; j += s) { this.curve(b[j]); if (++c % 8 === 0) { ctx.stroke(); ctx.beginPath(); } } ctx.stroke(); }); ctx.globalAlpha = 1;
  }

  roadPath(r) { const { ctx, L } = this, ax = this.sx(L.x[r.a]), ay = this.sy(L.y[r.a]), bx = this.sx(L.x[r.b]), by = this.sy(L.y[r.b]); ctx.moveTo(ax, ay); ctx.quadraticCurveTo((ax + bx) / 2 - (by - ay) * 0.1, (ay + by) / 2 + (bx - ax) * 0.1, bx, by); }
  roadWidth(r) { return clamp((1.6 + Math.log2(1 + r.n) * 0.75) * clamp(0.75 + this.cam.k * 0.5, 0.75, 1.5), 1.6, 11); }
  drawRoads(set = null) {
    const { ctx, paper: P } = this, list = this.near = set || this.roadsHere(); if (!list.length) return;
    const lay = (kind, fn) => { for (const r of list) if (r.kind === kind) { ctx.beginPath(); this.roadPath(r); fn(this.roadWidth(r)); } };
    lay('copy', () => { ctx.setLineDash([2, 4]); ctx.strokeStyle = P.copy; ctx.lineWidth = 1.6; ctx.stroke(); });
    lay('ferry', q => { ctx.setLineDash([7, 5]); ctx.strokeStyle = P.ferry; ctx.lineWidth = Math.min(2.6, q * 0.6); ctx.stroke(); });
    lay('fork', () => { ctx.setLineDash([]); ctx.strokeStyle = P.fork; ctx.lineWidth = 2.4; ctx.stroke(); }); ctx.setLineDash([]);
    const major = list.filter(r => r.kind === 'highway');
    const top = this.roads.length ? this.roads[this.roads.length - 1].n : 1, grand = r => r.n > Math.max(3, top * 0.06);
    for (const pass of [false, true]) for (const [extra, i] of [[1.8, 0], [0, 1]]) for (const r of major) if (grand(r) === pass) { ctx.beginPath(); this.roadPath(r); ctx.strokeStyle = pass ? [P.highwayEdge, P.highway][i] : [P.highwayEdge, P.minor][i]; ctx.lineWidth = (pass ? this.roadWidth(r) : 1.8) + (pass ? extra : extra * 0.8); ctx.globalAlpha = pass ? 1 : 0.8; ctx.stroke(); } ctx.globalAlpha = 1;
  }
  drawSpurs() {
    if (this.packages === 'none' || !this.links[LINK_ID.package]) return;
    const { ctx, G, L, paper: P } = this; ctx.strokeStyle = P.packageRoad; ctx.lineWidth = clamp(this.cam.k * 1.4, 0.7, 1.6); const z = this.cam.k / this.fitScale(); if (this.spurs.length > 160 && z < 2.4) return; ctx.beginPath();
    for (const s of this.spurs) { const p = G.pkgAt.get(s.p); if (!this.shown(s.p) || p.reach < 2 || (this.spurs.length > 400 && p.reach > 3 * z) || !this.inView(L.x[s.p], L.y[s.p], 8)) continue; ctx.moveTo(this.sx(L.x[s.p]), this.sy(L.y[s.p])); ctx.lineTo(this.sx(L.x[s.r]), this.sy(L.y[s.r])); } ctx.stroke();
  }
  drawPackages(only = null) {
    if (this.packages === 'none' && !only) return; const { ctx, G, L, cam } = this;
    for (const p of G.packages) {
      if (only ? !only.has(p.id) : (!this.shown(p.id) || (this.spurs.length > 160 && this.cam.k / this.fitScale() < 1.7 && p.reach < 6))) continue; const s = Math.round(clamp(2 * L.r[p.id] * cam.k * 1.25, 3, 40)), x = this.sx(L.x[p.id]), y = this.sy(L.y[p.id]); if (x < -20 || y < -20 || x > this.w + 20 || y > this.h + 20) continue;
      if (s >= 15) { const im = this.icon('package'), q = s >= 34 ? 32 : 16; if (im) { ctx.imageSmoothingEnabled = false; ctx.drawImage(im, Math.round(x - q / 2), Math.round(y - q / 2), q, q); ctx.imageSmoothingEnabled = true; continue; } }
      if (s < 5) { ctx.fillStyle = '#a8741a'; ctx.fillRect(x - s / 2, y - s / 2, s, s); } else ctx.drawImage(this.tile('pkg', s), Math.round(x - s / 2), Math.round(y - s / 2), s + 3, s + 3);
    }
  }

  /** Mute everything, then draw the chosen nodes and links at full strength on top. */
  drawFocus() {
    const { ctx, G, L, focus: F, paper: P, cam } = this; ctx.fillStyle = P.veil; ctx.fillRect(0, 0, this.w, this.h);
    const cross = [], inner = LINKS.map(() => []), far = new Map();
    for (const l of F.links) {
      const a = G.repo[G.src[l]], b = G.repo[G.dst[l]]; if (!this.links[G.ltype[l]] && !F.force) continue; if (!this.shown(G.src[l]) || (!this.shown(G.dst[l]) && G.kind[G.dst[l]] !== KIND.PACKAGE)) continue;
      if (a !== b) cross.push(l); else if (L.r[a] * cam.k > 30) inner[G.ltype[l]].push(l);
    }
    // Too many separate links between islands turn to mud, so they are drawn as one road per pair until you zoom in.
    if (cross.length > 260) { for (const l of cross) { const a = G.repo[G.src[l]], b = G.repo[G.dst[l]] >= 0 ? G.repo[G.dst[l]] : G.dst[l], k = a + ':' + b; const r = far.get(k) || far.set(k, { l, n: 0, a, b }).get(k); r.n++; } }
    const stroke = (list, color, w) => { if (!list.length) return; for (const [q, c] of [[w + 1.8, 'rgba(255,255,255,.75)'], [w, color]]) { ctx.strokeStyle = c; ctx.lineWidth = q; ctx.beginPath(); for (const l of list) this.curve(l); ctx.stroke(); } };
    const w = clamp(1.1 + cam.k * 0.2, 1.2, 2.2);
    if (far.size) for (const r of far.values()) { ctx.strokeStyle = LINKS[G.ltype[r.l]].color; ctx.globalAlpha = 0.8; ctx.lineWidth = clamp(1 + Math.log2(r.n) * 0.7, 1.2, 6); ctx.beginPath(); ctx.moveTo(this.sx(L.x[r.a]), this.sy(L.y[r.a])); ctx.lineTo(this.sx(L.x[r.b]), this.sy(L.y[r.b])); ctx.stroke(); ctx.globalAlpha = 1; }
    else LINKS.forEach((q, t) => stroke(cross.filter(l => G.ltype[l] === t), q.color, w));
    inner.forEach((b, t) => stroke(b, LINKS[t].color, w * (b.length > 400 ? 0.7 : 1)));
    if (F.arrows !== false && F.links.length < 400) for (const l of F.links) if (this.links[G.ltype[l]] || F.force) this.arrow(l, w);
    const files = [], packs = new Set(); for (const i of F.nodes) { if (G.kind[i] === KIND.FILE) files.push(i); else if (G.kind[i] === KIND.PACKAGE) packs.add(i); }
    this.drawFiles([], files); this.drawPackages(packs);
    if (F.mark) for (const i of F.mark) if (this.shown(i)) this.ring(i, false, true);
  }
  arrow(l, w) {
    const { ctx, G, L, cx, cy } = this, b = G.dst[l], bx = this.sx(L.x[b]), by = this.sy(L.y[b]); if (!this.shown(b) && G.kind[b] !== KIND.PACKAGE) return; if (bx < -9 || by < -9 || bx > this.w + 9 || by > this.h + 9) return;
    const a = Math.atan2(by - this.sy(cy[l]), bx - this.sx(cx[l])), s = 4 + w * 1.6, back = Math.min(26, L.r[b] * this.cam.k * (G.kind[b] <= KIND.FOLDER ? 0 : 1)) + 1, x = bx - Math.cos(a) * back, y = by - Math.sin(a) * back;
    ctx.fillStyle = LINKS[G.ltype[l]].color; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - Math.cos(a - 0.42) * s, y - Math.sin(a - 0.42) * s); ctx.lineTo(x - Math.cos(a + 0.42) * s, y - Math.sin(a + 0.42) * s); ctx.fill();
  }

  ring(i, strong, mark = false) {
    const { ctx, G, L, paper: P, cam } = this; if (!this.shown(i) && G.kind[i] !== KIND.PACKAGE) return; const x = this.sx(L.x[i]), y = this.sy(L.y[i]), k = cam.k;
    ctx.beginPath();
    if (G.kind[i] >= KIND.FILE) { const s = Math.max(2 * L.r[i] * k * (G.kind[i] === KIND.PACKAGE ? 1.25 : 1), 5) + (strong ? 5 : 3); ctx.roundRect(Math.round(x - s / 2) , Math.round(y - s / 2), Math.round(s), Math.round(s), 2.5); }
    else { ctx.arc(x, y, L.r[i] * k + (G.parent[i] < 0 ? 9 : 2), 0, TAU); }
    if (strong) { ctx.strokeStyle = P.pickEdge; ctx.lineWidth = 4.4; ctx.stroke(); ctx.strokeStyle = P.pick; ctx.lineWidth = 2.6; } else { ctx.strokeStyle = mark ? P.pick : P.text; ctx.lineWidth = mark ? 1.6 : 1.2; }
    ctx.stroke();
  }

  /* ---------- lettering ---------- */
  free(x, y, w, h) { for (const b of this.boxes) if (x < b[0] + b[2] && x + w > b[0] && y < b[1] + b[3] && y + h > b[1]) return false; return true; }
  letter(text, x, y, { font, size, color, halo, force = false, pad = 2, spacing = 0 }) {
    const { ctx } = this; ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; if ('letterSpacing' in ctx) ctx.letterSpacing = spacing + 'px';
    const w = ctx.measureText(text).width, bx = x - w / 2 - pad, by = y - size / 2 - pad;
    if (bx > this.w || by > this.h || bx + w < 0 || by + size < 0) return false; if (!force && !this.free(bx, by, w + pad * 2, size + pad * 2)) return false;
    this.boxes.push([bx, by, w + pad * 2, size + pad * 2]); ctx.strokeStyle = halo; ctx.lineWidth = 3.2; ctx.strokeText(text, x, y); ctx.fillStyle = color; ctx.fillText(text, x, y); if ('letterSpacing' in ctx) ctx.letterSpacing = '0px'; return true;
  }
  drawShields() {
    const { ctx, L, paper: P } = this; if (this.focus || !this.labels) return; let n = 0;
    for (let i = this.near.length - 1; i >= 0 && n < 22; i--) {
      const r = this.near[i]; if (r.n < 2 || r.kind !== 'highway') continue; const ax = this.sx(L.x[r.a]), ay = this.sy(L.y[r.a]), bx = this.sx(L.x[r.b]), by = this.sy(L.y[r.b]), k = this.cam.k, d = Math.hypot(ax - bx, ay - by), gap = d - (L.r[r.a] + L.r[r.b]) * k; if (gap < 46) continue;
      // Halfway along the part of the curve that is over water.
      const t = (L.r[r.a] * k + gap / 2) / d, qx = (ax + bx) / 2 - (by - ay) * 0.1, qy = (ay + by) / 2 + (bx - ax) * 0.1, x = (1 - t) ** 2 * ax + 2 * t * (1 - t) * qx + t * t * bx, y = (1 - t) ** 2 * ay + 2 * t * (1 - t) * qy + t * t * by;
      if (x < 0 || y < 0 || x > this.w || y > this.h) continue; const s = String(r.n); ctx.font = `bold 9px ${UI}`; const w = ctx.measureText(s).width + 9; if (!this.free(x - w / 2, y - 8, w, 16)) continue;
      this.boxes.push([x - w / 2, y - 8, w, 16]); ctx.beginPath(); ctx.roundRect(Math.round(x - w / 2) + .5, Math.round(y - 7) + .5, Math.round(w), 13, 4); ctx.fillStyle = P.shield; ctx.fill(); ctx.strokeStyle = P.shieldText; ctx.lineWidth = 1; ctx.stroke(); ctx.fillStyle = P.shieldText; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(s, x + .5, y + .5); n++;
    }
  }
  drawLabels(isl) {
    const { ctx, G, L, cam, paper: P, focus: F } = this, k = cam.k; let left = 190;
    const put = (...a) => { if (left <= 0) return false; const ok = this.letter(...a); if (ok) left--; return ok; };
    if (this.pick >= 0 && this.shown(this.pick)) { const i = this.pick, s = G.kind[i] >= KIND.FILE; if (s) put(G.name[i], this.sx(L.x[i]), this.sy(L.y[i]) + Math.max(8, L.r[i] * k + 11), { font: `bold 11px ${UI}`, size: 11, color: P.text, halo: P.halo, force: true }); }
    // Islands
    const many = isl.length > 60; const seq = isl.slice().sort((a, b) => L.r[b.root] - L.r[a.root]);
    for (const R of seq) {
      const r = L.r[R.root] * k, near = r > this.w * 0.55; if (near) continue; const nm = R.kind === 'gist' ? title(R) : R.id.split('/')[1]; const size = r > 150 ? 15 : r > 70 ? 13 : r > 26 ? 12 : 11;
      if (many && r < 5) continue; const e = L.extent.get(R.root), x = this.sx((e[0] + e[2]) / 2), y = this.sy(L.y[R.root]), y0 = this.sy(e[1]), y1 = this.sy(e[3]); const text = nm.length > 34 ? nm.slice(0, 32) + '…' : nm, o = { font: `bold ${size}px ${UI}`, size, color: P.text, halo: P.halo };
      (r > 130 && !(k > 1 && L.own[R.root] * k > 30) ? put(text, x, y, o) : put(text, x, y1 + 12, o)) || put(text, x, y0 - 10, o) || put(text, x, r > 130 ? y1 + 12 : y, o);
      if (R.meta.private && r > 4) { const im = this.icon('lock'); if (im) ctx.drawImage(im, Math.round(x - 8), Math.round(y0 - (r > 130 ? 6 : 14)), 16, 16); }
    }
    // Names of the people and organisations, set like the names of seas
    if (!F) { const own = new Map(), homes = new Map(); for (const R of G.repos) { if (this.off.has(R.root)) continue; const o = R.kind === 'gist' ? 'Gists' : R.id.split('/')[0]; (homes.get(o) || homes.set(o, []).get(o)).push(R); const b = own.get(o) || own.set(o, [Infinity, Infinity, -Infinity, -Infinity, 0]).get(o); const e = L.extent.get(R.root); b[0] = Math.min(b[0], e[0]); b[1] = Math.min(b[1], e[1]); b[2] = Math.max(b[2], e[2]); b[3] = Math.max(b[3], e[3]); b[4]++; }
      for (const [o, b] of own) { const cx = this.sx((b[0] + b[2]) / 2), size = clamp((b[2] - b[0]) * k / 26, 14, 26), opt = { font: `italic ${Math.round(size)}px ${SERIF}`, size, color: P.sea, halo: P.seaHalo, spacing: Math.round(size * 0.18), pad: 5 }; const tries = [[cx, this.sy(b[1]) - size], [cx, this.sy(b[3]) + size], [this.sx(b[0]) + size * 3, this.sy(b[1]) + size * 2], [this.sx(b[2]) - size * 3, this.sy(b[1]) + size * 2], [this.sx(b[0]) + size * 3, this.sy(b[3]) - size * 2], [this.sx(b[2]) - size * 3, this.sy(b[3]) - size * 2]]; const half = size * o.length * 0.36; for (const R of homes.get(o).sort((p, q) => L.r[q.root] - L.r[p.root]).slice(0, 12)) { const e = L.extent.get(R.root), mx = this.sx((e[0] + e[2]) / 2), my = this.sy((e[1] + e[3]) / 2); tries.push([mx, this.sy(e[1]) - size * 1.7], [mx, this.sy(e[3]) + size * 2.2], [this.sx(e[0]) - half - 16, my], [this.sx(e[2]) + half + 16, my]); } for (const [x, y] of tries) { const lx = clamp(x, size * 3, this.w - size * 3), ly = clamp(y, size, this.h - size); if (this.inWater(lx, ly, size * o.length * 0.36) && this.letter(o, lx, ly, opt)) break; } } }
    // Folders, largest first
    const dir = []; for (const R of isl) if (L.r[R.root] * k > 60) for (let i = R.root + 1; i < R.file0; i++) { const r = L.r[i] * k; if (r > 17 && r < this.w * 0.6 && this.inView(L.x[i], L.y[i], L.r[i])) dir.push(i); }
    dir.sort((a, b) => L.r[b] - L.r[a]); for (const i of dir.slice(0, 260)) { const s = L.r[i] * k > 90 ? 11 : 10; put(G.name[i], this.sx(L.ox[i]), this.sy(L.oy[i]) - Math.max(0, L.own[i] * k - (L.own[i] * k > 26 ? 7 : 0)), { font: `${s}px ${UI}`, size: s, color: P.soft, halo: P.halo, pad: 1 }); }
    // Packages
    if (this.packages !== 'none' || F) { const pk = G.packages.filter(p => (F ? F.nodes.has(p.id) : this.shown(p.id)) && this.inView(L.x[p.id], L.y[p.id], 20)).sort((a, b) => b.reach - a.reach); const lim = F ? 60 : k > 0.8 ? 90 : k > 0.35 ? 36 : 12; for (const p of pk.slice(0, lim)) put(G.name[p.id], this.sx(L.x[p.id]), this.sy(L.y[p.id]) + clamp(L.r[p.id] * k * 1.25, 3, 17) + 8, { font: `10px ${UI}`, size: 10, color: P.id === 'blueprint' ? '#f3dfae' : '#6b4a12', halo: P.halo, pad: 1 }); }
    // Files
    const name = (i, force) => put(G.name[i].length > 28 ? G.name[i].slice(0, 26) + '…' : G.name[i], this.sx(L.x[i]), this.sy(L.y[i]) + L.r[i] * k + 8, { font: `10px ${UI}`, size: 10, color: P.text, halo: P.halo, pad: 1, force });
    if (F && F.nodes.size < 1500) { let n = 0; for (const i of F.nodes) if (G.kind[i] === KIND.FILE && this.shown(i) && this.inView(L.x[i], L.y[i], 5) && n < 70 && i !== this.pick) { if (k > 0.45 || F.nodes.size < 24) { if (name(i)) n++; } } }
    if (k > 2.4) { const f = []; for (const R of isl) for (let d = R.root; d < R.file0; d++) if (L.own[d] && this.inView(L.ox[d], L.oy[d], L.own[d])) for (const c of children(G, d)) if (G.kind[c] === KIND.FILE && this.shown(c) && this.inView(L.x[c], L.y[c], L.r[c])) f.push(c); f.sort((a, b) => L.r[b] - L.r[a]); for (const i of f.slice(0, 400)) if (i !== this.pick) name(i); }
  }
  inWater(x, y, half) { const { G, L, cam } = this; for (const R of G.repos) { if (this.off.has(R.root)) continue; const e = L.extent.get(R.root); if (this.sx(e[0]) - 10 < x + half && this.sx(e[2]) + 10 > x - half && this.sy(e[1]) - 14 < y + 12 && this.sy(e[3]) + 14 > y - 12) return false; } void cam; return true; }

  /* ---------- finding what is under the pointer ---------- */
  at(px, py) {
    const { G, L, cam } = this; if (!G) return -1; const [x, y] = this.toWorld(px, py), slack = 3 / cam.k;
    if (this.packages !== 'none' || this.focus) for (const p of G.packages) if (this.shown(p.id) || this.focus?.nodes.has(p.id)) { const r = Math.max(L.r[p.id] * 1.25, 6 / cam.k); if (Math.abs(L.x[p.id] - x) < r && Math.abs(L.y[p.id] - y) < r) return p.id; }
    for (const R of G.repos) {
      if (this.off.has(R.root)) continue; const dx = L.x[R.root] - x, dy = L.y[R.root] - y, rr = L.r[R.root] + Math.max(slack, 4); if (dx * dx + dy * dy > rr * rr) continue;
      let node = R.root; for (;;) {
        let next = -1; if (Math.hypot(L.ox[node] - x, L.oy[node] - y) <= L.own[node] + slack && L.r[node] * cam.k > 8) { let best = Infinity; for (const c of children(G, node)) if (G.kind[c] === KIND.FILE && this.shown(c)) { const d = Math.max(Math.abs(L.x[c] - x), Math.abs(L.y[c] - y)) - L.r[c]; if (d < Math.min(best, slack)) { best = d; next = c; } } if (next >= 0 && L.r[next] * cam.k > 1.1) return next; }
        next = -1; for (const c of children(G, node)) if (G.kind[c] === KIND.FOLDER && Math.hypot(L.x[c] - x, L.y[c] - y) <= L.r[c]) { next = c; break; }
        if (next < 0) break; node = next;
      }
      if (node !== R.root) { while (L.r[node] * cam.k < 6 && G.parent[node] >= 0) node = G.parent[node]; return node; }
      // On the island's circle but in the water beside it: count it only near land.
      for (let i = R.root; i < R.file0; i++) if (Math.hypot(L.ox[i] - x, L.oy[i] - y) <= L.own[i] + 8 + slack * 2) return R.root;
    }
    return -1;
  }

  /** Small overview for the locator window. */
  overview(c, w, h) {
    const x = c.getContext('2d'), d = this.dpr, { G, L, paper: P } = this; c.width = w * d; c.height = h * d; x.setTransform(d, 0, 0, d, 0, 0); x.fillStyle = P.water; x.fillRect(0, 0, w, h); if (!G) return null;
    const [a, b, e, f] = L.bounds, k = Math.min((w - 8) / (e - a), (h - 8) / (f - b)), ox = w / 2 - (a + e) / 2 * k, oy = h / 2 - (b + f) / 2 * k;
    for (const [g, col] of [[1, P.coast], [0, P.land]]) { x.fillStyle = col; x.beginPath(); for (const R of G.repos) { if (this.off.has(R.root)) continue; const q = Math.max(1, L.r[R.root] * k * 0.94) + g; x.moveTo(L.x[R.root] * k + ox + q, L.y[R.root] * k + oy); x.arc(L.x[R.root] * k + ox, L.y[R.root] * k + oy, q, 0, TAU); } x.fill(); }
    return { k, ox, oy };
  }
}

export function shade(hex, f) { const n = parseInt(hex.slice(1), 16), t = f < 0 ? 0 : 255, p = Math.abs(f); return '#' + [16, 8, 0].map(s => { const v = n >> s & 255; return Math.round(v + (t - v) * p).toString(16).padStart(2, '0'); }).join(''); }
export function focusOf(G, nodes, links, extra = {}) { const set = new Set(nodes); for (const l of links) { set.add(G.src[l]); set.add(G.dst[l]); } return { nodes: set, links, ...extra }; }
export { outLinks, inLinks, pathOf };
