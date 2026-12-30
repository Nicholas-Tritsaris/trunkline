import * as maplibre from "./maplibre/maplibre-gl.mjs";
const $dom = (() => {
const VERSION = typeof "Version 1.0 beta, build 79404" === 'undefined' ? '' : "Version 1.0 beta, build 79404";
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'dbl') e.dbl = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'class') e.className = v; else if (k === 'style') e.setAttribute('style', v);
    else if (k in e && typeof v !== 'string' && k !== 'list') e[k] = v; else e.setAttribute(k, v === true ? '' : v);
  }
  add(e, kids); return e;
}
function add(e, kids) { for (const k of kids.flat(Infinity)) if (k !== null && k !== undefined && k !== false) e.append(k.nodeType ? k : document.createTextNode(String(k))); return e; }
const fill = (e, ...kids) => { e.replaceChildren(); return add(e, kids); };
const $ = id => document.getElementById(id);
const silk = (name, alt = '') => h('img', { class: 'silk', src: `img/silk/${name}.png`, width: '16', height: '16', alt });
const tool = (name, size = 32) => h('img', { src: `img/tool/${name}.svg`, width: String(size), height: String(size), alt: '' });
const n = v => Number(v || 0).toLocaleString('en-AU');
const plural = (c, one, many = one + 's') => `${n(c)} ${c === 1 ? one : many}`;
function bytes(b) { if (b < 1024) return `${n(b)} bytes`; const u = ['KB', 'MB', 'GB', 'TB']; let i = -1; do { b /= 1024; i++; } while (b >= 1024 && i < 3); return `${b < 10 ? b.toFixed(1) : Math.round(b)} ${u[i]}`; }
function day(iso) { const d = new Date(iso); return iso && !Number.isNaN(+d) ? d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }) : ''; }
const clock = (d = new Date()) => d.toLocaleTimeString('en-GB');
function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
function store(key, value) { try { if (value === undefined) { const v = localStorage.getItem('trunkline.' + key); return v === null ? undefined : JSON.parse(v); } localStorage.setItem('trunkline.' + key, JSON.stringify(value)); } catch { } return undefined; }
class VList {
  constructor({ row, height = 18, label, onKey, role = 'listbox' }) {
    this.row = row; this.rh = height; this.items = []; this.sel = -1; this.pad = h('div', { class: 'vl-pad' });
    this.el = h('div', { class: 'vlist', tabindex: '0', role, 'aria-label': label, onscroll: () => this.paint(), onkeydown: e => this.key(e) }, this.pad); this.onKey = onKey;
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => this.paint()).observe(this.el);
    let was = -1, at = 0; this.el.addEventListener('click', e => {
      const r = e.target.closest('.vl-row'); if (!r || !r.dbl || e.target.closest('input, button, .twist')) { was = -1; return; }
      const i = Math.round(parseFloat(r.style.top) / this.rh), now = performance.now(); if (i === was && now - at < 400) { was = -1; setTimeout(r.dbl); } else { was = i; at = now; }
    }, true);
  }
  set(items, sel = -1) { this.items = items; this.sel = sel; this.pad.style.height = items.length * this.rh + 'px'; this.paint(true); }
  paint() {
    const top = this.el.scrollTop, vh = this.el.clientHeight || 400, a = Math.max(0, Math.floor(top / this.rh) - 4), b = Math.min(this.items.length, Math.ceil((top + vh) / this.rh) + 4), rows = [];
    for (let i = a; i < b; i++) { const r = this.row(this.items[i], i, i === this.sel); r.style.top = i * this.rh + 'px'; r.classList.add('vl-row'); if (i & 1) r.classList.add('odd'); if (i === this.sel) { r.classList.add('sel'); r.setAttribute('aria-selected', 'true'); } rows.push(r); }
    this.pad.replaceChildren(...rows);
  }
  reveal(i) { const y = i * this.rh, vh = this.el.clientHeight || 400; if (y < this.el.scrollTop) this.el.scrollTop = Math.max(0, y - this.rh * 2); else if (y + this.rh > this.el.scrollTop + vh) this.el.scrollTop = y - vh + this.rh * 3; }
  key(e) {
    const step = { ArrowDown: 1, ArrowUp: -1, PageDown: 12, PageUp: -12 }[e.key]; if (this.onKey?.(e, this.sel) === true) { e.preventDefault(); return; }
    if (!step || !this.items.length) return; e.preventDefault(); const i = Math.max(0, Math.min(this.items.length - 1, (this.sel < 0 ? (step > 0 ? -1 : 0) : this.sel) + step)); this.sel = i; this.reveal(i); this.paint(); this.onKey?.({ key: 'Move' }, i);
  }
}
return { VERSION, h, add, fill, $, silk, tool, n, plural, bytes, day, clock, debounce, store, VList };
})();
const $route = (() => {
const RAD = Math.PI / 180, EARTH = 6371008.8;
function apart([x1, y1], [x2, y2]) {
  const a = Math.sin((y2 - y1) * RAD / 2) ** 2 + Math.cos(y1 * RAD) * Math.cos(y2 * RAD) * Math.sin((x2 - x1) * RAD / 2) ** 2;
  return 2 * EARTH * Math.asin(Math.min(1, Math.sqrt(a)));
}
function towards([x1, y1], [x2, y2]) {
  const d = (x2 - x1) * RAD, y = Math.sin(d) * Math.cos(y2 * RAD), x = Math.cos(y1 * RAD) * Math.sin(y2 * RAD) - Math.sin(y1 * RAD) * Math.cos(y2 * RAD) * Math.cos(d);
  return (Math.atan2(y, x) / RAD + 360) % 360;
}
const turnBetween = (from, to) => ((to - from) % 360 + 540) % 360 - 180;
const isQuiet = (type, side) => type === 'depart' || (/^(new name|continue|notification)$/.test(type) && (!side || side === 'straight'));
const LEFT = 'AG AI AU BB BD BM BN BS BT BW CC CK CX CY DM FJ FK GB GD GG GY HK ID IE IM IN JE JM JP KE KI KN KY LC LK LS MO MS MT MU MV MW MY MZ NA NF NP NR NU NZ PG PK PN SB SC SG SH SR SZ TC TH TK TL TO TT TV TZ UG VC VG VI WS ZA ZM ZW'.split(' ');
const LEFT_ZONES = /^(Australia|Europe\/(London|Dublin|Malta|Guernsey|Jersey|Isle_of_Man)|Asia\/(Tokyo|Kolkata|Calcutta|Singapore|Bangkok|Jakarta|Hong_Kong|Macau|Kuala_Lumpur|Brunei|Colombo|Karachi|Dhaka|Kathmandu|Katmandu|Nicosia)|Pacific\/(Auckland|Fiji|Port_Moresby)|Africa\/(Johannesburg|Nairobi|Harare|Maputo|Lusaka|Kampala|Dar_es_Salaam|Windhoek|Gaborone|Blantyre)|America\/(Jamaica|Nassau|Barbados|Port_of_Spain)|Indian\/Mauritius)(\/|$)/;
const drivesLeft = (country, zone) => (country ? LEFT.includes(country.toUpperCase()) : LEFT_ZONES.test(zone || ''));
function clockwise(s) {
  if (!/^(roundabout|rotary)$/.test(s.maneuver.type)) return null; const c = s.geometry.coordinates; let sum = 0;
  for (let i = 2; i < c.length; i++) sum += turnBetween(towards(c[i - 2], c[i - 1]), towards(c[i - 1], c[i])); return Math.abs(sum) < 25 ? null : sum > 0;
}
function makeRoute(answer, left = false) {
  const line = [], at = [], steps = [];
  for (const leg of answer.legs) for (const s of leg.steps) {
    const m = s.maneuver;
    for (const p of s.geometry.coordinates) {
      const last = line[line.length - 1]; if (last && last[0] === p[0] && last[1] === p[1]) continue;
      at.push(last ? at[at.length - 1] + apart(last, p) : 0); line.push(p);
    }
    const before = steps[steps.length - 1];
    if (/^exit (roundabout|rotary)$/.test(m.type) && before && /^(roundabout|rotary)$/.test(before.type)) {
      before.length += s.distance; before.time += s.duration; before.name = s.name || before.name; before.ref = s.ref || before.ref; before.to = s.destinations || before.to; before.after = m.bearing_after;
      continue;
    }
    steps.push({
      type: m.type, side: m.modifier || '', exit: m.exit || 0, place: m.location, before: m.bearing_before, after: m.bearing_after,
      name: s.name || '', ref: s.ref || '', to: s.destinations || '', exits: s.exits || '', left: clockwise(s) ?? (left || s.driving_side === 'left'), length: s.distance, time: s.duration,
      lanes: s.intersections?.[0]?.lanes || [], quiet: isQuiet(m.type, m.modifier),
    });
  }
  let from = 0; const end = at[at.length - 1] || 0;
  steps.forEach((s, i) => { if (i === steps.length - 1) { s.start = end; return; } let best = Infinity; for (let j = from; j < line.length; j++) { const d = apart(line[j], s.place); if (d < best) { best = d; from = j; } if (best < 1 && d > best) break; } s.start = at[from]; });
  return { line, at, steps, length: end, time: answer.duration };
}
function pointAt(route, along) {
  const { line, at } = route; let a = 0, b = at.length - 1; if (b < 1) return { p: line[0], way: 0 };
  while (b - a > 1) { const m = (a + b) >> 1; if (at[m] <= along) a = m; else b = m; }
  const t = Math.max(0, Math.min(1, (along - at[a]) / (at[b] - at[a] || 1))), [x1, y1] = line[a], [x2, y2] = line[b];
  return { p: [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t], way: towards(line[a], line[b]) };
}
function onRoute(route, p, near = null) {
  const { line, at } = route, k = Math.cos(p[1] * RAD), look = (a, b) => {
    let best = { off: Infinity, along: 0 };
    for (let i = a; i < b; i++) {
      const ax = (line[i][0] - p[0]) * k, ay = line[i][1] - p[1], bx = (line[i + 1][0] - p[0]) * k, by = line[i + 1][1] - p[1], dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1))), off = Math.hypot(ax + dx * t, ay + dy * t) * RAD * EARTH;
      if (off < best.off) best = { off, along: at[i] + (at[i + 1] - at[i]) * t };
    }
    return best;
  };
  if (near !== null) {
    let a = 0, b = at.length - 1; while (a < b && at[a + 1] < near - 60) a++; let c = a; while (c < b && at[c] < near + 600) c++;
    const here = look(a, c); if (here.off < 40) return here;
  }
  return look(0, line.length - 1);
}
function ahead(route, along) {
  const { steps } = route; let now = 0; while (now < steps.length - 1 && steps[now + 1].start <= along + 1) now++;
  let i = now + 1; while (i < steps.length - 1 && steps[i].quiet) i++; i = Math.min(i, steps.length - 1);
  let j = i + 1; while (j < steps.length - 1 && steps[j].quiet) j++;
  const s = steps[now], end = steps[now + 1]?.start ?? route.length, part = end > s.start ? Math.max(0, Math.min(1, (end - along) / (end - s.start))) : 0;
  return { now, next: i, step: steps[i], away: Math.max(0, steps[i].start - along), then: steps[j] || null, thenAway: steps[j] ? steps[j].start - steps[i].start : 0, left: Math.max(0, route.length - along), time: s.time * part + steps.slice(now + 1).reduce((t, x) => t + x.time, 0) };
}
const NTH = ['', '1st', '2nd', '3rd'], WINDS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const nth = n => NTH[n] || `${n}th`;
const number = s => s.ref.split(/\s*;\s*/)[0].trim();
const road = s => s.name || number(s);
const goesTo = s => s.to.replace(/^[^:]*:\s*/, '').split(/\s*[,;]\s*/).filter(Boolean).slice(0, 2).join(', ');
const hand = side => /left/.test(side) ? 'left' : /right/.test(side) ? 'right' : '';
const TURN = { left: 'Turn left', right: 'Turn right', 'slight left': 'Bear left', 'slight right': 'Bear right', 'sharp left': 'Turn sharp left', 'sharp right': 'Turn sharp right', uturn: 'Make a U-turn', straight: 'Go straight on' };
function words(s) {
  const r = road(s), to = goesTo(s), onto = r ? ` onto ${r}` : to ? ` towards ${to}` : '', aim = to ? ` towards ${to}` : onto, h = hand(s.side), turn = TURN[s.side] || 'Go on';
  switch (s.type) {
    case 'depart': return `Head ${WINDS[Math.round(s.after / 45) % 8]}${r ? ` on ${r}` : ''}`;
    case 'arrive': return h ? `Arrive. Your destination is on the ${h}` : 'Arrive at your destination';
    case 'merge': return `Merge${h ? ' ' + h : ''}${onto}`;
    case 'on ramp': return `Take the ramp${h ? ` on the ${h}` : ''}${aim}`;
    case 'off ramp': return `Take ${s.exits ? `exit ${s.exits.split(';')[0]}` : 'the exit'}${h ? ` on the ${h}` : ''}${aim}`;
    case 'fork': return `Keep ${h || 'straight on'}${aim}`;
    case 'end of road': return `At the end of the road, ${turn[0].toLowerCase()}${turn.slice(1)}${onto}`;
    case 'roundabout': case 'rotary': case 'exit roundabout': case 'exit rotary': return `At the roundabout, ${s.exit ? `take the ${nth(s.exit)} exit` : 'leave'}${onto}`;
    case 'roundabout turn': return `At the roundabout, ${turn[0].toLowerCase()}${turn.slice(1)}${onto}`;
    case 'new name': case 'continue': case 'notification': return !s.side || s.side === 'straight' ? `Go on${r ? ` along ${r}` : ''}` : `${turn}${r ? ` to stay on ${r}` : ''}`;
    default: return `${turn}${s.side === 'straight' ? onto.replace(' onto', ' along') : onto}`;
  }
}
function far(m, miles = false) {
  if (miles) { const f = m * 3.28084, mi = m / 1609.344; return mi < .19 ? [String(Math.max(0, Math.round(f / 50) * 50)), 'ft'] : [mi < 10 ? mi.toFixed(1) : String(Math.round(mi)), 'mi']; }
  return m < 995 ? [String(m < 300 ? Math.round(m / 10) * 10 : Math.round(m / 50) * 50), 'm'] : [m < 9950 ? (m / 1000).toFixed(1) : String(Math.round(m / 1000)), 'km'];
}
const LONG = { m: ['metre', 'metres'], km: ['kilometre', 'kilometres'], ft: ['foot', 'feet'], mi: ['mile', 'miles'] };
function farWords(m, miles) { const [n, u] = far(m, miles), v = n.replace(/\.0$/, ''); return `${v} ${LONG[u][v === '1' ? 0 : 1]}`; }
function lasts(seconds) { const m = Math.max(1, Math.round(seconds / 60)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`; }
const usesMiles = language => /-(US|GB|LR|MM)\b/i.test(language || '');
function placeOf({ properties: p, geometry }) {
  const street = [p.housenumber, p.street].filter(Boolean).join(' '), name = p.name || street || p.city || p.county || p.state || p.country || 'Unnamed place';
  const where = [p.name ? street : '', p.district !== p.city ? p.district : '', p.city, p.state, p.country].filter((x, i, all) => x && x !== name && all.indexOf(x) === i);
  return { name, where: where.join(', '), p: geometry.coordinates.slice(0, 2), ...(p.countrycode ? { country: p.countrycode } : {}) };
}
function pointOf(text) {
  const m = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*[,\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(text); if (!m) return null;
  const y = Number(m[1]), x = Number(m[2]); return Math.abs(y) <= 90 && Math.abs(x) <= 180 ? { name: `${y.toFixed(4)}, ${x.toFixed(4)}`, where: 'A point on the map', p: [x, y] } : null;
}
function isNight([x, y], when = new Date()) {
  const d = when / 864e5 - 10957.5, g = (357.529 + .98560028 * d) * RAD, l = (280.459 + .98564736 * d + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * RAD, tilt = 23.439 * RAD;
  const up = Math.asin(Math.sin(tilt) * Math.sin(l)), across = Math.atan2(Math.cos(tilt) * Math.sin(l), Math.cos(l)), hour = ((18.697374558 + 24.06570982441908 * d) * 15 + x) * RAD - across;
  return Math.asin(Math.sin(y * RAD) * Math.sin(up) + Math.cos(y * RAD) * Math.cos(up) * Math.cos(hour)) / RAD < -2;
}
return { apart, towards, turnBetween, drivesLeft, makeRoute, pointAt, onRoute, ahead, nth, number, road, goesTo, words, far, farWords, lasts, usesMiles, placeOf, pointOf, isNight };
})();
const $paper = (() => {
const dice = seed => () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
function blotches(size, cells, roll) {
  const g = Float32Array.from({ length: cells * cells }, () => roll() * 2 - 1), out = new Float32Array(size * size), at = Array.from({ length: size }, (_, i) => { const f = i * cells / size, a = Math.floor(f), t = f - a; return [a, (a + 1) % cells, t * t * (3 - 2 * t)]; });
  for (let y = 0; y < size; y++) { const [a, b, v] = at[y]; for (let x = 0; x < size; x++) { const [c, d, u] = at[x], top = g[a * cells + c] + (g[a * cells + d] - g[a * cells + c]) * u, low = g[b * cells + c] + (g[b * cells + d] - g[b * cells + c]) * u; out[y * size + x] = top + (low - top) * v; } }
  return out;
}
function shaded(size, night, shade) {
  const img = new ImageData(size, size), d = img.data, [dark, light, much] = night ? [[8, 4, 0], [226, 190, 130], .55] : [[92, 56, 14], [255, 249, 228], 1];
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i += 4) { const v = shade(x, y), c = v < 0 ? dark : light; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255 * Math.min(.95, v < 0 ? -v : v * much); }
  return img;
}
function folds(night) {
  const size = 768, half = size / 2, roll = dice(20011), big = blotches(size, 5, roll), mid = blotches(size, 17, roll), fine = blotches(size, 150, roll), TURN = Math.PI / half;
  const crease = v => (v < half / 2 ? v : v < half * 1.5 ? v - half : v - size);
  const slope = Float32Array.from({ length: 400 }, (_, i) => { const a = i / 4; return .15 * Math.exp(-a / 13); }), fold = (d, up) => { const a = Math.abs(d); return (a < 99 ? (d * up < 0 ? 1 : -1) * slope[Math.floor(a * 4)] : 0) + (a < .8 ? -.34 : a < 1.9 ? (night ? .16 : .28) : 0); }, wave = Float32Array.from({ length: size }, (_, i) => Math.cos(i * TURN));
  return shaded(size, night, (x, y) => {
    const i = y * size + x, dx = crease(x + mid[y * size] * .9), dy = crease(y + mid[x] * .9), ux = wave[x] > 0 ? 1 : -1, uy = wave[y] > 0 ? 1 : -1, near = Math.min(Math.abs(dx), Math.abs(dy)), corner = Math.sqrt(dx * dx + dy * dy);
    if (fine[i] * .8 + mid[i] * .5 > .12 + near / 5 || fine[i] + mid[i] * .4 > .1 + corner / 17) return night ? .4 : .66; // worn through to the bare paper, less so at night, where it could pass for a road
    const stain = big[i] * .6 + mid[i] * .4; return wave[x] * .045 + wave[y] * .03 + fold(dx, ux) + fold(dy, uy) * .8 + (stain < -.18 ? (stain + .18) * .3 : stain * .06);
  });
}
function grain(night) {
  const size = 512, roll = dice(77), soft = blotches(size, 128, roll), c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d'), img = shaded(size, night, (a, b) => { const r = roll(), s = soft[b * size + a]; return r > .994 ? -.34 : (r - .5) * .13 + s * .05; });
  x.putImageData(img, 0, 0); x.lineWidth = 1.1;
  for (let i = 0; i < 420; i++) { const a = roll() * size, b = roll() * size, w = roll() * 6.3, l = 7 + roll() * 16, bend = (roll() - .5) * 9; x.strokeStyle = i % 3 ? (night ? 'rgba(226,190,130,.09)' : 'rgba(255,250,232,.34)') : (night ? 'rgba(0,0,0,.25)' : 'rgba(96,62,20,.15)'); wrapped(size, size, a, b, 30, (p, q) => { x.beginPath(); x.moveTo(p, q); x.quadraticCurveTo(p + Math.cos(w) * l / 2 - Math.sin(w) * bend, q + Math.sin(w) * l / 2 + Math.cos(w) * bend, p + Math.cos(w) * l, q + Math.sin(w) * l); x.stroke(); }); }
  return x.getImageData(0, 0, size, size);
}
function wrapped(w, h, x, y, reach, draw) { for (const a of [-w, 0, w]) for (const b of [-h, 0, h]) if (x + a > -reach && x + a < w + reach && y + b > -reach && y + b < h + reach) draw(x + a, y + b); }
function printed(night, make) {
  const ink = (day, dark) => night ? dark : day, line = (x, w, ...to) => { x.lineWidth = w; x.beginPath(); to.forEach(([a, b], i) => i ? x.lineTo(a, b) : x.moveTo(a, b)); x.stroke(); };
  const tree = (x, a, b, r) => { x.fillStyle = ink('rgba(70,92,38,.34)', 'rgba(0,0,0,.34)'); x.beginPath(); x.ellipse(a + r * .55, b + r * .5, r, r * .62, 0, 0, 7); x.fill(); x.fillStyle = ink('#9db071', '#33402a'); x.strokeStyle = ink('rgba(66,88,38,.8)', 'rgba(150,164,110,.42)'); x.lineWidth = .7; x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); x.stroke(); x.beginPath(); x.arc(a, b, r * .55, .3, 2.1); x.stroke(); };
  return {
    'old-folds': [folds(night), { pixelRatio: 1 }], 'old-grain': [grain(night), { pixelRatio: 2 }],
    'old-woods': make(56, 56, x => { for (const [a, b, r] of [[9, 10, 3.6], [30, 6, 2.9], [47, 17, 3.8], [20, 25, 3.1], [38, 33, 3.5], [7, 40, 3.2], [24, 47, 3.8], [50, 48, 2.8]]) wrapped(56, 56, a, b, 9, (p, q) => tree(x, p, q, r)); }),
    'old-grass': make(7, 7, x => { x.fillStyle = ink('rgba(98,120,52,.34)', 'rgba(150,164,100,.13)'); for (const [a, b] of [[1.75, 1.75], [5.25, 5.25]]) { x.beginPath(); x.arc(a, b, .72, 0, 7); x.fill(); } }),
    'old-water': make(44, 14, x => { x.strokeStyle = ink('rgba(48,96,110,.3)', 'rgba(140,186,190,.15)'); x.lineCap = 'round'; x.lineWidth = .8; for (const [a, b] of [[0, 3.5], [22, 10.5]]) for (const s of [-44, 0, 44]) { x.beginPath(); x.moveTo(a + s + 2, b); x.bezierCurveTo(a + s + 9, b - 2.6, a + s + 13, b + 2.6, a + s + 20, b); x.stroke(); } }),
    'old-sand': make(24, 24, x => { const roll = dice(5); x.fillStyle = ink('rgba(140,98,34,.5)', 'rgba(224,190,120,.24)'); for (let i = 0; i < 30; i++) x.fillRect(roll() * 23, roll() * 23, .8, .8); }),
    'old-hatch': make(6, 6, x => { x.strokeStyle = ink('rgba(110,74,32,.36)', 'rgba(206,170,110,.16)'); for (const s of [-6, 0, 6]) line(x, .8, [s - 1, 7], [s + 7, -1]); }),
  };
}
return { printed };
})();
const $style = (() => {
const { printed } = $paper;
const DAY = {
  land: '#ecdfbd', built: '#e3d3ac', works: '#d8cbb0', park: '#ccd09b', forest: '#b7c48b', farm: '#ebe0b2', sand: '#edd596', water: '#a3c4c1', shore: '#56838c', building: '#d2bd92', wall: '#957b50', rail: '#5f564b', path: '#94794c', border: '#8a566a',
  roads: { motorway: ['#d8622c', '#66250d'], trunk: ['#df8638', '#6b3b0f'], primary: ['#eab84a', '#73531a'], secondary: ['#f4dc8b', '#84703c'], tertiary: ['#fbf4de', '#857758'], street: ['#f9f2dd', '#a18f6e'], service: ['#f3e9cd', '#b6a582'] },
  text: '#2a2016', halo: '#f4ebd2', town: '#1d150d', wet: '#24586b', arrow: '#6a5b45', ahead: '#1d56bb', edge: '#0b2763', behind: '#98917d',
};
const NIGHT = {
  land: '#2b2317', built: '#33291b', works: '#352c1f', park: '#2e3220', forest: '#28301c', farm: '#2e2718', sand: '#41371f', water: '#1a2f36', shore: '#3b5f67', building: '#3d3221', wall: '#5a4a31', rail: '#80705a', path: '#5e4f37', border: '#8f6c7b',
  roads: { motorway: ['#b75f2a', '#1a0c03'], trunk: ['#a5702d', '#1a1104'], primary: ['#96793b', '#181206'], secondary: ['#7c6c4a', '#161109'], tertiary: ['#6d6049', '#150f08'], street: ['#5b4f3b', '#18120a'], service: ['#4b4130', '#19130b'] },
  text: '#f2e7cd', halo: '#1a130a', town: '#fff5dc', wet: '#97c6cd', arrow: '#bba988', ahead: '#5aa4ff', edge: '#08182f', behind: '#6f6a5a',
};
const KINDS = { motorway: ['motorway'], trunk: ['trunk'], primary: ['primary'], secondary: ['secondary'], tertiary: ['tertiary'], street: ['residential', 'unclassified', 'living_street', 'busway'], service: ['service', 'track'] };
const ORDER = Object.keys(KINDS);
const LAND = {
  farm: ['farmland', 'orchard', 'vineyard', 'plant_nursery', 'greenhouse_horticulture', 'farmyard'], built: ['residential', 'commercial', 'retail', 'garages', 'brownfield', 'greenfield'], works: ['industrial', 'railway', 'quarry', 'landfill'],
  park: ['park', 'grass', 'grassland', 'meadow', 'garden', 'village_green', 'recreation_ground', 'golf_course', 'cemetery', 'grave_yard', 'allotments', 'playground', 'heath', 'scrub', 'miniature_golf', 'wet_meadow'], forest: ['forest', 'swamp', 'bog', 'marsh', 'string_bog'], sand: ['sand', 'beach', 'shingle', 'bare_rock', 'scree'],
};
const PRINTS = { park: 'old-grass', forest: 'old-woods', sand: 'old-sand' };
const WIDE = { motorway: [1, 2.8, 8, 26, 130], trunk: [.8, 2.4, 7.2, 23, 118], primary: [.5, 2, 6.4, 21, 108], secondary: [0, 1.3, 5.4, 19, 98], tertiary: [0, .7, 4.4, 17, 88], street: [0, 0, 2.6, 13, 72], service: [0, 0, 1.1, 7, 40] };
const ZOOMS = [6, 10, 14, 17, 20];
const kind = ['get', 'kind'], pick = f => ['match', kind, ...ORDER.flatMap(o => [KINDS[o], f(o)]), f('street')];
const wide = (more = () => 0) => ['interpolate', ['exponential', 1.55], ['zoom'], ...ZOOMS.flatMap((z, i) => [z, ['*', ['case', ['==', ['get', 'link'], true], .68, 1], pick(o => WIDE[o][i] && WIDE[o][i] + more(o, i))]])];
const edge = (o, i) => [.6, 1.2, 1.9, 3, 5][i], isRoad = ['match', kind, Object.values(KINDS).flat(), true, false], on = (name, yes = true) => yes ? ['==', ['get', name], true] : ['!=', ['get', name], true];
const TOWN = ['Georgia Bold', 'Georgia', 'Palatino Linotype', 'Noto Serif', 'serif'], WET = ['Georgia Italic', 'Georgia', 'Palatino Linotype', 'Noto Serif', 'serif'];
const BOLD = ['Overpass Bold', 'Trebuchet MS', 'Tahoma', 'Arial'], HEAVY = ['Overpass Heavy', 'Trebuchet MS', 'Tahoma', 'Arial'];
function roadStyle(night, services, fonts) {
  const c = night ? NIGHT : DAY, road = i => pick(o => c.roads[o][i]), from = (id, layer, type, rest) => ({ id, type, source: 'roads', 'source-layer': layer, ...rest }), land = (id, kinds, color, minzoom = 0) => from(id, 'land', 'fill', { minzoom, filter: ['match', kind, kinds, true, false], paint: { 'fill-color': color, 'fill-antialias': false } });
  const streets = (id, which, i, extra) => from(id, 'streets', 'line', { filter: ['all', isRoad, ['match', ['get', 'service'], ['parking_aisle', 'driveway'], ['>=', ['zoom'], 16], true], ...which], layout: { 'line-cap': 'round', 'line-join': 'round', 'line-sort-key': ['+', pick(o => 10 - ORDER.indexOf(o)), ['case', on('link'), -.5, 0]] }, paint: { 'line-color': road(i), 'line-width': i ? wide(edge) : wide(), ...extra } });
  const text = (color = c.text, width = 1.6) => ({ 'text-color': color, 'text-halo-color': c.halo, 'text-halo-width': width }), ink = { 'line-translate': [.7, .6] }, /* the colours were printed a hair beside the lines, as they always were */ bridge = [on('bridge')], ground = [on('bridge', false), on('tunnel', false)], face = f => [{ url: `${fonts}overpass-latin-${f}.woff2`, 'unicode-range': ['U+20-7E', 'U+A0-FF', 'U+131', 'U+152-153', 'U+2013-2014', 'U+2018-201E', 'U+2022', 'U+2026', 'U+20AC'] }, { url: `${fonts}overpass-latin-ext-${f}.woff2`, 'unicode-range': ['U+100-130', 'U+132-151', 'U+154-17F', 'U+218-21B', 'U+1E80-1E85', 'U+1E9E', 'U+1EF2-1EF9'] }];
  const place = (id, kinds, minzoom, maxzoom, sizes, more = {}) => from(id, 'place_labels', 'symbol', { minzoom, maxzoom, filter: ['match', kind, kinds, true, false], layout: { 'text-field': ['get', 'name'], 'text-font': TOWN, 'text-size': ['interpolate', ['linear'], ['zoom'], ...sizes], 'text-max-width': 8, 'text-padding': 6, 'symbol-sort-key': ['-', 0, ['coalesce', ['get', 'population'], 0]], ...more }, paint: text(c.town, 2) });
  const sign = (id, filter, image) => from(id, 'pois', 'symbol', { minzoom: 14.5, filter, layout: { 'icon-image': image, 'icon-size': ['interpolate', ['linear'], ['zoom'], 14.5, .75, 18, 1.15], 'icon-padding': 8 } });
  const print = (id, layer, image, minzoom, filter) => from(id, layer, 'fill', { minzoom, ...(filter ? { filter } : {}), paint: { 'fill-pattern': image, 'fill-antialias': false } }), paper = (id, image) => ({ id, type: 'background', paint: { 'background-pattern': image } });
  return {
    version: 8, name: night ? 'Trunkline roads, night' : 'Trunkline roads, day',
    'font-faces': { 'Overpass Bold': face(600), 'Overpass Heavy': face(800) },
    sources: {
      roads: { type: 'vector', tiles: [`${services.tiles}/tiles/osm/{z}/{x}/{y}`], minzoom: 0, maxzoom: 14, attribution: '' },
      route: { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, lineMetrics: true, tolerance: .2 }, me: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
    },
    layers: [
      { id: 'land', type: 'background', paint: { 'background-color': c.land } },
      ...Object.keys(LAND).map(k => land(k, LAND[k], c[k])), ...Object.keys(PRINTS).map(k => print(k + '-print', 'land', PRINTS[k], 11, ['match', kind, LAND[k], true, false])),
      from('ocean', 'ocean', 'fill', { paint: { 'fill-color': c.water } }), from('water', 'water_polygons', 'fill', { filter: ['match', kind, ['glacier'], false, true], paint: { 'fill-color': c.water, 'fill-outline-color': c.shore } }),
      print('ocean-print', 'ocean', 'old-water', 0), print('water-print', 'water_polygons', 'old-water', 8, ['match', kind, ['glacier'], false, true]),
      from('rivers', 'water_lines', 'line', { filter: on('tunnel', false), paint: { 'line-color': c.water, 'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 6, .6, 12, ['match', kind, ['river', 'canal'], 2.4, .4], 18, ['match', kind, ['river', 'canal'], 16, 4]] } }),
      from('piers', 'pier_polygons', 'fill', { paint: { 'fill-color': c.land } }),
      from('buildings', 'buildings', 'fill', { minzoom: 14.6, paint: { 'fill-color': c.building, 'fill-outline-color': c.wall, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 14.6, 0, 15.4, 1] } }), print('buildings-print', 'buildings', 'old-hatch', 15.4),
      from('squares', 'street_polygons', 'fill', { minzoom: 14, paint: { 'fill-color': c.roads.service[0], 'fill-outline-color': c.roads.service[1] } }),
      from('ferries', 'ferries', 'line', { paint: { 'line-color': c.shore, 'line-width': 1.4, 'line-dasharray': [5, 4] } }),
      from('paths', 'streets', 'line', { minzoom: 15.5, filter: ['match', kind, ['footway', 'path', 'cycleway', 'steps', 'pedestrian'], true, false], paint: { 'line-color': c.path, 'line-width': 1.2, 'line-dasharray': [3, 2] } }),
      streets('tunnel-edge', [on('tunnel')], 1, { 'line-dasharray': [1.2, .8], 'line-opacity': .8 }), streets('tunnel', [on('tunnel')], 0, { 'line-opacity': .55 }),
      streets('road-edge', ground, 1), streets('road', ground, 0, ink),
      from('rail', 'streets', 'line', { minzoom: 9, filter: ['all', ['match', kind, ['rail', 'light_rail', 'narrow_gauge', 'monorail'], true, false], on('tunnel', false)], paint: { 'line-color': c.rail, 'line-width': ['interpolate', ['linear'], ['zoom'], 9, .6, 14, 1.4, 18, 4] } }),
      from('sleepers', 'streets', 'line', { minzoom: 13, filter: ['all', ['match', kind, ['rail', 'light_rail', 'narrow_gauge'], true, false], on('tunnel', false)], paint: { 'line-color': c.land, 'line-width': ['interpolate', ['linear'], ['zoom'], 13, .5, 18, 2.4], 'line-dasharray': [4, 4] } }),
      streets('bridge-edge', bridge, 1), streets('bridge', bridge, 0, ink), paper('folds', 'old-folds'),
      { id: 'rough', type: 'fill', source: 'me', paint: { 'fill-color': c.ahead, 'fill-opacity': .13 } }, { id: 'rough-edge', type: 'line', source: 'me', paint: { 'line-color': c.ahead, 'line-opacity': .55, 'line-width': 1.5 } },
      { id: 'route-edge', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c.edge, 'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 5, 5, 12, 9, 16, 17, 19, 40] } },
      { id: 'route', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 5, 3, 12, 6, 16, 12, 19, 32], 'line-gradient': driven(0, night) } }, paper('grain', 'old-grain'),
      from('one-way', 'streets', 'symbol', { minzoom: 16, filter: ['all', isRoad, ['any', on('oneway'), on('oneway_reverse')]], layout: { 'symbol-placement': 'line', 'symbol-spacing': 170, 'icon-image': 'one-way', 'icon-rotate': ['case', on('oneway_reverse'), 180, 0], 'icon-rotation-alignment': 'map', 'icon-size': ['interpolate', ['linear'], ['zoom'], 16, .6, 19, 1.2] }, paint: { 'icon-opacity': .75 } }),
      from('borders', 'boundaries', 'line', { filter: ['all', ['<=', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], true]], paint: { 'line-color': c.border, 'line-width': ['match', ['get', 'admin_level'], 2, 1.8, 1], 'line-dasharray': [5, 2], 'line-opacity': .7 } }),
      from('water-names', 'water_polygons_labels', 'symbol', { minzoom: 13, layout: { 'text-field': ['get', 'name'], 'text-font': WET, 'text-size': 15, 'text-letter-spacing': .06, 'text-max-width': 7 }, paint: text(c.wet) }), from('river-names', 'water_lines_labels', 'symbol', { minzoom: 12, layout: { 'symbol-placement': 'line', 'text-field': ['get', 'name'], 'text-font': WET, 'text-size': 15, 'text-letter-spacing': .08 }, paint: text(c.wet) }),
      from('street-names', 'street_labels', 'symbol', { minzoom: 11, filter: ['all', isRoad, ['has', 'name']], layout: { 'symbol-placement': 'line', 'symbol-spacing': 340, 'text-field': ['get', 'name'], 'text-font': BOLD, 'text-size': ['interpolate', ['linear'], ['zoom'], 11, 11, 14, 13, 17, 18, 19, 22], 'text-max-angle': 32, 'text-padding': 4, 'text-pitch-alignment': 'viewport' }, paint: text(c.text, 2) }),
      sign('fuel', ['==', ['get', 'amenity'], 'fuel'], 'sign-fuel'), sign('hospital', ['==', ['get', 'amenity'], 'hospital'], 'sign-hospital'), sign('parking', ['==', ['get', 'amenity'], 'parking'], 'sign-parking'), sign('charging', ['==', ['get', 'amenity'], 'charging_station'], 'sign-charge'),
      from('road-numbers', 'street_labels', 'symbol', { minzoom: 7, filter: ['all', ['match', kind, ['motorway', 'trunk', 'primary', 'secondary'], true, false], ['has', 'ref'], ['!=', ['get', 'ref'], '']], layout: { 'symbol-placement': 'line', 'symbol-spacing': 420, 'text-field': ['get', 'ref'], 'text-font': HEAVY, 'text-size': 12, 'text-rotation-alignment': 'viewport', 'text-pitch-alignment': 'viewport', 'icon-image': ['match', kind, ['motorway', 'trunk'], 'plate-green', 'plate-white'], 'icon-text-fit': 'both', 'icon-text-fit-padding': [4, 7, 2, 7], 'icon-rotation-alignment': 'viewport', 'icon-pitch-alignment': 'viewport', 'symbol-sort-key': ['match', kind, 'motorway', 0, 'trunk', 1, 'primary', 2, 3] }, paint: { 'text-color': ['match', kind, ['motorway', 'trunk'], '#fbf5e4', '#241b11'] } }),
      from('exits', 'street_labels_points', 'symbol', { minzoom: 13.5, filter: ['all', ['==', kind, 'motorway_junction'], ['has', 'ref']], layout: { 'text-field': ['concat', 'Exit ', ['get', 'ref']], 'text-font': HEAVY, 'text-size': 12, 'icon-image': 'plate-green', 'icon-text-fit': 'both', 'icon-text-fit-padding': [4, 7, 2, 7] }, paint: { 'text-color': '#ffffff' } }),
      place('quarters', ['suburb', 'quarter', 'neighbourhood'], 12.5, 16, [12.5, 12, 16, 17]), place('villages', ['village', 'hamlet'], 10.5, 16, [10.5, 12, 15, 18]), place('towns', ['town'], 7.5, 15, [7.5, 12, 13, 20]), place('cities', ['city', 'state_capital', 'capital'], 3.5, 14, [3.5, 12, 12, 26]),
      from('states', 'boundary_labels', 'symbol', { minzoom: 4, maxzoom: 7, filter: ['==', ['get', 'admin_level'], 4], layout: { 'text-field': ['get', 'name'], 'text-font': WET, 'text-size': 14, 'text-letter-spacing': .14, 'text-max-width': 7 }, paint: text(c.border) }), from('countries', 'boundary_labels', 'symbol', { maxzoom: 6, filter: ['==', ['get', 'admin_level'], 2], layout: { 'text-field': ['coalesce', ['get', 'name_en'], ['get', 'name']], 'text-font': TOWN, 'text-size': ['interpolate', ['linear'], ['zoom'], 2, 11, 6, 19], 'text-max-width': 7 }, paint: text(c.town, 2) }),
    ],
  };
}
function driven(part, night) { const c = night ? NIGHT : DAY; return part <= 0 ? ['interpolate', ['linear'], ['line-progress'], 0, c.ahead, 1, c.ahead] : ['step', ['line-progress'], c.behind, Math.min(.9999, part), c.ahead]; }
const drawn = [];
function pictures(night) {
  if (drawn[+night]) return drawn[+night];
  const make = (w, h, draw, more) => { const c = document.createElement('canvas'); c.width = w * 2; c.height = h * 2; const x = c.getContext('2d'); x.scale(2, 2); draw(x); return [x.getImageData(0, 0, w * 2, h * 2), { pixelRatio: 2, ...more }]; };
  const box = (x, l, t, w, h, r) => { x.beginPath(); x.roundRect(l, t, w, h, r); };
  const plate = (back, line, rim) => make(24, 20, x => { x.fillStyle = rim; box(x, 0, 0, 24, 20, 4.5); x.fill(); x.fillStyle = line; box(x, 1, 1, 22, 18, 3.5); x.fill(); x.fillStyle = back; box(x, 2.5, 2.5, 19, 15, 2.2); x.fill(); }, { stretchX: [[16, 32]], stretchY: [[16, 24]], content: [8, 6, 40, 34] });
  const sign = (back, draw) => make(24, 24, x => { x.fillStyle = 'rgba(0,0,0,.35)'; box(x, 1, 2, 22, 22, 4); x.fill(); x.fillStyle = '#f6eed8'; box(x, 1, 0, 22, 22, 4); x.fill(); const g = x.createLinearGradient(0, 1, 0, 21); g.addColorStop(0, back[0]); g.addColorStop(1, back[1]); x.fillStyle = g; box(x, 2.2, 1.2, 19.6, 19.6, 3); x.fill(); x.fillStyle = x.strokeStyle = '#fff'; draw(x); });
  const letter = t => x => { x.font = '800 15px "Overpass Sign", "Trebuchet MS", Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillText(t, 12, 16.4); }, BLUE = ['#4d7fae', '#2b5682'];
  return drawn[+night] = {
    ...printed(night, make),
    'plate-green': plate('#2c6a45', '#f6eed8', night ? '#0a2013' : '#1a472c'), 'plate-white': plate('#f8f0d9', '#3a2f22', night ? '#120d06' : '#f8f0d9'),
    'sign-parking': sign(BLUE, letter('P')), 'sign-hospital': sign(BLUE, letter('H')),
    'sign-fuel': sign(BLUE, x => { box(x, 6, 4.5, 7.6, 13, 1); x.fill(); x.fillStyle = BLUE[1]; x.fillRect(7.6, 6.2, 4.4, 3.6); x.lineWidth = 1.4; x.beginPath(); x.moveTo(13.6, 11); x.lineTo(15.2, 11); x.lineTo(15.2, 15); x.quadraticCurveTo(15.2, 16.4, 16.4, 16.4); x.quadraticCurveTo(17.6, 16.4, 17.6, 15); x.lineTo(17.6, 8.4); x.lineTo(15.4, 5.8); x.stroke(); }),
    'sign-charge': sign(['#4bab74', '#176b3b'], x => { x.beginPath(); x.moveTo(13.4, 3.6); x.lineTo(7, 12.2); x.lineTo(11, 12.2); x.lineTo(9.8, 18.4); x.lineTo(17, 9.4); x.lineTo(12.6, 9.4); x.closePath(); x.fill(); }),
    'one-way': make(22, 10, x => { x.strokeStyle = x.fillStyle = night ? NIGHT.arrow : DAY.arrow; x.lineWidth = 1.8; x.beginPath(); x.moveTo(2, 5); x.lineTo(14, 5); x.stroke(); x.beginPath(); x.moveTo(20, 5); x.lineTo(13, 1.4); x.lineTo(13, 8.6); x.closePath(); x.fill(); }),
  };
}
return { DAY, NIGHT, KINDS, ORDER, LAND, PRINTS, WIDE, ZOOMS, TOWN, BOLD, roadStyle, driven, pictures };
})();
const $flat = (() => {
const { DAY, KINDS, LAND, NIGHT, ORDER, PRINTS, WIDE, ZOOMS, pictures } = $style;
function readTile(buffer) {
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
const PLACES = { city: [3.5, 14, 12, 26], state_capital: [3.5, 14, 12, 26], capital: [3.5, 14, 12, 26], town: [7.5, 15, 12, 20], village: [10.5, 16, 12, 18], hamlet: [10.5, 16, 12, 18], suburb: [12.5, 16, 12, 17], quarter: [12.5, 16, 12, 17], neighbourhood: [12.5, 16, 12, 17] };
function sorted(layers) {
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
const world = ([x, y]) => { const s = Math.sin(Math.max(-85, Math.min(85, y)) * Math.PI / 180); return [x / 360 + .5, .5 - Math.log((1 + s) / (1 - s)) / 4 / Math.PI]; };
const place = ([x, y]) => ({ lng: (x - .5) * 360, lat: Math.atan(Math.sinh((.5 - y) * 2 * Math.PI)) * 180 / Math.PI, toArray() { return [this.lng, this.lat]; } });
const middle = v => [(v.w + v.pad.left - v.pad.right) / 2, (v.h + v.pad.top - v.pad.bottom) / 2], turned = v => { const b = v.b * Math.PI / 180; return [Math.cos(b), Math.sin(b), 512 * 2 ** v.z]; };
const onGlass = (v, [x, y]) => { const [c, s, k] = turned(v), [mx, my] = middle(v), dx = (x - v.c[0]) * k, dy = (y - v.c[1]) * k; return [mx + dx * c + dy * s, my - dx * s + dy * c]; };
const offGlass = (v, [x, y]) => { const [c, s, k] = turned(v), [mx, my] = middle(v), dx = (x - mx) / k, dy = (y - my) / k; return [v.c[0] + dx * c - dy * s, v.c[1] + dx * s + dy * c]; };
function needed(v) {
  const z = Math.max(0, Math.min(14, Math.floor(v.z))), n = 2 ** z, at = [[0, 0], [v.w, 0], [0, v.h], [v.w, v.h]].map(p => offGlass(v, p)), of = (i, f) => Math.floor(f(...at.map(p => p[i])) * n), list = [];
  for (let y = Math.max(0, of(1, Math.min)); y <= Math.min(n - 1, of(1, Math.max)); y++) for (let x = of(0, Math.min); x <= of(0, Math.max); x++) list.push([z, x, y]); return list;
}
const between = (z, zs, vs, base) => { if (z <= zs[0]) return vs[0]; for (let i = 1; i < zs.length; i++) if (z < zs[i]) { const d = zs[i] - zs[i - 1], t = base === 1 ? (z - zs[i - 1]) / d : (base ** (z - zs[i - 1]) - 1) / (base ** d - 1); return vs[i - 1] + (vs[i] - vs[i - 1]) * t; } return vs[vs.length - 1]; };
const EDGE = [.6, 1.2, 1.9, 3, 5], canvases = new Map();
function picture(night, id) { const key = id + night; if (!canvases.has(key)) { const [img, more] = pictures(night)[id], c = document.createElement('canvas'); c.width = img.width; c.height = img.height; c.getContext('2d').putImageData(img, 0, 0); canvases.set(key, { c, k: more.pixelRatio }); } return canvases.get(key); }
function parted({ line, far, behind }) {
  if (!(behind > 0)) return [[], line]; const n = Math.max(1, far.findIndex(f => f >= behind)), [a, b] = [line[n - 1], line[n]], t = Math.min(1, (behind - far[n - 1]) / (far[n] - far[n - 1] || 1)), here = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; return [[...line.slice(0, n), here], [here, ...line.slice(n)]];
}
function paint(x, v, dpr, tiles, trip, night) {
  const c = night ? NIGHT : DAY, [cos, sin, S] = turned(v), [mx, my] = middle(v), flat = () => x.setTransform(dpr, 0, 0, dpr, 0, 0), z = v.z;
  const on = (t, dx = 0, dy = 0) => { const k = S / 2 ** t.z / 512, ox = (t.x / 2 ** t.z - v.c[0]) * S, oy = (t.y / 2 ** t.z - v.c[1]) * S; x.setTransform(dpr * k * cos, -dpr * k * sin, dpr * k * sin, dpr * k * cos, dpr * (mx + dx + ox * cos + oy * sin), dpr * (my + dy - ox * sin + oy * cos)); return k; };
  const fill = (id, color, alpha = 1) => { x.fillStyle = color; x.globalAlpha = alpha; for (const t of tiles) if (t.ready.shapes[id]) { on(t); x.fill(t.ready.shapes[id]); } x.globalAlpha = 1; };
  const line = (id, color, wide, dash = [], shift = 0) => { if (!(wide > 0)) return; x.strokeStyle = color; for (const t of tiles) if (t.ready.shapes[id]) { const k = on(t, shift, shift); x.lineWidth = wide / k; x.setLineDash(dash.map(d => d * wide / k)); x.stroke(t.ready.shapes[id]); } x.setLineDash([]); };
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
const NONE = { top: 0, bottom: 0, left: 0, right: 0 };
class Map2 {
  constructor({ container, center, zoom, tiles, minZoom = 1.2, maxZoom = 19.5 }) {
    this.box = document.getElementById(container); this.el = document.createElement('canvas'); this.el.className = 'flat-map'; this.el.tabIndex = 0; this.el.setAttribute('role', 'region'); this.el.setAttribute('aria-label', 'Road map'); this.box.append(this.el); this.x = this.el.getContext('2d'); this.v = { w: 1, h: 1, c: world(center), z: zoom, b: 0, pad: NONE }; this.from = tiles; this.lim = [minZoom, maxZoom]; this.night = false; this.ears = {}; this.marks = new Set(); this.got = new Map(); this.trip = { line: [], far: [], behind: 0, rough: [] };
    this.hands(); new ResizeObserver(() => { this.v.w = this.box.clientWidth; this.v.h = this.box.clientHeight; this.dpr = Math.min(2, devicePixelRatio || 1); this.el.width = this.v.w * this.dpr; this.el.height = this.v.h * this.dpr; this.late = 0; this.draw(); }).observe(this.box); setTimeout(() => this.tell('style.load'));
  }
  on(what, f) { (this.ears[what] ||= []).push(f); return this; } tell(what, e = {}) { for (const f of this.ears[what] || []) f(e); }
  getZoom() { return this.v.z; } getCenter() { return place(this.v.c); } getBearing() { return this.v.b; } unproject(p) { return place(offGlass(this.v, [p.x, p.y])); }
  setPadding(pad) { this.v.pad = pad; this.draw(); } setMissingStyleImageResolver() { } hasImage() { return true; } addImage() { } getLayer() { return true; }
  setStyle(s) { this.night = /night/.test(s.name); this.draw(); }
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
  tiles() {
    const list = [], seen = new Set(), add = (z, x, y) => { const n = 2 ** z, key = `${z}/${((x % n) + n) % n}/${y}`, t = this.got.get(key), id = `${z}/${x}/${y}`; if (t?.ready && !seen.has(id)) { seen.add(id); list.push({ z, x, y, ready: t.ready }); } return t?.ready; };
    for (const [z, x, y] of needed(this.v)) { const n = 2 ** z; this.fetch(`${z}/${((x % n) + n) % n}/${y}`); if (!add(z, x, y)) for (let u = 1; u <= Math.min(4, z); u++) if (add(z - u, x >> u, y >> u)) break; } return list.sort((a, b) => a.z - b.z);
  }
  async fetch(key) {
    const was = this.got.get(key); if (was && (was.ready || was.busy || Date.now() - was.at < 15000)) { this.got.delete(key); this.got.set(key, was); return; } const t = { busy: true, at: Date.now() }; this.got.set(key, t); for (const [k, o] of this.got) { if (this.got.size <= 90) break; if (!o.busy) this.got.delete(k); }
    try { const r = await fetch(`${this.from}/tiles/osm/${key}`, { credentials: 'omit' }); if (!r.ok) throw new Error('tile ' + r.status); t.ready = r.status === 204 ? { shapes: {}, names: [] } : sorted(readTile(await r.arrayBuffer())); this.draw(); } catch (e) { this.tell('error', { error: { message: 'tile: ' + e.message } }); } t.busy = false;
  }
  draw() { for (const m of this.marks) m.lay(); if (this.due) return; this.due = true; setTimeout(() => requestAnimationFrame(() => { this.due = false; this.late = performance.now(); if (this.v.w > 1) paint(this.x, this.v, this.dpr, this.tiles(), this.trip, this.night); }), Math.max(0, 40 - (performance.now() - (this.late || 0)))); }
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
class Mark {
  constructor({ element, anchor = 'center', offset = [0, 0] }) { this.el = element; this.low = anchor === 'bottom'; this.by = offset; this.turn = null; element.classList.add('flat-mark'); }
  setLngLat(p) { this.p = world(p); this.lay(); return this; } setRotation(d) { this.turn = d; this.lay(); return this; } addTo(map) { this.map = map; map.marks.add(this); map.box.append(this.el); this.lay(); return this; } remove() { this.map?.marks.delete(this); this.el.remove(); return this; }
  lay() { if (!this.map) return; const [x, y] = onGlass(this.map.v, this.p); this.el.style.transform = `translate(${(x + this.by[0]).toFixed(1)}px, ${(y + this.by[1]).toFixed(1)}px) translate(-50%, ${this.low ? '-100%' : '-50%'})${this.turn === null ? '' : ` rotate(${(this.turn - this.map.v.b).toFixed(1)}deg)`}`; }
}
return { readTile, sorted, world, place, onGlass, offGlass, needed, parted, paint, Map2, Mark };
})();
const $parts = (() => {
const { turnBetween } = $route;
function s(tag, attrs = {}, ...kids) { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) e.setAttribute(k, v); e.append(...kids.flat().filter(k => k !== null && k !== undefined)); return e; }
const svg = (size, cls, ...kids) => s('svg', { viewBox: `0 0 ${size} ${size}`, class: cls, 'aria-hidden': 'true', focusable: 'false' }, ...kids);
const RAD = Math.PI / 180, spot = (x, y, r, deg) => [x + r * Math.sin(deg * RAD), y - r * Math.cos(deg * RAD)], at = p => p.map(v => v.toFixed(2)).join(' ');
const arrow = (d, tip, way, w, size) => [s('path', { d, fill: 'none', stroke: 'currentColor', 'stroke-width': w, 'stroke-linejoin': 'round' }), s('path', { d: `M${at(spot(...tip, size, way))}L${at(spot(...tip, size * .82, way + 112))}L${at(spot(...tip, size * .82, way - 112))}Z`, fill: 'currentColor' })];
const faint = (d, w = 9) => s('path', { d, fill: 'none', stroke: 'currentColor', 'stroke-width': w, opacity: .32 });
const mirror = kids => s('g', { transform: 'matrix(-1 0 0 1 64 0)' }, kids);
const SHAPES = {
  straight: (w, z) => arrow('M32 60V22', [32, 20], 0, w, z),
  'slight right': (w, z) => arrow('M24 60V42Q24 36 28 32L41 20', [41, 20], 46, w, z),
  right: (w, z) => arrow('M20 60V34Q20 25 29 25H42', [42, 25], 90, w, z),
  'sharp right': (w, z) => arrow('M18 60V24Q18 14 26 21L41 38', [41, 38], 138, w, z),
  uturn: (w, z) => arrow('M44 60V26Q44 12 31 12T18 26V40', [18, 40], 180, w, z),
};
function shape(side, w, z, left = false) {
  if (side === 'uturn') return left ? mirror(SHAPES.uturn(w, z)) : SHAPES.uturn(w, z);
  return /left/.test(side) ? mirror(SHAPES[side.replace('left', 'right')](w, z)) : (SHAPES[side] || SHAPES.straight)(w, z);
}
function roundabout(step) {
  let out = turnBetween(step.before, step.after); if (Math.abs(out) > 172) out = 172 * (step.left ? 1 : -1);
  const [x, y, r] = [32, 30, 13], a = spot(x, y, r, 180), b = spot(x, y, r, out), span = step.left ? (out + 180 + 360) % 360 : (180 - out + 360) % 360, end = spot(x, y, r + 11, out);
  return [s('circle', { cx: x, cy: y, r, fill: 'none', stroke: 'currentColor', 'stroke-width': 7, opacity: .32 }), ...arrow(`M32 62V${at(a).split(' ')[1]}A${r} ${r} 0 ${span > 180 ? 1 : 0} ${step.left ? 1 : 0} ${at(b)}L${at(end)}`, end, out, 7.5, 11)];
}
const flag = () => [s('path', { d: 'M18 60V8', stroke: 'currentColor', 'stroke-width': 5, fill: 'none', 'stroke-linecap': 'round' }), s('path', { d: 'M21 10H52V36H21Z', fill: 'currentColor' }), s('path', { d: 'M21 10H31.300V18.700H21ZM41.700 10H52V18.700H41.700ZM31.300 18.700H41.700V27.300H31.300ZM21 27.300H31.300V36H21ZM41.700 27.300H52V36H41.700Z', class: 'flag-dark' })];
function stepSign(step) {
  const right = !/left/.test(step.side), side = kids => right ? kids : mirror(kids); let kids;
  switch (step.type) {
    case 'arrive': kids = flag(); break;
    case 'depart': kids = shape('straight', 9.5, 14.5); break;   // the service's side here is where the road lies, not a turn
    case 'roundabout': case 'rotary': case 'exit roundabout': case 'exit rotary': case 'roundabout turn': kids = roundabout(step); break;
    case 'fork': kids = side([faint('M24 60V42Q24 34 18 28L11 20'), ...arrow('M24 60V42Q24 36 29 31L41 20', [41, 20], 46, 9, 14)]); break;
    case 'on ramp': case 'off ramp': kids = side([faint('M20 60V6'), ...arrow('M20 60V46Q20 39 26 34L41 21', [41, 21], 48, 9, 14)]); break;
    case 'merge': kids = side([faint('M42 60V44'), ...arrow('M20 60V50Q20 44 25 40L36 31Q42 27 42 22', [42, 21], 0, 9, 14)]); break;
    default: kids = shape(step.side, 9.5, 14.5, step.left);
  }
  return svg(64, 'arrow', kids);
}
function laneSigns(lanes, wanted) {
  if (lanes.length < 2 || lanes.every(l => l.valid)) return [];
  return lanes.map(l => { const own = l.indications.filter(x => x !== 'none'), best = own.find(x => x === wanted) || own.find(x => /left|right/.test(x) && wanted && x.split(' ').pop() === wanted.split(' ').pop()) || own[0] || 'straight', e = svg(64, l.valid ? 'lane good' : 'lane', shape(best, 9, 14)); return e; });
}
let ids = 0;
const shade = (id, stops, attrs = { x1: 0, y1: 0, x2: 0, y2: 1 }) => s('linearGradient', { id, ...attrs }, stops.map(([o, c]) => s('stop', { offset: o, 'stop-color': c })));
function speedometer(miles) {
  const most = miles ? 100 : 180, step = miles ? 10 : 20, sweep = 250, deg = v => -sweep / 2 + sweep * Math.max(0, Math.min(1, v / most)), id = 'dial' + ++ids, marks = [];
  for (let v = 0; v <= most; v += step / 4) {
    const big = v % step === 0, half = v % (step / 2) === 0, d = deg(v), a = spot(100, 100, 78, d), b = spot(100, 100, big ? 65 : half ? 70 : 73, d);
    marks.push(s('path', { d: `M${at(a)}L${at(b)}`, stroke: '#f4f6f2', 'stroke-width': big ? 3.2 : 1.5 }));
    if (big) { const t = spot(100, 101, 53, d), e = s('text', { x: t[0].toFixed(1), y: (t[1] + 5).toFixed(1), class: 'dial-n' }); e.textContent = v; marks.push(e); }
  }
  const needle = s('g', { class: 'needle' }, s('path', { d: 'M97.200 116L98.600 32L100 27L101.400 32L102.800 116Z' })), now = s('text', { x: 100, y: 156, class: 'dial-now' }), unit = s('text', { x: 100, y: 171, class: 'dial-unit' }); unit.textContent = miles ? 'mph' : 'km/h';
  const el = s('svg', { viewBox: '0 0 200 200', class: 'dial', role: 'img' }, s('defs', {}, shade(id + 'a', [[0, '#fdfdfd'], [.28, '#a9b2b8'], [.5, '#eef1f2'], [.72, '#79838a'], [1, '#d5dbde']]), shade(id + 'b', [[0, '#70797f'], [.5, '#e9edee'], [1, '#8b959b']]), shade(id + 'c', [[0, '#2f363b'], [1, '#15191c']]), shade(id + 'g', [[0, 'rgba(255,255,255,.26)'], [1, 'rgba(255,255,255,0)']])),
    s('circle', { cx: 100, cy: 100, r: 98, fill: `url(#${id}a)`, stroke: '#4c555b' }), s('circle', { cx: 100, cy: 100, r: 89, fill: `url(#${id}b)` }), s('circle', { cx: 100, cy: 100, r: 84, fill: `url(#${id}c)`, stroke: '#0c0f11', 'stroke-width': 2 }),
    marks, s('rect', { x: 72, y: 137, width: 56, height: 25, rx: 3, class: 'dial-window' }), now, unit, needle, s('circle', { cx: 100, cy: 100, r: 10.5, fill: `url(#${id}a)`, stroke: '#3c4449' }), s('circle', { cx: 100, cy: 100, r: 4, fill: '#596369' }), s('path', { d: 'M22 88A79 79 0 0 1 178 88Q100 62 22 88Z', fill: `url(#${id}g)` }));
  const set = v => { needle.style.transform = `rotate(${deg(v || 0)}deg)`; now.textContent = v === null ? '--' : String(Math.round(v)); el.setAttribute('aria-label', v === null ? 'Speed not known' : `${Math.round(v)} ${miles ? 'miles' : 'kilometres'} an hour`); };
  set(null); return { el, set };
}
function drums(count) {
  const strips = Array.from({ length: count }, (_, i) => { const strip = document.createElement('span'); strip.className = 'strip'; for (const d of '0123456789') { const x = document.createElement('i'); x.textContent = d; strip.append(x); } const drum = document.createElement('span'); drum.className = i === count - 1 ? 'drum tenth' : 'drum'; drum.append(strip); return strip; });
  const el = document.createElement('span'); el.className = 'drums'; el.setAttribute('role', 'img'); el.append(...strips.map(x => x.parentNode));
  const set = (v, unit) => { const t = Math.max(0, Math.min(10 ** count - 1, Math.round(v * 10))), digits = String(t).padStart(count, '0'); strips.forEach((x, i) => { x.style.transform = `translateY(${-10 * digits[i]}%)`; }); el.setAttribute('aria-label', `${(t / 10).toFixed(1)} ${unit} to go`); };
  return { el, set };
}
function compass() {
  const card = s('g', { class: 'card' }), id = 'rose' + ++ids; for (let d = 0; d < 360; d += 15) card.append(s('path', { d: `M${at(spot(50, 50, 37, d))}L${at(spot(50, 50, d % 90 ? (d % 45 ? 34 : 31) : 29, d))}`, stroke: '#2a3135', 'stroke-width': d % 45 ? 1 : 1.8 }));
  for (const [t, d] of [['N', 0], ['E', 90], ['S', 180], ['W', 270]]) { const p = spot(50, 50, 23, d), e = s('text', { x: p[0].toFixed(1), y: (p[1] + 4.3).toFixed(1), class: t === 'N' ? 'wind north' : 'wind' }); e.textContent = t; card.append(e); }
  card.append(s('path', { d: 'M50 32L55 50H45Z', fill: '#cf3b1e' }), s('path', { d: 'M50 68L55 50H45Z', fill: '#707a80' }), s('circle', { cx: 50, cy: 50, r: 3, fill: '#e9edee', stroke: '#3c4449' }));
  const el = s('svg', { viewBox: '0 0 100 100', 'aria-hidden': 'true', class: 'rose' }, s('defs', {}, shade(id, [[0, '#fbfcfc'], [.3, '#a5aeb4'], [.55, '#eaeeef'], [1, '#717b81']])), s('circle', { cx: 50, cy: 50, r: 48, fill: `url(#${id})`, stroke: '#434c52' }), s('circle', { cx: 50, cy: 50, r: 40, fill: '#f5f5ee', stroke: '#5b656b', 'stroke-width': 1.5 }), card, s('path', { d: 'M46.500 3.500H53.500L50 11Z', fill: '#cf3b1e' }), s('path', { d: 'M14 42A37 37 0 0 1 86 42Q50 26 14 42Z', fill: '#fff', opacity: .28 }));
  return { el, set: way => { card.style.transform = `rotate(${-way}deg)`; } };
}
function car() {
  const id = 'car' + ++ids; return s('svg', { viewBox: '0 0 72 72', class: 'car', 'aria-hidden': 'true' }, s('defs', {}, shade(id, [[0, '#ffffff'], [.5, '#c3cbd0'], [1, '#8b959b']]), shade(id + 'l', [[0, '#5aa0ee'], [1, '#1c5cb4']], { x1: 0, y1: 0, x2: 1, y2: 0 })),
    s('circle', { cx: 36, cy: 37.5, r: 32, fill: 'rgba(0,0,0,.28)' }), s('circle', { cx: 36, cy: 36, r: 31, fill: `url(#${id})`, stroke: '#39424a' }), s('circle', { cx: 36, cy: 36, r: 27.5, fill: '#f7f9f9', stroke: '#8a949b' }), s('path', { d: 'M36 8L50.500 58L36 48Z', fill: '#123f80' }), s('path', { d: 'M36 8L21.500 58L36 48Z', fill: `url(#${id}l)` }), s('path', { d: 'M36 8L50.500 58L36 48L21.500 58Z', fill: 'none', stroke: '#0c2f62', 'stroke-width': 1.8, 'stroke-linejoin': 'round' }));
}
function pin(colour) {
  const id = 'pin' + ++ids, [a, b, c] = colour === 'red' ? ['#ff9c86', '#d8321a', '#7c1204'] : ['#a6ecc0', '#23824c', '#0c4a26'];
  return s('svg', { viewBox: '0 0 44 62', class: 'pin', 'aria-hidden': 'true' }, s('defs', {}, s('radialGradient', { id, cx: .36, cy: .3, r: .75 }, [[0, a], [.42, b], [1, c]].map(([o, k]) => s('stop', { offset: o, 'stop-color': k }))), shade(id + 'n', [[0, '#f4f6f7'], [.5, '#a6afb5'], [1, '#6c767c']], { x1: 0, y1: 0, x2: 1, y2: 0 })),
    s('ellipse', { cx: 27, cy: 58, rx: 13, ry: 3, fill: 'rgba(0,0,0,.32)' }), s('path', { d: 'M20.500 30H23.500L22.500 60L21.500 60Z', fill: `url(#${id}n)`, stroke: '#4b555b', 'stroke-width': .5 }), s('circle', { cx: 22, cy: 18, r: 15.5, fill: `url(#${id})`, stroke: c, 'stroke-width': .8 }), s('ellipse', { cx: 17, cy: 11.5, rx: 5, ry: 3.4, fill: '#fff', opacity: .75, transform: 'rotate(-32 17 11.500)' }));
}
const line = d => s('path', { d, fill: 'none', stroke: 'currentColor', 'stroke-width': 2.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }), solid = d => s('path', { d, fill: 'currentColor' });
const ICONS = {
  trip: () => [line('M7 5H25V27H7Z'), line('M11 11H21M11 16H21M11 21H17')], find: () => [line('M16 3V8M16 24V29M3 16H8M24 16H29'), s('circle', { cx: 16, cy: 16, r: 8, fill: 'none', stroke: 'currentColor', 'stroke-width': 2.6 }), s('circle', { cx: 16, cy: 16, r: 3, fill: 'currentColor' })],
  voice: () => [solid('M4 12H9L16 6V26L9 20H4Z'), line('M20 12Q23 16 20 20M24 8.500Q29.500 16 24 23.500')], night: () => [solid('M13 5Q6 10 6 16T13 27Q8 16 13 5Z'), solid('M13 5Q18 16 13 27Q22 26 22 16T13 5Z'), line('M25 8H30M25 13.500H30M25 19H30M25 24.500H30')],
  go: () => [solid('M16 3L28 28L16 22.500L4 28Z')], stop: () => [solid('M6 6H26V26H6Z')], swap: () => [line('M10 6V26M10 26L5 21M10 26L15 21M22 26V6M22 6L17 11M22 6L27 11')], back: () => [solid('M16 2L23 12H9Z'), line('M16 12V29')],
};
const icon = name => s('svg', { viewBox: '0 0 32 32', class: 'ico', 'aria-hidden': 'true' }, ICONS[name]());
return { s, stepSign, laneSigns, speedometer, drums, compass, car, pin, icon };
})();
const $logged = (() => {
const { h } = $dom;
const b = t => h('b', null, t);
const logged = (others, roads, login) => [
  h('p', null, 'The first time you come, a box in the middle of the page asks whether your visits may be logged. If you press Agree, Trunkline\'s front page and its road map each send one record when you open them, and one when you go back or forward within them, to a counter that the people who run Trunkline run on Cloudflare. They use it to see how much Trunkline is used, where and on what kind of devices, and whether a visit is somebody new or somebody coming back. This counter collects nothing before you press Agree.'),
  h('p', null, 'A record holds:'), h('ul', null, h('li', null, b('The visit:'), ' the time, your internet address, the page you opened and the site you came from.'),
    h('li', null, b('Roughly where you are:'), ' the country, state, city and point on the map that Cloudflare has for your internet address, and your internet provider. It can be a long way off. It is never the exact position from your device. Only the road map can ask your device for that, when you press a button for it, and it never passes it to this counter.'),
    h('li', null, b('Your browser:'), ' its name, version and maker, your languages, time zone, date and clock, whether cookies and each kind of browser storage work, whether Apple Pay is there, whether an ad blocker hides a test box, and whether the browser looks like it is run by a program.'),
    h('li', null, b('Your device:'), ' the system, screen size and sharpness, colours and HDR, processor threads, memory, touch, battery level and whether it is charging, whether it has motion sensors, and how many microphones, cameras and speakers the browser lists. Trunkline never listens, looks or asks for permission to.'),
    h('li', null, b('Your connection:'), ' how fast it is and what type of network it is like, such as 4G.'),
    h('li', null, b('Your settings:'), ' dark mode, less movement, more contrast, forced colours, and black and white.'),
    h('li', null, b('A fingerprint:'), ' the page draws a small picture that you do not see. Graphics cards, their drivers and fonts each draw it a little differently, so a code of 7 letters and digits made from it can help tell that the same device has come back, even after you clear your cookies. Devices of the same kind can share a code. The picture itself is not sent.')),
  h('p', null, 'What your browser does not tell is saved as unknown. The record also has places for Google Pay, private browsing and how exact the location is, and those are always unknown.'),
  h('p', null, 'It never gets your name, your token, your repositories or their names, your code, your map, anything you press or type, or anything after the ? in a web address. On the road map it never gets your exact position, the places you look for or where you drive. The page sends the path only. If the part of the page that finds the device details does not load, the record holds only the visit, your browser, screen size, language and time zone.'),
  h('p', null, 'A record goes into a database that only the people who run Trunkline can read. It stays for 12 months, then it is deleted. It can stay in Cloudflare\'s backup for up to 30 days after that. Nobody else gets it. To have yours deleted, or to ask anything about it, write to ', h('a', { href: 'mailto:nicholas.tritsaris13@proton.me', target: '_blank', rel: 'noopener noreferrer' }, 'nicholas.tritsaris13@proton.me'), '.'),
  h('p', null, 'The choice you press is kept for a year in a cookie called trunkline_consent, which says only yes or no, and counts for the front page and the road map alike. It is the only cookie this page itself sets.' + (login ? ' The sign-in service has its own, described above.' : '') + ' This list was shorter until 30 December 2026, so anybody who agreed before then is asked again.'),
  h('p', null, b('To opt out,'), ' press Disagree. Nothing is sent to this counter then, and Trunkline works the same. Closing the box with the Escape key or your phone\'s back button counts as Disagree. If you agreed and change your mind, clear this site\'s data in your browser, and press Disagree when the box comes back. Records from before stay until their 12 months are over, unless you write to have them deleted.'),
  h('p', null, (others ? 'Disagree does not stop Microsoft Clarity, PostHog and Google Analytics, which are described under Counting visits. ' : roads ? 'Trunkline\'s front page also has counters from Microsoft Clarity, PostHog and Google Analytics, which Disagree does not stop there. They are not on this page. ' : '') + 'With Do Not Track or Global Privacy Control on, nothing is sent' + (others ? ' to any of them' : '') + ', and the box does not appear.')];
return { logged };
})();
const $privacy = (() => {
const { h } = $dom; const { logged } = $logged;
const TRACKER = typeof true !== 'undefined' && true, b = t => h('b', null, t), out = (href, text) => h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, text), site = address => new URL(address).host;
function roadPrivacy(services) {
  return [h('p', null, 'The road map runs in your browser. It has no accounts and saves no places, no searches and no trips. Close the page and they are gone.'),
    h('h3', null, 'Your exact position'), h('ul', null, h('li', null, 'The page asks your browser for it only after you press Find me, Start, or Get directions with From left empty. You can say no and type where you start.'), h('li', null, 'It is used on your device, to put you on the map and to follow the route. It is never logged, and nobody who runs Trunkline can see it.'), h('li', null, 'It leaves your device in one case: as the start of a route you ask for. If you leave the route while you drive, it is sent again to find a new way.'), h('li', null, 'Your browser may ask its own maker, such as Google, Apple or Microsoft, to work out where you are. Its settings say more.'), h('li', null, 'Press Find me again to switch it off.')),
    h('h3', null, 'Who gets what'), h('ul', null, h('li', null, b('The map: '), 'VersaTiles gets a request for each piece of map you look at, so it can tell which area that is.', ' ', out('https://versatiles.org/privacy/', 'VersaTiles privacy')), h('li', null, b('Finding places: '), 'VersaTiles gets the words you search for, and roughly the area on your map or around the other end of your trip, to about 10 kilometres. It says it does not write down the words.'), h('li', null, b('Directions: '), 'FOSSGIS, a German association, gets the exact start and end of each route, and keeps requests in a log.', ' ', out('https://routing.openstreetmap.de/about.html', 'About the directions service')), h('li', null, 'Both see your internet address, as any website does, and that the request came from Trunkline. They get no name and nothing about your GitHub account. Their addresses are ', [services.tiles, services.search, services.routes].map(site).join(', '), '.'), h('li', null, 'GitHub hosts this page, so it sees your internet address too.')),
    h('h3', null, 'The voice'), h('p', null, 'Directions are spoken only by voices that are on your own device, so street names are not sent anywhere to be read out.'),
    h('h3', null, 'Counting visits'), h('p', null, 'Microsoft Clarity, PostHog and Google Analytics, which count visits on Trunkline\'s front page, are not on this page.', TRACKER ? ' Only the counter below is.' : ' No visits are counted here.'), ...(TRACKER ? [h('h3', null, 'The visit counter Trunkline runs itself'), ...logged(false, true)] : [])];
}
return { roadPrivacy };
})();

