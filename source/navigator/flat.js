/**
 * The same map drawn flat, for browsers without WebGL 2. It cannot tilt, but it has the same roads, paper, names and route.
 * It reads the same tiles, and has the few calls of MapLibre that main.js makes, so main.js does not need to know which one it has.
 */
import { DAY, KINDS, LAND, NIGHT, ORDER, PRINTS, WIDE, ZOOMS, pictures } from './style.js';

/* ---------- reading a tile ---------- */
/** A vector tile is a protocol buffer: layers of features, each with a shape and a list of facts. Returns { layer: [{ facts, type, lines }] }, in units of 512 to a side. */
export function readTile(buffer) {
  const b = new Uint8Array(buffer), view = new DataView(b.buffer, b.byteOffset, b.byteLength), text = new TextDecoder(), out = {}; let at = 0;
  const num = () => { let v = 0, m = 1, c; do { c = b[at++]; v += (c & 127) * m; m *= 128; } while (c > 127); return v; }, zig = v => v % 2 ? -(v + 1) / 2 : v / 2;
  const each = (end, use) => { while (at < end) { const t = num(), w = t & 7; if (w === 2) { const stop = num() + at; use(t >> 3, stop); at = stop; } else if (w === 0) use(t >> 3, num()); else if (w === 5) { at += 4; use(t >> 3, view.getFloat32(at - 4, true)); } else if (w === 1) { at += 8; use(t >> 3, view.getFloat64(at - 8, true)); } else throw new Error('not a tile'); } };
  const list = end => { const l = []; while (at < end) l.push(num()); return l; };
  const lines = (cmd, k) => { const all = []; let x = 0, y = 0, now = null; for (let i = 0; i < cmd.length;) { const c = cmd[i] & 7, n = cmd[i++] >> 3; if (c === 7) { now?.push(now[0]); continue; } for (let j = 0; j < n; j++) { x += zig(cmd[i++]); y += zig(cmd[i++]); if (c === 1) all.push(now = []); now.push([x * k, y * k]); } } return all; };
  each(b.length, (field, end) => {
    if (field !== 3) return; let name = '', extent = 4096; const keys = [], values = [], found = [];
    each(end, (f, v) => {
      if (f === 1) name = text.decode(b.subarray(at, v)); else if (f === 3) keys.push(text.decode(b.subarray(at, v))); else if (f === 5) extent = v;
      else if (f === 4) each(v, (t, x) => values.push(t === 1 ? text.decode(b.subarray(at, x)) : t === 6 ? zig(x) : t === 7 ? !!x : x));
      else if (f === 2) { const g = { tags: [], type: 0, cmd: [] }; each(v, (t, x) => { if (t === 2) g.tags = list(x); else if (t === 3) g.type = x; else if (t === 4) g.cmd = list(x); }); found.push(g); }
    });
    out[name] = found.map(g => { const facts = {}; for (let i = 0; i < g.tags.length; i += 2) facts[keys[g.tags[i]]] = values[g.tags[i + 1]]; return { facts, type: g.type, lines: lines(g.cmd, 512 / extent) }; });
  });
  return out;
}

