/** Paints the signs. They are made to look like real ones: sheet metal, enamel, rivets, a little weather. Names and words are only ever drawn as text. */
import { TYPES } from '../../core/langs.js';
import { METRES } from './roads.js';
import { factsOf, sentence, size, many } from './facts.js';

export const ROADFACE = '"Helvetica Neue", Arial, "Liberation Sans", sans-serif', SERIF = 'Georgia, "Times New Roman", serif';
const luck = s => { const v = Math.sin(s * 91.7) * 47453.5; return v - Math.floor(v); };
/** The largest size at which a text fits a width, and the text cut short if even the smallest is too wide. */
export function fit(x, text, width, big, low, style, face = ROADFACE) { let s = big; for (; s > low; s -= Math.max(1, s * 0.06)) { x.font = `${style} ${s}px ${face}`; if (x.measureText(text).width <= width) return [text, s]; } s = low; x.font = `${style} ${s}px ${face}`; let t = text; while (t.length > 2 && x.measureText(t + '…').width > width) t = t.slice(0, -1); return [t === text ? t : t.trimEnd() + '…', s]; }
/** Words set in lines no wider than `width`. A word longer than a line is broken. */
export function wrap(x, text, width) { const out = []; let line = ''; for (let w of text.split(' ')) { while (x.measureText(w).width > width) { let n = w.length - 1; while (n > 1 && x.measureText(w.slice(0, n)).width > width) n--; if (line) { out.push(line); line = ''; } out.push(w.slice(0, n)); w = w.slice(n); } const t = line ? `${line} ${w}` : w; if (x.measureText(t).width > width) { out.push(line); line = w; } else line = t; } if (line) out.push(line); return out; }
function rivet(x, a, b, r) { const g = x.createRadialGradient(a - r * 0.35, b - r * 0.4, r * 0.1, a, b, r); g.addColorStop(0, '#fbfcfc'); g.addColorStop(0.55, '#a9b0b4'); g.addColorStop(1, '#5d666c'); x.fillStyle = 'rgba(0,0,0,.35)'; x.beginPath(); x.arc(a + r * 0.18, b + r * 0.28, r * 1.05, 0, 7); x.fill(); x.fillStyle = g; x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); }
/** Rain streaks, dust along the foot and a soft shine from the sky. */
function weather(x, w, h, k = 1) { for (let i = 0; i < 26; i++) { const a = luck(i + 1) * w, l = h * (0.12 + luck(i + 40) * 0.5), g = x.createLinearGradient(0, 0, 0, l); g.addColorStop(0, `rgba(60,50,30,${0.10 * k})`); g.addColorStop(1, 'rgba(60,50,30,0)'); x.fillStyle = g; x.fillRect(a, 0, 1 + luck(i + 80) * 5, l); } let g = x.createLinearGradient(0, h * 0.8, 0, h); g.addColorStop(0, 'rgba(70,55,30,0)'); g.addColorStop(1, `rgba(70,55,30,${0.18 * k})`); x.fillStyle = g; x.fillRect(0, h * 0.8, w, h * 0.2); g = x.createLinearGradient(0, 0, w * 0.4, h); g.addColorStop(0, 'rgba(255,255,255,.20)'); g.addColorStop(0.45, 'rgba(255,255,255,.03)'); g.addColorStop(0.5, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, w, h); }
/** A road sign's plate: enamel, a white border and bolts. */
function plate(x, w, h, a, b, { edge = '#f6f7f3', r = 22, line = 9, inset = 9 } = {}) { x.fillStyle = '#7d868b'; x.beginPath(); x.roundRect(0, 0, w, h, r + 4); x.fill(); const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, a); g.addColorStop(1, b); x.fillStyle = g; x.beginPath(); x.roundRect(3, 3, w - 6, h - 6, r); x.fill(); x.strokeStyle = edge; x.lineWidth = line; x.beginPath(); x.roundRect(inset + line / 2, inset + line / 2, w - inset * 2 - line, h - inset * 2 - line, r * 0.75); x.stroke(); }
const middle = (x, t, a, b) => { x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t, a, b); };
export function lock(x, a, b, s, color) { x.save(); x.translate(a, b); x.scale(s / 20, s / 20); x.strokeStyle = color; x.lineWidth = 3; x.beginPath(); x.arc(10, 8, 5, Math.PI, 0); x.moveTo(5, 8); x.lineTo(5, 11); x.moveTo(15, 8); x.lineTo(15, 11); x.stroke(); x.fillStyle = color; x.beginPath(); x.roundRect(2, 10, 16, 10, 2); x.fill(); x.restore(); }