const { h, fill, $, VERSION } = $dom;
const { ahead, apart, drivesLeft, far, farWords, goesTo, isNight, lasts, makeRoute, number, onRoute, placeOf, pointAt, pointOf, road, towards, turnBetween, usesMiles, words } = $route;
const { Map2, Mark } = $flat;
const { driven, pictures, roadStyle } = $style;
const { car, compass, drums, icon, laneSigns, pin, speedometer, stepSign } = $parts;
const { roadPrivacy } = $privacy;
const SERVICES = {"tiles":"https://tiles.versatiles.org","search":"https://geocode.versatiles.org","routes":"https://routing.openstreetmap.de/routed-car"}, HERE = new URL('./', import.meta.url).href, calm = matchMedia('(prefers-reduced-motion: reduce)'), small = matchMedia('(max-width: 960px)');
const me = { on: false, watch: 0, fix: null, way: null, speed: null };
const trip = { from: null, to: null, route: null, along: 0, mode: 'idle', lost: 0, asked: 0, wait: 20000, told: new Map(), offered: null };
let map, Marker = maplibre.Marker, night = false, ownLight = false, miles = usesMiles(navigator.language), talk = true, follow = false, northUp = true, touched = 0, glide = null, zoom = 16.5;
const lcd = (one, two = '') => { $('lcd-1').textContent = one; $('lcd-2').textContent = two; };
const trouble = text => { $('trouble').textContent = text || ''; $('trouble').hidden = !text; if (text) lcd('Not yet', text); };
const driving = () => trip.mode === 'drive' || trip.mode === 'demo';
class Trouble extends Error { }
async function ask(url, who) {
  let res; try { res = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(20000) }); } catch { throw new Trouble(navigator.onLine === false ? 'There is no internet connection right now.' : `The ${who} did not answer. Try again in a moment.`); }
  if (res.status === 429) throw new Trouble(`The ${who} is busy. Wait a minute and try again.`);
  const j = await res.json().catch(() => null); if (!j) throw new Trouble(`The ${who} is not working right now. Try again later.`); return j;
}
async function search(text, near) {
  const own = pointOf(text); if (own) return [own];
  const q = new URLSearchParams({ q: text, limit: '6', lang: 'en' }), c = near ? { lng: near[0], lat: near[1] } : map?.getZoom() > 7 ? map.getCenter() : null; if (c) { q.set('lat', c.lat.toFixed(1)); q.set('lon', c.lng.toFixed(1)); q.set('zoom', '9'); }
  const j = await ask(`${SERVICES.search}/api?${q}`, 'place search'); return (j.features || []).filter(f => f.geometry?.type === 'Point').map(placeOf);
}
let last = 0;
async function directions(from, to, way = null) {
  const gap = last + 1100 - Date.now(); last = Date.now() + Math.max(0, gap); if (gap > 0) await new Promise(k => setTimeout(k, gap));
  const url = `${SERVICES.routes}/route/v1/driving/${[from, to].map(p => p.map(x => x.toFixed(6)).join(',')).join(';')}?steps=true&geometries=geojson&overview=false`, j = await ask(way === null ? url : `${url}&bearings=${Math.round(way)},70;`, 'directions service');
  if (way !== null && j.code !== 'Ok') return directions(from, to);
  if (j.code === 'NoRoute') throw new Trouble('There is no road between those two places.'); if (j.code === 'NoSegment') throw new Trouble('One of those places is too far from any road.');
  if (j.code !== 'Ok' || !j.routes?.length) throw new Trouble('The directions service could not find a way. Try another place nearby.');
  return makeRoute(j.routes[0], drivesLeft(trip.to?.country || trip.from?.country, Intl.DateTimeFormat().resolvedOptions().timeZone));
}
function firstView() {
  const zone = (Intl.DateTimeFormat().resolvedOptions().timeZone || '').split('/'), PLACES = { Australia: [134, -27, 3.4], Europe: [10, 50, 3.8], America: [-96, 38, 3.2], Asia: [95, 28, 2.8], Africa: [19, 3, 2.8], Pacific: [173, -41, 4.4], Indian: [73, -5, 3], Atlantic: [-20, 40, 2.6], Antarctica: [140, -40, 2.4] }, [x, y, z] = PLACES[zone[0]] || [10, 25, 1.6];
  return { center: [x, y], zoom: small.matches ? z - .8 : z };
}
const pins = {}; let puck = null, rose, dial, counter;
function dress() {
  const pics = pictures(night); for (const [name, [img, more]] of Object.entries(pics)) if (!map.hasImage(name)) map.addImage(name, img, more);
  if (trip.route) { drawRoute(); paintDriven(); } drawRough();
}
function drawRoute() { map.getSource('route')?.setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: trip.route ? trip.route.line : [] } }); }
const paintDriven = () => { if (map.getLayer('route')) map.setPaintProperty('route', 'line-gradient', driven(trip.route && driving() ? trip.along / trip.route.length : 0, night)); };
function drawRough() {
  const f = me.fix, r = f && me.on && f.near > 25 && trip.mode !== 'demo' ? f.near : 0, k = r / 111195, ring = Array.from({ length: 49 }, (_, i) => { const a = i / 24 * Math.PI; return f ? [f.p[0] + k * Math.sin(a) / Math.cos(f.p[1] * Math.PI / 180), f.p[1] + k * Math.cos(a)] : [0, 0]; });
  map.getSource('me')?.setData(r ? { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } } : { type: 'FeatureCollection', features: [] });
}
function setPin(which, p) { pins[which]?.remove(); delete pins[which]; if (p) pins[which] = new Marker({ element: h('div', { class: 'stuck' }, pin(which === 'to' ? 'red' : 'green')), anchor: 'bottom', offset: [0, 3] }).setLngLat(p).addTo(map); }
function light(on) { if (night === on) return; night = on; document.body.classList.toggle('night', on); $('night').setAttribute('aria-pressed', String(on)); map?.setStyle(roadStyle(on, SERVICES, HERE + 'fonts/'), { diff: false }); }
function lightByItself() { if (ownLight || !map) return; const c = me.fix && me.on ? me.fix.p : map.getZoom() > 5 ? map.getCenter().toArray() : null; if (c) light(isNight(c)); }
const room = () => { const b = $('map').clientHeight; return northUp ? { top: 0, bottom: 0, left: 0, right: 0 } : { top: Math.round(b * .42), bottom: 0, left: 0, right: 0 }; };
const wantZoom = () => { const v = (me.speed ?? 8) * 3.6, away = trip.route ? ahead(trip.route, trip.along).away : 999, z = v < 45 ? 17 : v < 75 ? 16.3 : v < 95 ? 15.6 : 15; return (away < 260 ? Math.max(z, 16.9) : z) + bias; };
function glideTo(next, ms) { const now = shown(); glide = { a: now || next, b: next, at: performance.now(), ms: calm.matches ? 0 : ms }; if (!ticking) { ticking = true; requestAnimationFrame(tick); } }
function shown() {
  if (!glide) return null; const { a, b, at, ms } = glide, k = ms ? Math.min(1, (performance.now() - at) / ms) : 1;
  if (b.along !== undefined && a.along !== undefined && b.route === a.route) { const along = a.along + (b.along - a.along) * k, q = pointAt(b.route, along), look = pointAt(b.route, Math.min(b.route.length, along + 12)); return { ...b, along, p: q.p, way: look.way }; }
  return { ...b, along: b.along, p: [a.p[0] + (b.p[0] - a.p[0]) * k, a.p[1] + (b.p[1] - a.p[1]) * k], way: a.way + turnBetween(a.way, b.way) * k };
}
let ticking = false, eye = 0, nose = null, held = false, bias = 0;
function tick() {
  const s = shown(); if (!s || !(me.on || trip.mode === 'demo')) { ticking = false; return; }
  puck ||= new Marker({ element: h('div', { class: 'puck' }, car()), rotationAlignment: 'map', pitchAlignment: 'map' }).setLngLat(s.p).addTo(map);
  nose = nose === null || calm.matches ? s.way : nose + turnBetween(nose, s.way) * .16; puck.setLngLat(s.p).setRotation(nose);
  if (follow) {
    zoom += (wantZoom() - zoom) * .03; eye += turnBetween(eye, s.way) * .07; const target = driving() ? { zoom, pitch: northUp ? 0 : 52, bearing: northUp ? 0 : eye } : {};
    if (!easing && !held) map.jumpTo({ center: s.p, ...target, padding: driving() ? room() : { top: 0, bottom: 0, left: 0, right: 0 } });
  } else if (driving() && !follow && Date.now() - touched > 15000) look();
  if (performance.now() - glide.at > glide.ms + 4000 && !driving()) { ticking = false; return; } requestAnimationFrame(tick);
}
let easing = 0;
function look() {
  const s = shown(); if (!s) return; follow = true; $('again').hidden = true; clearTimeout(easing); eye = s.way; zoom = driving() ? wantZoom() : Math.max(map.getZoom(), 15.5);
  const ms = calm.matches ? 0 : 900; easing = setTimeout(() => { easing = 0; }, ms + 30); map.easeTo({ center: s.p, zoom, pitch: driving() && !northUp ? 52 : 0, bearing: driving() && !northUp ? s.way : 0, padding: driving() ? room() : { top: 0, bottom: 0, left: 0, right: 0 }, duration: ms });
  if (!ticking) { ticking = true; requestAnimationFrame(tick); }
}
function letGo() { touched = Date.now(); if (!follow) return; follow = false; clearTimeout(easing); easing = 0; if (me.on || driving()) $('again').hidden = false; }
function findMe(on, quiet = false) {
  if (!on) { navigator.geolocation?.clearWatch(me.watch); Object.assign(me, { on: false, watch: 0, fix: null, way: null, speed: null }); puck?.remove(); puck = null; glide = null; follow = false; $('again').hidden = true; $('find').setAttribute('aria-pressed', 'false'); drawRough(); dial.set(null); return Promise.resolve(null); }
  if (me.on && me.fix) { if (!quiet) look(); return Promise.resolve(me.fix); }
  if (!navigator.geolocation) return Promise.reject(new Trouble('This browser cannot tell where you are. Type where you start instead.'));
  lcd('Finding you', 'Your browser may ask you first');
  return new Promise((done, fail) => {
    let first = true; navigator.geolocation.clearWatch(me.watch);
    me.watch = navigator.geolocation.watchPosition(pos => { me.on = true; $('find').setAttribute('aria-pressed', 'true'); moved(pos); if (first) { first = false; if (!quiet) { look(); if (!driving()) lcd('Here you are', me.fix.near > 60 ? `Within about ${farWords(me.fix.near, miles)}` : 'Choose where to go'); } done(me.fix); } }, err => {
      if (!first) { if (trip.mode === 'drive' && Date.now() - me.fix.t > 12000) lcd('Position lost', 'Waiting for a signal'); return; }
      findMe(false); fail(new Trouble(err.code === 1 ? 'Your browser did not share your position. The map still works: type where you start.' : 'Your position could not be found. Try outside or near a window, or type where you start.'));
    }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 25000 });
  });
}
function moved({ coords: c, timestamp: t }) {
  const p = [c.longitude, c.latitude]; if (trip.mode === 'demo') { me.fix = { p, t, near: c.accuracy }; return; }
  const was = me.fix, d = was ? apart(was.p, p) : 0, dt = was ? Math.max(.2, (t - was.t) / 1000) : 1;
  me.speed = Number.isFinite(c.speed) && c.speed !== null ? c.speed : was && c.accuracy < 60 && dt < 10 ? d / dt : null;
  if (Number.isFinite(c.heading) && c.heading !== null && (me.speed ?? 0) > .8) me.way = c.heading; else if (was && d > Math.max(6, c.accuracy * .4)) me.way = towards(was.p, p);
  me.fix = { p, t, near: c.accuracy }; const fresh = (me.speed ?? 0) < .6 ? 0 : me.speed; dial.set(me.speed === null ? null : fresh * (miles ? 2.23694 : 3.6)); drawRough();
  if (trip.mode === 'drive') return onTheWay(p, Math.min(1500, dt * 1000)); glideTo({ p, way: me.way ?? 0 }, Math.min(1500, dt * 1000));
}
function onTheWay(p, ms) {
  const { route } = trip, r = onRoute(route, p, trip.along), wide = Math.max(35, Math.min(80, (me.fix?.near ?? 0) * 1.3));
  if (r.off <= wide) { trip.lost = 0; if (r.along > trip.along - 40) trip.along = r.along; glideTo({ p: pointAt(route, trip.along).p, along: trip.along, route, way: me.way ?? pointAt(route, trip.along).way }, ms); return progress(); }
  trip.lost++; glideTo({ p, way: me.way ?? glide?.b.way ?? 0 }, ms); if (trip.lost < 3) return; $('gantry').hidden = true; if (!trip.busy) lcd('Off the route', 'New directions in a moment'); if ((me.speed ?? 0) > 1) again(p);
}
async function again(p) {
  if (trip.busy || Date.now() - trip.asked < trip.wait) return; trip.busy = true; trip.asked = Date.now(); trip.wait = Math.min(120000, trip.wait * 1.5); lcd('Another way', 'Working it out from here');
  try { const route = await directions(p, trip.to.p, me.way); if (trip.mode === 'drive') { useRoute(route); trip.along = onRoute(route, me.fix.p).along; trip.lost = 0; progress(); } } catch (e) { lcd('No new directions yet', e instanceof Trouble ? e.message : ''); } finally { trip.busy = false; }
}
function progress() {
  const { route, along } = trip, a = ahead(route, along), s = a.step, [n, u] = far(a.away, miles), num = number(s), to = goesTo(s);
  if (a.left < 25 && (trip.mode === 'demo' || (me.speed ?? 0) < 14)) return arrived();
  fill($('turn-arrow'), stepSign(s)); $('turn-far').replaceChildren(n, h('small', null, u));
  fill($('turn-road'), num && s.name ? h('b', { class: 'shield' }, num) : null, s.type === 'arrive' ? trip.to.name : (/ramp|fork/.test(s.type) && to) || road(s) || to || words(s));
  const lanes = a.away < 700 ? laneSigns(s.lanes, s.side) : []; fill($('lanes'), lanes); $('lanes').hidden = !lanes.length;
  const soon = a.then && a.thenAway < 220 && s.type !== 'arrive'; $('then').hidden = !soon; if (soon) fill($('then-arrow'), stepSign(a.then)); $('gantry').hidden = false;
  counter.set(a.left / (miles ? 1609.344 : 1000), miles ? 'miles' : 'kilometres'); lcd(`Arrive ${new Date(Date.now() + a.time * 1000).toLocaleTimeString(navigator.language, { hour: 'numeric', minute: '2-digit' })}`, trip.mode === 'demo' ? `${lasts(a.time)}, demo at 4 times the speed` : `${lasts(a.time)} to go`); paintDriven();
  for (const [i, li] of [...$('turns').children].entries()) { li.classList.toggle('now', i === a.next); li.classList.toggle('past', i < a.now); }
  if (a.next !== trip.shown) { trip.shown = a.next; const li = $('turns').children[a.next]; if (li && !small.matches) $('turns').parentNode.parentNode.scrollTo?.({ top: li.offsetTop - 160, behavior: calm.matches ? 'auto' : 'smooth' }); }
  tellNext(a);
}
function tellNext(a) {
  const v = Math.max(5, trip.mode === 'demo' ? trip.pace : me.speed ?? 8), said = trip.told.get(a.next) || 0, text = words(a.step), soon = a.then && a.thenAway < 160 && a.step.type !== 'arrive' ? `, then ${words(a.then)[0].toLowerCase()}${words(a.then).slice(1)}` : '', near = Math.max(45, v * 7), early = Math.max(300, v * 32), told = n => trip.told.set(a.next, n);
  if (said < 3 && a.away <= near) { told(3); if (a.step.type !== 'arrive') speak(text + soon); } else if (said < 2 && a.away <= early && a.away > near * 1.8) { told(2); speak(`In ${farWords(a.away, miles)}, ${text[0].toLowerCase()}${text.slice(1)}${soon}`); } else if (!said && a.away > Math.max(2500, early * 2)) { told(1); speak(`Go on for ${farWords(a.away, miles)}`); }
}
const voice = () => { const all = (window.speechSynthesis?.getVoices() || []).filter(v => v.localService && /^en/i.test(v.lang)); return all.find(v => v.lang.replace('_', '-') === navigator.language) || all.find(v => v.default) || all[0] || null; };
function speak(text) { if (!talk || !window.speechSynthesis) return; const v = voice(); if (!v) return; const u = new SpeechSynthesisUtterance(text); u.voice = v; u.lang = v.lang; if (trip.mode === 'demo') speechSynthesis.cancel(); speechSynthesis.speak(u); }
function useRoute(route) { Object.assign(trip, { route, along: 0, told: new Map(), shown: -1, lost: 0 }); drawRoute(); listTurns(); }
function listTurns() {
  const { route } = trip, [n, u] = far(route.length, miles);
  fill($('total'), h('strong', null, `${n} ${u}`), h('strong', null, lasts(route.time)), h('span', null, `to ${trip.to.name}`));
  fill($('turns'), route.steps.map((s, i) => { const d = far(s.length, miles), num = number(s); return h('li', null, h('button', { type: 'button', onclick: () => { if (driving()) return; letGo(); map.easeTo({ center: s.place, zoom: 16.4, pitch: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: calm.matches ? 0 : 900 }); if (small.matches) board(false); } }, h('span', { class: 'turn-pic' }, stepSign(s)), h('span', { class: 'turn-text' }, words(s), num && s.name && i < route.steps.length - 1 ? h('b', { class: 'plate' }, num) : null), h('span', { class: 'turn-far' }, i < route.steps.length - 1 ? d.join(' ') : ''))); }));
}
const sumUp = () => lcd(`${far(trip.route.length, miles).join(' ')}, ${lasts(trip.route.time)}`, `to ${trip.to.name}`);
const phase = mode => {
  trip.mode = mode; const run = driving(); document.body.classList.toggle('driving', run); $('way').hidden = !trip.route; $('gantry').hidden = !run; key($('go'), run ? 'stop' : 'go', run ? 'Stop' : 'Start'); $('go').disabled = !run && !trip.route; $('go').className = run ? 'key stop' : 'key go'; key($('trip'), 'trip', trip.route ? 'Directions' : 'Where to?'); $('counter-unit').textContent = `${miles ? 'miles' : 'km'} to go`;
  if (!run) counter.set(trip.route ? trip.route.length / (miles ? 1609.344 : 1000) : 0, miles ? 'miles' : 'kilometres');
};
const key = (el, pic, text) => el.replaceChildren(icon(pic), h('span', null, text));
const board = open => { document.body.classList.toggle('board-open', open); if (small.matches) $('board').inert = !open; };
async function resolve(which) {
  const field = $(which), text = field.value.trim(); if (which === 'from' && !text) { const f = await findMe(true, true); return { name: 'My position', where: '', p: f.p, mine: true }; }
  if (!text) throw new Trouble('Type where you want to go first.'); if (trip[which] && trip[which].name === text) return trip[which];
  lcd('Looking', text); const other = trip[which === 'to' ? 'from' : 'to'], all = await search(text, other && !other.mine ? other.p : null); if (!all.length) throw new Trouble(`No place called "${text}" was found. Check the spelling, or add the town.`);
  if (all.length === 1) return choose(which, all[0]); return new Promise(done => offer(which, all, done));
}
function choose(which, place) { trip[which] = place; $(which).value = place.name; $('found').hidden = true; return place; }
function offer(which, all, done) {
  trip.offered?.(null); trip.offered = done; lcd('Which one?', `${all.length} places found`);
  fill($('found'), h('li', { class: 'found-head' }, which === 'to' ? 'Which one do you want to go to?' : 'Which one do you start from?'), all.map(x => h('li', null, h('button', { type: 'button', onclick: () => { trip.offered = null; done(choose(which, x)); } }, h('strong', null, x.name), h('span', null, x.where))))); $('found').hidden = false; $('way').hidden = true; board(true); $('found').querySelector('button').focus({ preventScroll: true });
}
let turn = 0;
async function plan() {
  const own = ++turn; if (driving()) stop(); trouble(''); $('plan').disabled = true;
  try {
    const to = await resolve('to'); if (!to || own !== turn) return; const from = await resolve('from'); if (!from || own !== turn) return; Object.assign(trip, { from, to });
    lcd('Finding the way', `to ${to.name}`); const route = await directions(from.p, to.p); if (own !== turn) return;
    useRoute(route); phase('plan'); setPin('to', to.p); setPin('from', from.mine ? null : from.p); follow = false; paintDriven(); whole(); sumUp(); board(false);
    const line = route.line, say = (does, s, p, place) => { const gap = apart(p, place.p), r = road(s); return gap > 100 ? `The route ${does}${r ? ` on ${r},` : ''} about ${farWords(gap, miles)} from ${place.mine ? 'you' : place.name}.` : ''; };
    const note = [say('starts', route.steps[0], line[0], from), say('ends', route.steps[route.steps.length - 1], line[line.length - 1], to)].filter(Boolean).join(' '); $('trouble').textContent = note; $('trouble').hidden = !note;
  } catch (e) { if (own === turn) { trouble(e instanceof Trouble ? e.message : 'That did not work. Try again.'); if (!(e instanceof Trouble)) console.error(e); board(true); } } finally { if (own === turn) $('plan').disabled = false; }
}
function whole() { map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 }); const b = new maplibre.LngLatBounds(); for (const p of trip.route.line) b.extend(p); map.fitBounds(b, { padding: { top: 84, bottom: 48, left: 56, right: 84 }, pitch: 0, bearing: 0, maxZoom: 16.5, duration: calm.matches ? 0 : 1100 }); }
let lock = null, timer = 0;
async function awake() { try { if (driving() && !lock && document.visibilityState === 'visible') { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } } catch { } }
async function drive() {
  if (!trip.route) return; trouble(''); if (talk) window.speechSynthesis?.speak(new SpeechSynthesisUtterance(''));   // iPhones only let a page speak later if it spoke at a press
  try { await findMe(true, true); } catch (e) { trouble(e.message); board(true); return; }
  const r = onRoute(trip.route, me.fix.p); if (r.off > 60) { lcd('Finding the way', 'from where you are'); try { useRoute(await directions(me.fix.p, trip.to.p, null)); } catch (e) { trouble(e.message); board(true); return; } }
  trip.along = onRoute(trip.route, me.fix.p).along; begin('drive'); onTheWay(me.fix.p, 0); look();
}
function begin(mode) { northUp = false; bias = 0; nose = null; trip.wait = 20000; trip.asked = 0; glide = null; phase(mode); setPin('from', null); board(false); speak(mode === 'demo' ? 'This is a demo.' : 'Follow the road signs.'); awake(); }
function demo() {
  if (!trip.route) return; trip.along = 0; begin('demo'); const go = () => {
    const a = ahead(trip.route, trip.along), s = trip.route.steps[a.now], v = Math.max(3, Math.min(36, s.time > 0 ? s.length / s.time : 8)); trip.pace = v * 4; me.speed = v; dial.set(v * (miles ? 2.23694 : 3.6)); trip.along = Math.min(trip.route.length, trip.along + v * 4); glideTo({ p: pointAt(trip.route, trip.along).p, along: trip.along, route: trip.route, way: glide?.b.way ?? pointAt(trip.route, 0).way }, 1000); progress();
  };
  glide = { a: null, b: { p: trip.route.line[0], along: 0, route: trip.route, way: pointAt(trip.route, 0).way }, at: performance.now(), ms: 0 }; glide.a = glide.b; look(); go(); timer = setInterval(go, 1000);
}
function stop(text = 'Stopped', far = true) {
  clearInterval(timer); timer = 0; const was = trip.mode; window.speechSynthesis?.cancel(); lock?.release().catch(() => { }); phase('plan'); paintDriven(); northUp = true; follow = false; $('again').hidden = true;
  if (was === 'demo') { if (!me.on) { puck?.remove(); puck = null; dial.set(null); } glide = null; me.speed = null; }
  setPin('from', trip.from.mine ? null : trip.from.p); if (far) whole(); else map.easeTo({ pitch: 0, bearing: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: calm.matches ? 0 : 900 }); lcd(text, trip.to.name); for (const li of $('turns').children) li.className = '';
}
function arrived() { const end = trip.route.steps[trip.route.steps.length - 1]; stop('You have arrived', false); counter.set(0, miles ? 'miles' : 'kilometres'); speak(words(end)); }
function wire() {
  dial = speedometer(miles); $('dial').replaceChildren(dial.el); counter = drums(5); $('counter').replaceChildren(counter.el); rose = compass(); $('rose').append(rose.el); fill($('swap'), icon('swap')); $('again').prepend(icon('back'));
  key($('find'), 'find', 'Find me'); key($('voice'), 'voice', 'Voice'); key($('night'), 'night', 'Night'); phase('idle'); if (small.matches) $('board').inert = true;
  $('trip').onclick = () => { if (small.matches) { board(!document.body.classList.contains('board-open')); if (!trip.route) $('to').focus(); } else $('to').focus(); }; $('shut').onclick = () => { board(false); $('trip').focus(); }; small.addEventListener('change', () => { $('board').inert = small.matches && !document.body.classList.contains('board-open'); });
  $('find').onclick = () => { trouble(''); if (me.on && (follow || driving())) { if (!driving()) { findMe(false); lcd('Ready', 'Your position is off'); } else look(); } else findMe(true).catch(e => trouble(e.message)); };
  $('voice').onclick = () => { talk = !talk; $('voice').setAttribute('aria-pressed', String(talk)); if (!talk) return window.speechSynthesis?.cancel(); if (voice()) speak('Voice on.'); else lcd('No voice here', 'This device has none of its own in English'); }; $('night').onclick = () => { ownLight = true; light(!night); };
  $('go').onclick = () => { if (driving()) stop(); else drive(); }; $('start').onclick = drive; $('demo').onclick = demo; $('again').onclick = look;
  $('rose').onclick = () => { if (driving()) { northUp = !northUp; $('rose').setAttribute('aria-label', northUp ? 'Turn the way you drive up' : 'Turn north up'); look(); } else map.easeTo({ bearing: 0, pitch: 0, duration: calm.matches ? 0 : 500 }); };
  for (const [id, by] of [['closer', 1], ['further', -1]]) $(id).onclick = () => { if (follow && driving()) { bias = Math.max(-4, Math.min(2.5, bias + by)); return; } map.easeTo({ zoom: map.getZoom() + by, duration: calm.matches ? 0 : 260 }); };
  $('form').onsubmit = e => { e.preventDefault(); plan(); }; for (const f of ['from', 'to']) $(f).oninput = () => { trip.offered?.(null); trip.offered = null; $('found').hidden = true; if (trip[f] && trip[f].name !== $(f).value.trim()) trip[f] = null; };
  $('swap').onclick = () => { const a = $('from').value, b = trip.from; $('from').value = $('to').value; $('to').value = a; trip.from = trip.to; trip.to = b?.mine ? null : b; $('found').hidden = true; };
  for (const r of document.querySelectorAll('input[name=units]')) { r.checked = (r.value === 'mi') === miles; r.onchange = () => { miles = r.value === 'mi'; dial = speedometer(miles); $('dial').replaceChildren(dial.el); if (trip.route) { listTurns(); trip.shown = -1; if (!driving()) sumUp(); } phase(trip.mode); if (driving()) progress(); }; }
  document.addEventListener('visibilitychange', awake); window.speechSynthesis?.getVoices(); fill($('papers-body'), roadPrivacy(SERVICES)); $('privacy').onclick = () => outer.privacy(() => $('privacy').focus());
  fill($('credit'), link('https://www.openstreetmap.org/copyright', '\u00a9 OpenStreetMap contributors'), ' ', link('https://versatiles.org/', 'VersaTiles'), ' ', link('https://routing.openstreetmap.de/about.html', 'Directions: FOSSGIS'), ' ', link('https://www.openstreetmap.org/fixthemap', 'Fix the map'));
  $('serial').textContent = $('version').textContent = VERSION;
}
const link = (href, text) => h('a', { href, target: '_blank', rel: 'noopener' }, text);
function open() {
  try { map = new maplibre.Map({ container: 'map', style: roadStyle(false, SERVICES, HERE + 'fonts/'), ...firstView(), attributionControl: false, maxPitch: 60, minZoom: 1.2, maxZoom: 19.5, dragRotate: true, fadeDuration: calm.matches ? 0 : 200, locale: { 'Map.Title': 'Road map' } }); } catch (e) {
    console.warn(e); $('map').replaceChildren(); document.body.classList.add('flat'); Marker = Mark; map = new Map2({ container: 'map', ...firstView(), tiles: SERVICES.tiles }); northUp = true;
  }
  map.setMissingStyleImageResolver(id => { const p = pictures(night)[id]; if (p && !map.hasImage(id)) map.addImage(id, p[0], p[1]); }); map.on('style.load', dress); map.on('rotate', () => rose.set(map.getBearing())); map.on('moveend', () => { if (!driving()) lightByItself(); }); setInterval(lightByItself, 240000);
  for (const e of ['dragstart', 'wheel', 'rotatestart', 'pitchstart', 'zoomstart']) map.on(e, x => { if (x.originalEvent) letGo(); });
  let bad = 0; map.on('error', e => { if (/tile|fetch|load/i.test(String(e.error?.message)) && Date.now() - bad > 30000) { bad = Date.now(); if (!driving()) lcd('Part of the map is missing', navigator.onLine === false ? 'There is no internet connection' : 'The map service did not answer'); } });
  let hold = 0; const here = at => { if (driving()) return; const p = map.unproject(at), place = { name: `${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}`, where: 'A point on the map', p: [p.lng, p.lat] }; choose('to', place); setPin('to', place.p); trip.route = null; drawRoute(); phase('idle'); lcd('Go here?', 'Press Get directions'); trouble(''); board(true); };
  map.on('contextmenu', e => here(e.point)); map.on('mousedown', () => { held = true; }); addEventListener('mouseup', () => { held = false; }); map.on('touchstart', e => { held = true; clearTimeout(hold); if (e.points.length === 1) hold = setTimeout(() => here(e.point), 650); }); for (const e of ['touchend', 'touchcancel']) map.on(e, () => { held = false; }); for (const e of ['touchmove', 'touchend', 'touchcancel', 'movestart']) map.on(e, () => clearTimeout(hold));
}
document.fonts?.load('800 15px "Overpass Sign"').catch(() => { }).finally(() => { wire(); open(); });