const byKind = groups => { const m = new Map(); for (const [k, all] of Object.entries(groups)) for (const x of all) m.set(x, k); return m; }, LAND_OF = byKind(LAND), ROAD_OF = byKind(KINDS);
const RAILS = new Set(['rail', 'light_rail', 'narrow_gauge', 'monorail']), PATHS = new Set(['footway', 'path', 'cycleway', 'steps', 'pedestrian']), SIGNS = { fuel: 'sign-fuel', hospital: 'sign-hospital', parking: 'sign-parking', charging_station: 'sign-charge' };
/** Which places are named, from which zoom to which, and in what size there. */
const PLACES = { city: [3.5, 14, 12, 26], state_capital: [3.5, 14, 12, 26], capital: [3.5, 14, 12, 26], town: [7.5, 15, 12, 20], village: [10.5, 16, 12, 18], hamlet: [10.5, 16, 12, 18], suburb: [12.5, 16, 12, 17], quarter: [12.5, 16, 12, 17], neighbourhood: [12.5, 16, 12, 17] };
/** A tile, ready to be drawn: one shape for everything that is drawn the same way, and a list of names. */
export function sorted(layers) {
  const shapes = {}, names = [], put = (id, f) => { const p = shapes[id] ||= new Path2D(); for (const l of f.lines) l.forEach(([x, y], i) => i ? p.lineTo(x, y) : p.moveTo(x, y)); }, all = name => layers[name] || [], inside = p => p && p[0] >= 0 && p[1] >= 0 && p[0] < 512 && p[1] < 512;
  for (const f of all('land')) { const k = LAND_OF.get(f.facts.kind); if (k) put(k, f); }
  for (const f of all('ocean')) put('water', f); for (const f of all('water_polygons')) if (f.facts.kind !== 'glacier') put('water', f); for (const f of all('buildings')) put('building', f); for (const f of all('street_polygons')) put('square', f);
  for (const f of all('water_lines')) if (!f.facts.tunnel) put(/^(river|canal)$/.test(f.facts.kind) ? 'river' : 'stream', f); for (const f of all('boundaries')) if (f.facts.admin_level <= 4 && !f.facts.maritime) put('border', f);
  for (const f of all('streets')) { const { kind: k, tunnel, bridge, link, service } = f.facts, r = ROAD_OF.get(k); if (RAILS.has(k)) { if (!tunnel) put('rail', f); } else if (PATHS.has(k)) put('path', f); else if (r) put(`${tunnel ? 'under' : bridge ? 'over' : 'road'} ${r}${link ? ' link' : ''}${/^(parking_aisle|driveway)$/.test(service) ? ' small' : ''}`, f); }
  for (const f of all('place_labels')) { const p = f.lines[0]?.[0], z = PLACES[f.facts.kind]; if (z && inside(p)) names.push({ what: 'town', text: f.facts.name, p, z, rank: 1e9 + (f.facts.population || 0) + (4 - Object.keys(PLACES).indexOf(f.facts.kind)) * 1e7 }); }
  for (const f of all('street_labels')) { const r = ROAD_OF.get(f.facts.kind); if (!r) continue; const line = f.lines.reduce((a, b) => b.length > a.length ? b : a, []), n = ORDER.indexOf(r); if (f.facts.ref && n < 4) names.push({ what: 'number', text: f.facts.ref, line, green: n < 2, rank: 5e8 - n }); if (f.facts.name) names.push({ what: 'street', text: f.facts.name, line, rank: 100 - n }); }
  for (const f of all('water_polygons_labels')) { const p = f.lines[0]?.[0]; if (inside(p) && f.facts.name) names.push({ what: 'water', text: f.facts.name, p, z: [13, 24, 15, 15], rank: 50 }); } for (const f of all('water_lines_labels')) if (f.facts.name) names.push({ what: 'river', text: f.facts.name, line: f.lines[0], rank: 200 });
  for (const f of all('pois')) { const s = SIGNS[f.facts.amenity], p = f.lines[0]?.[0]; if (s && inside(p)) names.push({ what: 'sign', image: s, p, rank: 40 }); }
  for (const f of all('boundary_labels')) { const p = f.lines[0]?.[0], n = f.facts.admin_level; if (inside(p) && (n === 2 || n === 4)) names.push({ what: n === 2 ? 'town' : 'water', text: f.facts.name_en || f.facts.name, p, z: n === 2 ? [0, 6, 11, 19] : [4, 7, 13, 14], rank: 2e9 - n }); }
  return { shapes, names: names.filter(n => n.image || n.text) };
}