const paint = {
  /** The big board beside each project: its name, what it does and what it is made of. 1000 by 500. */
  project(x, s, roads) {
    const f = factsOf(roads, s.isl), W = 1000, H = 500; x.fillStyle = '#6e5536'; x.fillRect(0, 0, W, H); for (let i = 0; i < 60; i++) { x.fillStyle = `rgba(${i % 2 ? '40,25,10' : '190,150,100'},.10)`; x.fillRect(0, luck(i) * H, W, 1 + luck(i + 9) * 5); }
    const g = x.createLinearGradient(0, 14, 0, H - 14); g.addColorStop(0, '#fbf6e6'); g.addColorStop(1, '#ebe1c6'); x.fillStyle = 'rgba(0,0,0,.45)'; x.fillRect(17, 19, W - 30, H - 32); x.fillStyle = g; x.fillRect(14, 14, W - 28, H - 28);
    const head = x.createLinearGradient(0, 14, 0, 142); head.addColorStop(0, '#2f8a55'); head.addColorStop(0.5, '#1d7142'); head.addColorStop(1, '#125a32'); x.fillStyle = head; x.fillRect(14, 14, W - 28, 128); x.fillStyle = 'rgba(255,255,255,.35)'; x.fillRect(14, 14, W - 28, 2); x.fillStyle = '#d9a63a'; x.fillRect(14, 142, W - 28, 6);
    const room = f.secret ? 860 : 920; if (f.secret) lock(x, 44, 42, 62, '#f4e7bd'); const [name, big] = fit(x, f.name, room, 100, 46, 'bold'); x.textAlign = 'left'; x.textBaseline = 'middle'; x.fillStyle = 'rgba(0,30,12,.6)'; x.fillText(name, (f.secret ? 122 : 42) + 3, 82); x.fillStyle = '#fffdf3'; x.fillText(name, f.secret ? 122 : 42, 79); void big;
    const words = sentence(f), top = 164, room2 = f.files ? 200 : 290; let z = 62, lines; for (; z > 25; z -= 2) { x.font = `${z}px ${ROADFACE}`; lines = wrap(x, words, 916); if (lines.length * z * 1.17 <= room2) break; } x.fillStyle = f.what ? '#26221a' : '#5d543f'; if (!f.what) { x.font = `italic ${z}px ${ROADFACE}`; } x.textBaseline = 'top'; const y0 = top + Math.max(0, (room2 - lines.length * z * 1.17) / 2); lines.slice(0, 8).forEach((l, i) => x.fillText(l, 42, y0 + i * z * 1.17));
    if (f.mix.length) { let a = 42; const w = 916; x.fillStyle = '#4d4535'; x.fillRect(40, 378, 920, 34); for (const [t, k] of f.mix) { const q = Math.max(4, k * w); x.fillStyle = TYPES[t].color; x.fillRect(a, 380, Math.min(q, 958 - a), 30); a += q; if (a > 956) break; } const sh = x.createLinearGradient(0, 380, 0, 410); sh.addColorStop(0, 'rgba(255,255,255,.45)'); sh.addColorStop(0.5, 'rgba(255,255,255,.05)'); sh.addColorStop(0.55, 'rgba(0,0,0,.05)'); sh.addColorStop(1, 'rgba(0,0,0,.2)'); x.fillStyle = sh; x.fillRect(42, 380, 916, 30); }
    x.textBaseline = 'middle'; x.fillStyle = '#3c3525'; const left = f.langs.length ? f.langs.join(', ') : f.kind; x.font = `bold 34px ${ROADFACE}`; const right = size(f); x.textAlign = 'right'; const rw = x.measureText(right).width; x.fillText(right, 958, 444); x.textAlign = 'left'; const [l2] = fit(x, left, 900 - rw, 34, 24, 'bold'); x.fillText(l2, 42, 444);
    for (const a of [33, 339, 661, 967]) { x.fillStyle = 'rgba(60,45,20,.14)'; if (a > 40 && a < 960) x.fillRect(a - 1, 148, 2, 338); for (const b of [160, 474]) rivet(x, a, b, 6); } x.save(); x.beginPath(); x.rect(14, 14, W - 28, H - 28); x.clip(); weather(x, W, H); x.restore();
  },
  /** At the start of a bridge: where it leads. 800 by 400. */
  way(x, s, roads) {
    plate(x, 800, 400, '#1f7d49', '#125c33'); const f = factsOf(roads, s.to), n = s.way.n; x.fillStyle = '#fff'; x.beginPath(); x.moveTo(98, 60); x.lineTo(154, 128); x.lineTo(118, 128); x.lineTo(118, 196); x.lineTo(78, 196); x.lineTo(78, 128); x.lineTo(42, 128); x.closePath(); x.fill();
    const [name, z] = fit(x, f.name, 590, 96, 44, 'bold'); x.textAlign = 'left'; x.textBaseline = 'middle'; x.fillText(name, 180, 128); void z; const m = s.way.len * METRES; x.font = `54px ${ROADFACE}`; x.fillText(m < 950 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`, 60, 300);
    if (n) { const t = many(n, 'link'); x.font = `bold 46px ${ROADFACE}`; const w = x.measureText(t).width + 56; x.fillStyle = '#f5c445'; x.strokeStyle = '#3f2c05'; x.lineWidth = 6; x.beginPath(); x.roundRect(740 - w, 262, w, 76, 16); x.fill(); x.stroke(); x.fillStyle = '#3f2c05'; middle(x, t, 740 - w / 2, 302); } weather(x, 800, 400, 0.8); for (const a of [150, 650]) for (const b of [28, 372]) rivet(x, a, b, 8);
  },
  /** Beside the ring road, just before a turning. 800 by 400. */
  exit(x, s, roads) {
    plate(x, 800, 400, '#1f7d49', '#125c33'); const f = factsOf(roads, s.to), l = s.side < 0; x.save(); x.translate(l ? 0 : 800, 0); x.scale(l ? 1 : -1, 1); x.strokeStyle = '#fff'; x.lineWidth = 34; x.lineJoin = 'round'; x.beginPath(); x.moveTo(212, 330); x.lineTo(212, 210); x.lineTo(118, 210); x.stroke(); x.fillStyle = '#fff'; x.beginPath(); x.moveTo(50, 210); x.lineTo(128, 148); x.lineTo(128, 272); x.closePath(); x.fill(); x.restore();
    x.font = `bold 90px ${ROADFACE}`; const c = l ? 510 : 290; x.fillStyle = '#fff'; let two = [f.name]; if (x.measureText(f.name).width > 480 && /[-_. ]/.test(f.name.slice(3, -3))) { const mid = f.name.length / 2, cut = [...f.name.matchAll(/[-_. ]/g)].map(q => q.index + 1).filter(i => i > 3 && i < f.name.length - 2).sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid))[0]; if (cut) two = [f.name.slice(0, cut), f.name.slice(cut)]; }
    const z = Math.min(...two.map(t => fit(x, t, 480, 90, 40, 'bold')[1])); two.forEach((t, i) => { const [q] = fit(x, t, 480, z, 40, 'bold'); middle(x, q, c, 200 + (i - (two.length - 1) / 2) * z * 1.12); }); weather(x, 800, 400, 0.8); for (const a of [150, 650]) for (const b of [28, 372]) rivet(x, a, b, 8);
  },
  /** Brown signs, for things worth a look. 800 by 400. */
  brown(x, s, roads) {
    plate(x, 800, 400, '#7a4a26', '#5a3317'); const f = factsOf(roads, s.isl), all = sights(f), [icon, a, b] = all[s.n % all.length]; x.save(); x.translate(130, 200); x.fillStyle = x.strokeStyle = '#fff'; x.lineWidth = 12; x.lineJoin = 'round'; ICON[icon](x); x.restore();
    x.fillStyle = '#fff'; x.textAlign = 'left'; x.textBaseline = 'middle'; fit(x, a, 520, 52, 34, ''); x.fillText(a, 240, 128); let z = 74, l; for (; z > 34; z -= 3) { x.font = `bold ${z}px ${ROADFACE}`; l = wrap(x, b, 520); if (l.length * z * 1.1 < 170 && l.every(t => x.measureText(t).width <= 520)) break; } l.slice(0, 3).forEach((t, i) => x.fillText(t, 240, 250 + (i - (Math.min(3, l.length) - 1) / 2) * z * 1.1)); weather(x, 800, 400, 0.8); for (const p of [150, 650]) for (const q of [28, 372]) rivet(x, p, q, 8);
  },
  /** A folder's name on a street plate. 760 by 190. */
  street(x, s, roads) { plate(x, 760, 190, '#f7f8f4', '#e2e5df', { edge: '#17653a', r: 14, line: 7 }); const n = roads.G.name[s.node], [t] = fit(x, n, 660, 104, 44, 'bold'); x.fillStyle = '#17442a'; middle(x, t, 380, 100); weather(x, 760, 190, 0.6); rivet(x, 34, 95, 8); rivet(x, 726, 95, 8); },
};
/** Things to put on brown signs: a picture, a small line and a large one. */
export function sights(f) {
  const out = []; if (f.hub) out.push(['cross', 'Busiest corner', f.hub.name]); if (f.friends.length) out.push(['bridge', f.friends.length > 1 ? 'Best connected to' : 'Connected to', f.friends[0].name]); if (f.packs) out.push(['parcel', `Uses ${many(f.packs, 'package')}`, f.pack]); if (f.stars) out.push(['star', 'On GitHub', many(f.stars, 'star')]); if (f.topics.length) out.push(['eye', 'Known for', f.topics.slice(0, 2).join(', ')]);
  if (f.lines) out.push(['tower', 'Built from', many(f.lines, 'line')]); if (f.fork) out.push(['bridge', 'Fork of', f.fork]); if (f.archived) out.push(['tower', 'Heritage site', 'Archived']); if (!out.length) out.push(['eye', f.kind, f.name]); return out;
}
const ICON = {
  cross(x) { x.lineWidth = 18; x.beginPath(); x.arc(0, 0, 34, 0, 7); for (const [a, b] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) { x.moveTo(a * 34, b * 34); x.lineTo(a * 76, b * 76); } x.stroke(); }, bridge(x) { x.beginPath(); x.moveTo(-78, 40); x.lineTo(78, 40); x.moveTo(-44, 40); x.lineTo(-44, -50); x.moveTo(44, 40); x.lineTo(44, -50); x.moveTo(-78, 30); x.quadraticCurveTo(-56, -10, -44, -46); x.quadraticCurveTo(0, 60, 44, -46); x.quadraticCurveTo(56, -10, 78, 30); x.stroke(); },
  parcel(x) { x.strokeRect(-60, -44, 120, 92); x.beginPath(); x.moveTo(-60, -8); x.lineTo(60, -8); x.moveTo(0, -44); x.lineTo(0, 48); x.stroke(); }, star(x) { x.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 30 : 72; x.lineTo(Math.cos(a) * r, Math.sin(a) * r); } x.closePath(); x.fill(); },
  eye(x) { x.beginPath(); x.moveTo(-76, 0); x.quadraticCurveTo(0, -78, 76, 0); x.quadraticCurveTo(0, 78, -76, 0); x.stroke(); x.beginPath(); x.arc(0, 0, 24, 0, 7); x.fill(); }, tower(x) { x.fillRect(-56, -10, 44, 74); x.fillRect(-6, -70, 60, 134); x.fillStyle = '#6a3d1d'; for (let a = 0; a < 2; a++) for (let b = 0; b < 4; b++) x.fillRect(6 + a * 24, -56 + b * 28, 12, 14); },
};
const SIZE = { project: [1024, 512, 1000, 500], way: [512, 256, 800, 400], exit: [512, 256, 800, 400], brown: [512, 256, 800, 400], street: [256, 64, 760, 190] };

/** Paints signs as the car comes near them, one at a time, and forgets the ones left behind. */
export class SignShop {
  constructor(engine, roads, canvas, { half = false } = {}) { this.e = engine; this.roads = roads; this.make = canvas; this.half = half; this.got = new Map(); this.max = half ? 26 : 44; this.pad = new Map(); }
  draw(spec) { const [w, h, vw, vh] = SIZE[spec.kind], k = this.half && w > 256 ? 0.5 : 1; let c = this.pad.get(spec.kind); if (!c) this.pad.set(spec.kind, c = this.make(w * k, h * k)); const x = c.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, w, h); x.setTransform(w * k / vw, 0, 0, h * k / vh, 0, 0); paint[spec.kind](x, spec, this.roads); return c; }
  /** Gives every sign close enough to read its painting. Returns those that can be drawn. */
  serve(signs, x, y, now, budget = 1) {
    const out = []; for (const s of signs) { const d = Math.hypot(s.x - x, s.z - y), far = s.kind === 'project' ? 230 : s.kind === 'street' ? 45 : 110; if (d > far) continue; let t = this.got.get(s.key); if (!t && budget > 0) { this.got.set(s.key, t = { tex: this.e.texture(this.draw(s)) }); budget--; } if (t) { t.at = now; s.tex = t.tex; s.glow = s.kind === 'project' ? 1 : 0.55; out.push(s); } }
    if (this.got.size > this.max) for (const [k, t] of [...this.got].sort((a, b) => a[1].at - b[1].at).slice(0, this.got.size - this.max)) { if (t.at === now) break; this.e.drop(t.tex); this.got.delete(k); } return out;
  }
  end() { for (const t of this.got.values()) this.e.drop(t.tex); this.got.clear(); }
}

/** Names over the doors of the files nearest to the car, all in one picture, each in a slot of its own. */
export class Labels {
  constructor(engine, G, canvas) { this.e = engine; this.G = G; this.c = canvas(1024, 1024); this.slot = canvas(256, 32); this.at = new Map(); this.free = Array.from({ length: 128 }, (_, i) => i); this.tex = null; }
  text(i, pack) { const x = this.slot.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, 256, 32); const [t] = fit(x, this.G.name[i], 236, 21, 14, 'bold'), w = Math.min(252, x.measureText(t).width + 16); x.fillStyle = pack ? 'rgba(250,240,215,.95)' : 'rgba(24,30,34,.92)'; x.beginPath(); x.roundRect(128 - w / 2, 2, w, 28, 4); x.fill(); x.strokeStyle = pack ? 'rgba(90,60,20,.6)' : 'rgba(255,255,255,.35)'; x.lineWidth = 1; x.stroke(); x.fillStyle = pack ? '#43300f' : '#f8f4e6'; middle(x, t, 128, 17); return w / 256; }
  /** `houses` near the car, nearest first. Returns the numbers for the engine. */
  serve(houses, org, budget = 5) {
    const out = [], want = new Set(houses.map(h => h.i)); for (const [i, s] of this.at) if (!want.has(i) && this.free.length < 24) { this.at.delete(i); this.free.push(s.n); }
    for (const h of houses) { let s = this.at.get(h.i); if (!s) { if (budget <= 0 || !this.free.length) continue; budget--; const n = this.free.pop(), w = this.text(h.i, h.pack); this.at.set(h.i, s = { n, w }); this.put(n); }
      const u = (s.n % 4) * 0.25, v = Math.floor(s.n / 4) / 32, W = h.pack ? 1.9 : Math.min(h.hx * 0.94, 1.7), H = W / 8, y = h.pack ? h.h * 0.5 : h.h < 2.2 ? h.h * 0.86 : 1.02;
      if (h.pack) { const t = h.turn, c = Math.cos(t), q = Math.sin(t); for (const d of [1, -1]) out.push(h.x - org[0] - q * (h.hy + 0.02) * d, y, h.y - org[1] + c * (h.hy + 0.02) * d, d > 0 ? t : t + Math.PI, Math.min(W, h.hx), Math.min(W, h.hx) / 8, 0, 0, u, v, 0.25, 1 / 32); }
      else for (const d of [1, -1]) out.push(h.x - org[0], y, h.y - org[1] + (h.hy + 0.03) * d, d > 0 ? 0 : Math.PI, W, H, 0, 0, u, v, 0.25, 1 / 32); } return out;
  }
  put(n) { const { gl } = this.e; if (!this.tex) this.tex = this.e.texture(this.c, null, false); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texSubImage2D(gl.TEXTURE_2D, 0, (n % 4) * 256, Math.floor(n / 4) * 32, gl.RGBA, gl.UNSIGNED_BYTE, this.slot); }
  end() { if (this.tex) this.e.drop(this.tex); }
}