/* ---------- drawing ---------- */
export const world = ([x, y]) => { const s = Math.sin(Math.max(-85, Math.min(85, y)) * Math.PI / 180); return [x / 360 + .5, .5 - Math.log((1 + s) / (1 - s)) / 4 / Math.PI]; };
export const place = ([x, y]) => ({ lng: (x - .5) * 360, lat: Math.atan(Math.sinh((.5 - y) * 2 * Math.PI)) * 180 / Math.PI, toArray() { return [this.lng, this.lat]; } });
/** Where a point of the world is on the glass, and the other way round. A view is { w, h, c: the middle, z: zoom, b: bearing, pad }. */
const middle = v => [(v.w + v.pad.left - v.pad.right) / 2, (v.h + v.pad.top - v.pad.bottom) / 2], turned = v => { const b = v.b * Math.PI / 180; return [Math.cos(b), Math.sin(b), 512 * 2 ** v.z]; };
export const onGlass = (v, [x, y]) => { const [c, s, k] = turned(v), [mx, my] = middle(v), dx = (x - v.c[0]) * k, dy = (y - v.c[1]) * k; return [mx + dx * c + dy * s, my - dx * s + dy * c]; };
export const offGlass = (v, [x, y]) => { const [c, s, k] = turned(v), [mx, my] = middle(v), dx = (x - mx) / k, dy = (y - my) / k; return [v.c[0] + dx * c - dy * s, v.c[1] + dx * s + dy * c]; };
/** Which tiles the view needs. */
export function needed(v) {
  const z = Math.max(0, Math.min(14, Math.floor(v.z))), n = 2 ** z, at = [[0, 0], [v.w, 0], [0, v.h], [v.w, v.h]].map(p => offGlass(v, p)), of = (i, f) => Math.floor(f(...at.map(p => p[i])) * n), list = [];
  for (let y = Math.max(0, of(1, Math.min)); y <= Math.min(n - 1, of(1, Math.max)); y++) for (let x = of(0, Math.min); x <= of(0, Math.max); x++) list.push([z, x, y]); return list;
}
const between = (z, zs, vs, base) => { if (z <= zs[0]) return vs[0]; for (let i = 1; i < zs.length; i++) if (z < zs[i]) { const d = zs[i] - zs[i - 1], t = base === 1 ? (z - zs[i - 1]) / d : (base ** (z - zs[i - 1]) - 1) / (base ** d - 1); return vs[i - 1] + (vs[i] - vs[i - 1]) * t; } return vs[vs.length - 1]; };
const EDGE = [.6, 1.2, 1.9, 3, 5], canvases = new Map();
/** A picture as something a canvas can draw. */
function picture(night, id) { const key = id + night; if (!canvases.has(key)) { const [img, more] = pictures(night)[id], c = document.createElement('canvas'); c.width = img.width; c.height = img.height; c.getContext('2d').putImageData(img, 0, 0); canvases.set(key, { c, k: more.pixelRatio }); } return canvases.get(key); }

/** The route in two: what is behind the car, and what is still ahead. They meet right where the car is. */
export function parted({ line, far, behind }) {
  if (!(behind > 0)) return [[], line]; const n = Math.max(1, far.findIndex(f => f >= behind)), [a, b] = [line[n - 1], line[n]], t = Math.min(1, (behind - far[n - 1]) / (far[n] - far[n - 1] || 1)), here = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; return [[...line.slice(0, n), here], [here, ...line.slice(n)]];
}
/** Draws everything. `tiles` is a list of { z, x, y, ready }, `trip` holds the line of the route, how much of it is behind, and the circle around a rough position. */
export function paint(x, v, dpr, tiles, trip, night) {
  const c = night ? NIGHT : DAY, [cos, sin, S] = turned(v), [mx, my] = middle(v), flat = () => x.setTransform(dpr, 0, 0, dpr, 0, 0), z = v.z;
  const on = (t, dx = 0, dy = 0) => { const k = S / 2 ** t.z / 512, ox = (t.x / 2 ** t.z - v.c[0]) * S, oy = (t.y / 2 ** t.z - v.c[1]) * S; x.setTransform(dpr * k * cos, -dpr * k * sin, dpr * k * sin, dpr * k * cos, dpr * (mx + dx + ox * cos + oy * sin), dpr * (my + dy - ox * sin + oy * cos)); return k; };
  const fill = (id, color, alpha = 1) => { x.fillStyle = color; x.globalAlpha = alpha; for (const t of tiles) if (t.ready.shapes[id]) { on(t); x.fill(t.ready.shapes[id]); } x.globalAlpha = 1; };
  const line = (id, color, wide, dash = [], shift = 0) => { if (!(wide > 0)) return; x.strokeStyle = color; for (const t of tiles) if (t.ready.shapes[id]) { const k = on(t, shift, shift); x.lineWidth = wide / k; x.setLineDash(dash.map(d => d * wide / k)); x.stroke(t.ready.shapes[id]); } x.setLineDash([]); };
  // The paper stays with the world: it slides, turns and grows with the map.
  const paper = id => { const { c: img, k } = picture(night, id), f = 2 ** (z - Math.floor(z)) / k, p = img.width * f, q = img.height * f, ox = -((v.c[0] * S) % p), oy = -((v.c[1] * S) % q), pat = x.createPattern(img, 'repeat'); pat.setTransform(new DOMMatrix([f * cos, -f * sin, f * sin, f * cos, mx + ox * cos + oy * sin, my - ox * sin + oy * cos])); flat(); x.fillStyle = pat; x.fillRect(0, 0, v.w, v.h); };
  const print = (id, image) => { for (const t of tiles) if (t.ready.shapes[id]) { x.save(); on(t); x.beginPath(); x.rect(0, 0, 512, 512); x.clip(); x.clip(t.ready.shapes[id]); paper(image); x.restore(); } };
  const roads = (level, edge) => { for (const o of [...ORDER].reverse()) for (const link of [' link', '']) for (const small of ['', ' small']) { if (small && z < 16) continue; const w = between(z, ZOOMS, WIDE[o], 1.55) * (link ? .68 : 1); if (w > .2) line(`${level} ${o}${link}${small}`, c.roads[o][edge ? 1 : 0], edge ? w + between(z, ZOOMS, EDGE, 1.55) : w, [], edge ? 0 : .65); } };
  flat(); x.lineCap = x.lineJoin = 'round'; x.fillStyle = c.land; x.fillRect(0, 0, v.w, v.h);
  for (const k of Object.keys(LAND)) fill(k, c[k]); if (z >= 11) for (const [k, image] of Object.entries(PRINTS)) print(k, image);
  fill('water', c.water); if (z >= 8) print('water', 'old-water'); line('stream', c.water, between(z, [12, 18], [.4, 4], 1.5)); line('river', c.water, between(z, [6, 12, 18], [.6, 2.4, 16], 1.5));
  if (z > 14.6) { const a = Math.min(1, (z - 14.6) / .8); fill('building', c.building, a); x.globalAlpha = a; line('building', c.wall, 1); x.globalAlpha = 1; if (z >= 15.4) print('building', 'old-hatch'); } if (z >= 14) fill('square', c.roads.service[0]);
  x.lineCap = 'butt'; if (z >= 15.5) line('path', c.path, 1.2, [3, 2]); x.lineCap = 'round'; x.globalAlpha = .5; roads('under', true); roads('under'); x.globalAlpha = 1; roads('road', true); roads('road');
  x.lineCap = 'butt'; if (z >= 9) line('rail', c.rail, between(z, [9, 14, 18], [.6, 1.4, 4], 1)); if (z >= 13) line('rail', c.land, between(z, [13, 18], [.5, 2.4], 1), [4, 4]); x.lineCap = 'round'; roads('over', true); roads('over'); x.lineCap = 'butt'; line('border', c.border, 1.4, [5, 2]); x.lineCap = 'round';
  paper('old-folds'); if (trip.rough.length) { flat(); x.beginPath(); for (const p of trip.rough) x.lineTo(...onGlass(v, p)); x.fillStyle = x.strokeStyle = c.ahead; x.globalAlpha = .13; x.fill(); x.globalAlpha = .55; x.lineWidth = 1.5; x.stroke(); x.globalAlpha = 1; }
  if (trip.line.length > 1) {
    flat(); const [was, next] = parted(trip), draw = line => { x.beginPath(); for (const p of line) x.lineTo(...onGlass(v, p)); x.stroke(); };
    x.strokeStyle = c.edge; x.lineWidth = between(z, [5, 12, 16, 19], [5, 9, 17, 40], 1.5); draw(trip.line); x.lineWidth = between(z, [5, 12, 16, 19], [3, 6, 12, 32], 1.5); x.strokeStyle = c.ahead; draw(next); if (was.length) { x.strokeStyle = c.behind; x.lineCap = 'butt'; draw(was); x.lineCap = 'round'; }
  }
  paper('old-grain'); flat(); letters(x, v, tiles, c, night);
}
/** Names and numbers, the important ones first, and none on top of another. */
function letters(x, v, tiles, c, night) {
  const z = v.z, taken = [], used = [], free = (px, py, w, h) => { if (px + w / 2 < 0 || px - w / 2 > v.w || py + h / 2 < 0 || py - h / 2 > v.h || taken.some(([a, b, q, r]) => Math.abs(a - px) < (q + w) / 2 && Math.abs(b - py) < (r + h) / 2)) return false; taken.push([px, py, w, h]); return true; };
  const say = (text, px, py, color, halo) => { x.lineWidth = halo * 2; x.strokeStyle = c.halo; x.strokeText(text, px, py); x.fillStyle = color; x.fillText(text, px, py); }, serif = 'Georgia, "Palatino Linotype", "Noto Serif", serif', road = '"Overpass Sign", "Trebuchet MS", Tahoma, Arial, sans-serif';
  const all = tiles.flatMap(t => t.ready.names.map(n => ({ n, at: p => onGlass(v, [(t.x + p[0] / 512) / 2 ** t.z, (t.y + p[1] / 512) / 2 ** t.z]) }))).sort((a, b) => b.n.rank - a.n.rank); x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
  for (const { n, at } of all) {
    if (n.what === 'sign') { if (z < 14.5) continue; const [px, py] = at(n.p), { c: img, k } = picture(night, n.image), s = between(z, [14.5, 18], [.75, 1.15], 1) / k; if (free(px, py, img.width * s + 16, img.height * s + 16)) x.drawImage(img, px - img.width * s / 2, py - img.height * s / 2, img.width * s, img.height * s); continue; }
    if (n.p) {
      const [low, high, a, b] = n.z; if (z < low || z >= high) continue; const [px, py] = at(n.p), size = between(z, [low, high], [a, b], 1), wet = n.what === 'water'; x.font = `${wet ? 'italic' : 'bold'} ${size}px ${serif}`;
      const rows = []; for (const w of n.text.split(' ')) { if (rows.length && (rows[rows.length - 1] + ' ' + w).length <= 14) rows[rows.length - 1] += ' ' + w; else rows.push(w); } const wide = Math.max(...rows.map(r => x.measureText(r).width)); if (free(px, py, wide + 12, rows.length * size * 1.2 + 8)) rows.forEach((r, i) => say(r, px, py + (i - (rows.length - 1) / 2) * size * 1.2, wet ? c.wet : c.town, 2)); continue;
    }
    if (z < (n.what === 'number' ? 7 : n.what === 'river' ? 12 : 11)) continue; const pts = n.line.map(at); let long = 0; const far = pts.map((p, i) => i ? long += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), spot = d => { const i = Math.max(1, far.findIndex(f => f >= d)), t = (d - far[i - 1]) / (far[i] - far[i - 1] || 1), [a, b] = [pts[i - 1], pts[i]]; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
    const number = n.what === 'number', wet = n.what === 'river', size = number ? 12 : wet ? 15 : between(z, [11, 14, 17, 19], [11, 13, 18, 22], 1); x.font = number ? `800 12px ${road}` : wet ? `italic 15px ${serif}` : `600 ${size}px ${road}`; const text = number ? n.text.replace(/;/g, ' ') : n.text, w = x.measureText(text).width;
    if (long < (number ? 30 : w + 8)) continue;
    for (const part of [.5, .25, .75]) {
      const d = long * part; if (!number && (d < w / 2 || d > long - w / 2)) continue; const [px, py] = spot(d); if (px < -50 || py < -50 || px > v.w + 50 || py > v.h + 50 || used.some(u => u[0] === n.what + text && Math.hypot(u[1] - px, u[2] - py) < 340)) continue;
      if (number) { if (!free(px, py, w + 26, 30)) continue; x.fillStyle = n.green ? '#f6eed8' : '#3a2f22'; x.beginPath(); x.roundRect(px - w / 2 - 8, py - 10, w + 16, 20, 4); x.fill(); x.fillStyle = n.green ? '#2c6a45' : '#f8f0d9'; x.beginPath(); x.roundRect(px - w / 2 - 6.5, py - 8.5, w + 13, 17, 3); x.fill(); x.fillStyle = n.green ? '#fbf5e4' : '#241b11'; x.fillText(text, px, py + 1); used.push([n.what + text, px, py]); break; }
      const a = spot(d - w / 2), b = spot(d + w / 2), run = Math.hypot(b[0] - a[0], b[1] - a[1]); if (run < w * .985) continue; let turn = Math.atan2(b[1] - a[1], b[0] - a[0]); if (Math.abs(turn) > Math.PI / 2) turn += Math.PI; const cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2, bw = Math.abs(Math.cos(turn)) * w + size, bh = Math.abs(Math.sin(turn)) * w + size;
      if (!free(cx, cy, bw, bh)) continue; x.save(); x.translate(cx, cy); x.rotate(turn); say(text, 0, 0, wet ? c.wet : c.text, 2); x.restore(); used.push([n.what + text, cx, cy]); break;
    }
  }
}

/* ---------- the map ---------- */
const NONE = { top: 0, bottom: 0, left: 0, right: 0 };
export class Map2 {
  constructor({ container, center, zoom, tiles, minZoom = 1.2, maxZoom = 19.5 }) {
    this.box = document.getElementById(container); this.el = document.createElement('canvas'); this.el.className = 'flat-map'; this.el.tabIndex = 0; this.el.setAttribute('role', 'region'); this.el.setAttribute('aria-label', 'Road map'); this.box.append(this.el); this.x = this.el.getContext('2d'); this.v = { w: 1, h: 1, c: world(center), z: zoom, b: 0, pad: NONE }; this.from = tiles; this.lim = [minZoom, maxZoom]; this.night = false; this.ears = {}; this.marks = new Set(); this.got = new Map(); this.trip = { line: [], far: [], behind: 0, rough: [] };
    this.hands(); new ResizeObserver(() => { this.v.w = this.box.clientWidth; this.v.h = this.box.clientHeight; this.dpr = Math.min(2, devicePixelRatio || 1); this.el.width = this.v.w * this.dpr; this.el.height = this.v.h * this.dpr; this.late = 0; this.draw(); }).observe(this.box); setTimeout(() => this.tell('style.load'));
  }
  on(what, f) { (this.ears[what] ||= []).push(f); return this; } tell(what, e = {}) { for (const f of this.ears[what] || []) f(e); }
  getZoom() { return this.v.z; } getCenter() { return place(this.v.c); } getBearing() { return this.v.b; } unproject(p) { return place(offGlass(this.v, [p.x, p.y])); }
  setPadding(pad) { this.v.pad = pad; this.draw(); } setMissingStyleImageResolver() { } hasImage() { return true; } addImage() { } getLayer() { return true; }
  setStyle(s) { this.night = /night/.test(s.name); this.draw(); }
  /** The route's colours say how much of it is behind (driven in style.js). */
  setPaintProperty(layer, what, value) { this.trip.behind = value[0] === 'step' ? value[3] : 0; this.draw(); }
  getSource(id) { return { setData: d => { const all = (d.geometry?.coordinates || []), at = (id === 'route' ? all : all[0] || []).map(world); if (id === 'me') this.trip.rough = at; else { let sum = 0; const far = at.map((p, i) => i ? sum += Math.hypot(p[0] - at[i - 1][0], p[1] - at[i - 1][1]) : 0); Object.assign(this.trip, { line: at, far: far.map(f => f / (sum || 1)) }); } this.draw(); } }; }
  move(to) { const { v } = this, b = v.b; Object.assign(v, to); v.z = Math.max(this.lim[0], Math.min(this.lim[1], v.z)); v.c = [v.c[0] - Math.floor(v.c[0]), Math.max(0, Math.min(1, v.c[1]))]; if (v.b !== b) this.tell('rotate'); this.draw(); }
  want({ center, zoom, bearing, padding }) { return { ...(center ? { c: world(Array.isArray(center) ? center : [center.lng, center.lat]) } : {}), ...(zoom !== undefined ? { z: zoom } : {}), ...(bearing !== undefined ? { b: bearing } : {}), ...(padding ? { pad: { ...NONE, ...padding } } : {}) }; }
  jumpTo(o) { clearInterval(this.going); this.move(this.want(o)); this.tell('movestart'); }
  easeTo(o) {
    clearInterval(this.going); this.tell('movestart'); const a = { ...this.v }, b = { ...a, ...this.want(o) }, ms = o.duration ?? 500, t0 = performance.now(), turn = ((b.b - a.b) % 360 + 540) % 360 - 180; if (!ms) { this.move(b); this.tell('moveend'); return; }
    this.going = setInterval(() => { const t = Math.min(1, (performance.now() - t0) / ms), k = t * t * (3 - 2 * t), mix = (p, q) => p + (q - p) * k; this.move({ c: [mix(a.c[0], b.c[0]), mix(a.c[1], b.c[1])], z: mix(a.z, b.z), b: a.b + turn * k, pad: Object.fromEntries(Object.keys(NONE).map(s => [s, mix(a.pad[s], b.pad[s])])) }); if (t === 1) { clearInterval(this.going); this.tell('moveend'); } }, 40);
  }
  fitBounds(b, { padding: p, bearing = 0, maxZoom = 20, duration }) { const [a, c] = [world([b.getWest(), b.getNorth()]), world([b.getEast(), b.getSouth()])], zoom = Math.min(maxZoom, Math.log2(Math.min((this.v.w - p.left - p.right) / (c[0] - a[0] || 1e-9), (this.v.h - p.top - p.bottom) / (c[1] - a[1] || 1e-9)) / 512)), S = 512 * 2 ** zoom, mid = place([(a[0] + c[0]) / 2 - (p.left - p.right) / 2 / S, (a[1] + c[1]) / 2 - (p.top - p.bottom) / 2 / S]); this.easeTo({ center: mid, zoom, bearing, padding: NONE, duration }); }
  /** The tiles for this view, and for one that is still on its way the one above it. */
  tiles() {
    const list = [], seen = new Set(), add = (z, x, y) => { const n = 2 ** z, key = `${z}/${((x % n) + n) % n}/${y}`, t = this.got.get(key), id = `${z}/${x}/${y}`; if (t?.ready && !seen.has(id)) { seen.add(id); list.push({ z, x, y, ready: t.ready }); } return t?.ready; };
    for (const [z, x, y] of needed(this.v)) { const n = 2 ** z; this.fetch(`${z}/${((x % n) + n) % n}/${y}`); if (!add(z, x, y)) for (let u = 1; u <= Math.min(4, z); u++) if (add(z - u, x >> u, y >> u)) break; } return list.sort((a, b) => a.z - b.z);
  }
  async fetch(key) {
    const was = this.got.get(key); if (was && (was.ready || was.busy || Date.now() - was.at < 15000)) { this.got.delete(key); this.got.set(key, was); return; } const t = { busy: true, at: Date.now() }; this.got.set(key, t); for (const [k, o] of this.got) { if (this.got.size <= 90) break; if (!o.busy) this.got.delete(k); }
    try { const r = await fetch(`${this.from}/tiles/osm/${key}`, { credentials: 'omit' }); if (!r.ok) throw new Error('tile ' + r.status); t.ready = r.status === 204 ? { shapes: {}, names: [] } : sorted(readTile(await r.arrayBuffer())); this.draw(); } catch (e) { this.tell('error', { error: { message: 'tile: ' + e.message } }); } t.busy = false;
  }
  /** At most about 25 pictures a second: this is for browsers that have to draw every one of them themselves. */
  draw() { for (const m of this.marks) m.lay(); if (this.due) return; this.due = true; setTimeout(() => requestAnimationFrame(() => { this.due = false; this.late = performance.now(); if (this.v.w > 1) paint(this.x, this.v, this.dpr, this.tiles(), this.trip, this.night); }), Math.max(0, 40 - (performance.now() - (this.late || 0)))); }
  /** Dragging, pinching, the wheel, the arrow keys, and pressing and holding. */
  hands() {
    const { el } = this, down = new Map(), at = e => { const r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }, about = (p, by) => { const w = offGlass(this.v, [p.x, p.y]); this.move({ z: this.v.z + by }); const n = offGlass(this.v, [p.x, p.y]); this.move({ c: [this.v.c[0] + w[0] - n[0], this.v.c[1] + w[1] - n[1]] }); }; let moved = false;
    el.onpointerdown = e => { el.setPointerCapture(e.pointerId); down.set(e.pointerId, at(e)); moved = false; clearInterval(this.going); this.tell(e.pointerType === 'mouse' ? 'mousedown' : 'touchstart', { point: at(e), points: [...down.values()], originalEvent: e }); };
    el.onpointermove = e => {
      const was = down.get(e.pointerId); if (!was) return; const now = at(e); if (!moved && Math.hypot(now.x - was.x, now.y - was.y) < 4) return; if (!moved) { moved = true; this.tell('dragstart', { originalEvent: e }); this.tell('movestart'); this.tell('touchmove'); }
      if (down.size === 1) { const a = offGlass(this.v, [was.x, was.y]), b = offGlass(this.v, [now.x, now.y]); this.move({ c: [this.v.c[0] + a[0] - b[0], this.v.c[1] + a[1] - b[1]] }); } else { const other = [...down].find(([id]) => id !== e.pointerId)[1], d = p => Math.hypot(p.x - other.x, p.y - other.y) || 1; about({ x: (now.x + other.x) / 2, y: (now.y + other.y) / 2 }, Math.log2(d(now) / d(was))); } down.set(e.pointerId, now);
    };
    el.onpointerup = el.onpointercancel = e => { if (!down.delete(e.pointerId)) return; if (!down.size) { this.tell('touchend'); if (moved) this.tell('moveend'); } };
    el.onwheel = e => { e.preventDefault(); this.tell('wheel', { originalEvent: e }); about(at(e), Math.max(-.6, Math.min(.6, -e.deltaY * (e.deltaMode ? .05 : .003)))); clearTimeout(this.rest); this.rest = setTimeout(() => this.tell('moveend'), 200); };
    el.oncontextmenu = e => { e.preventDefault(); this.tell('contextmenu', { point: at(e) }); }; el.ondblclick = e => about(at(e), 1);
    el.onkeydown = e => { const by = { ArrowLeft: [-100, 0], ArrowRight: [100, 0], ArrowUp: [0, -100], ArrowDown: [0, 100] }[e.key], near = { '+': 1, '=': 1, '-': -1 }[e.key]; if (e.ctrlKey || e.metaKey || e.altKey || !(by || near)) return; e.preventDefault(); this.tell('dragstart', { originalEvent: e }); if (by) { const [x, y] = middle(this.v), c = place(offGlass(this.v, [x + by[0], y + by[1]])); this.easeTo({ center: c, duration: 200 }); } else this.easeTo({ zoom: this.v.z + near, duration: 260 }); };
  }
}
/** Something that stands on the map: a pin, or the car. */
export class Mark {
  constructor({ element, anchor = 'center', offset = [0, 0] }) { this.el = element; this.low = anchor === 'bottom'; this.by = offset; this.turn = null; element.classList.add('flat-mark'); }
  setLngLat(p) { this.p = world(p); this.lay(); return this; } setRotation(d) { this.turn = d; this.lay(); return this; } addTo(map) { this.map = map; map.marks.add(this); map.box.append(this.el); this.lay(); return this; } remove() { this.map?.marks.delete(this); this.el.remove(); return this; }
  lay() { if (!this.map) return; const [x, y] = onGlass(this.map.v, this.p); this.el.style.transform = `translate(${(x + this.by[0]).toFixed(1)}px, ${(y + this.by[1]).toFixed(1)}px) translate(-50%, ${this.low ? '-100%' : '-50%'})${this.turn === null ? '' : ` rotate(${(this.turn - this.map.v.b).toFixed(1)}deg)`}`; }
}
