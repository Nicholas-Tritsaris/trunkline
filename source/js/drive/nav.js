/** The satnav: the map itself, drawn small, with the roads of the test drive on it. Without 3D it fills the windscreen instead. */
import { MapView } from '../map/view.js';
import { PAPERS } from '../map/papers.js';
import { HALF, METRES, SHORE, turn } from './roads.js';

const TAU = Math.PI * 2;
export class Nav extends MapView {
  /** @param view the big map, whose paper, colours and hidden things this one shares */
  constructor(canvas, view, roads) {
    super(canvas, { icon: view.icon }); this.drive = roads; this.setGraph(view.G, view.L); Object.assign(this, { paper: view.paper, packages: view.packages, links: view.links.slice(), types: view.types.slice(), off: new Set(view.off) }); this.roads = []; this.spurs = []; this.near = [];
  }
  /** Dark colours after dark, as a satnav has. */
  night(on, paper) { this.paper = on ? PAPERS.blueprint : paper; this.sprites.clear(); }
  /** It is drawn when the drive asks for it and never by itself. */
  touch() { }
  drawLinks() { }
  drawRoads() {
    const { ctx, paper: P, drive: R, cam: { k } } = this, big = Math.max(1.6, HALF * 2 * k), line = (w, c, path) => { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); path(); ctx.stroke(); }; ctx.lineCap = 'butt';
    const bridges = high => () => { for (const w of R.ways) if (!!w.n === high) { ctx.moveTo(this.sx(w.ax), this.sy(w.ay)); ctx.lineTo(this.sx(w.bx), this.sy(w.by)); } }; line(big + 2, P.highwayEdge, () => { bridges(true)(); bridges(false)(); }); line(big, P.minor, bridges(false)); line(big, P.highway, bridges(true));
    const here = R.isl.filter(q => this.inView(q.x, q.y, q.r + SHORE)), rings = (d, r) => () => { for (const q of here) { const x = this.sx(q.x), y = this.sy(q.y); ctx.moveTo(x + (q[r] + d) * k, y); ctx.arc(x, y, (q[r] + d) * k, 0, TAU); } };
    ctx.fillStyle = P.land; ctx.beginPath(); rings(SHORE, 'r')(); ctx.fill(); line(1, P.coast, rings(SHORE, 'r')); line(big + 2, P.streetEdge, rings(0, 'ring')); line(big, P.street, rings(0, 'ring')); ctx.lineCap = 'round';
  }
  /** One picture: the map round the car, the way to go, and the car. `whole` shows the whole map instead. */
  show(car, { k, whole = false, route = null, goal = null, body = false, cars = [] }) {
    if (whole) { const [a, b, c, d] = this.L.bounds; Object.assign(this.cam, { x: (a + c) / 2, y: (b + d) / 2, k: this.fitScale() }); } else Object.assign(this.cam, { x: car.x + Math.cos(car.a) * Math.min(this.w, this.h) * 0.16 / k, y: car.y + Math.sin(car.a) * Math.min(this.w, this.h) * 0.16 / k, k }); this.draw();
    const { ctx } = this, K = this.cam.k; ctx.lineJoin = ctx.lineCap = 'round';
    if (route && route.length > 1) for (const [w, c] of [[Math.max(5, HALF * 1.6 * K), 'rgba(28,70,140,.9)'], [Math.max(3, HALF * 1.0 * K), '#5aa7f0']]) { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); route.forEach(([x, y], i) => (i ? ctx.lineTo(this.sx(x), this.sy(y)) : ctx.moveTo(this.sx(x), this.sy(y)))); ctx.stroke(); }
    if (goal) { const x = this.sx(goal.x), y = this.sy(goal.y); ctx.strokeStyle = '#5b0f05'; ctx.lineWidth = 1; ctx.fillStyle = '#d8341c'; ctx.beginPath(); ctx.moveTo(x, y); ctx.bezierCurveTo(x - 3, y - 8, x - 8, y - 11, x - 8, y - 17); ctx.arc(x, y - 17, 8, Math.PI, 0); ctx.bezierCurveTo(x + 8, y - 11, x + 3, y - 8, x, y); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y - 17, 3, 0, TAU); ctx.fill(); }
    if (body) for (const c of cars) this.auto(c, c.paint); if (body) { this.auto(car, [0.04, 0.24, 0.13]); return; }
    ctx.save(); ctx.translate(this.sx(car.x), this.sy(car.y)); ctx.rotate(car.a); ctx.fillStyle = '#e8620c'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 4; ctx.beginPath(); ctx.moveTo(11, 0); ctx.lineTo(-7, 7.5); ctx.lineTo(-3.5, 0); ctx.lineTo(-7, -7.5); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
  }
  /** A car seen from above, a little larger than life so that it can be found. */
  auto(c, paint) {
    const { ctx } = this, s = Math.max(11, this.cam.k * 1.15), [r, g, b] = paint.map(v => Math.round(Math.min(1, v * 1.5 + 0.08) * 255)); ctx.save(); ctx.translate(this.sx(c.x), this.sy(c.y)); ctx.rotate(c.a); ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.roundRect(-s + 2, -s * 0.42 + 3, s * 2, s * 0.84, s * 0.25); ctx.fill();
    const q = ctx.createLinearGradient(0, -s * 0.42, 0, s * 0.42); q.addColorStop(0, `rgb(${r + 40},${g + 40},${b + 40})`); q.addColorStop(0.5, `rgb(${r},${g},${b})`); q.addColorStop(1, `rgb(${r * 0.6 | 0},${g * 0.6 | 0},${b * 0.6 | 0})`); ctx.fillStyle = q; ctx.beginPath(); ctx.roundRect(-s, -s * 0.42, s * 2, s * 0.84, s * 0.25); ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = '#1d2a33'; ctx.beginPath(); ctx.roundRect(-s * 0.6, -s * 0.33, s * 0.95, s * 0.66, s * 0.14); ctx.fill(); ctx.fillStyle = `rgb(${r},${g},${b})`; ctx.beginPath(); ctx.roundRect(-s * 0.42, -s * 0.29, s * 0.5, s * 0.58, s * 0.1); ctx.fill(); ctx.fillStyle = '#fff6cf'; for (const v of [-0.27, 0.27]) ctx.fillRect(s * 0.92, s * v - s * 0.08, s * 0.08, s * 0.16); ctx.restore();
  }
}

const far = d => { const m = d * METRES; return m < 950 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1)} km`; };
/** What the satnav says next, and the line it draws. */
export function guide(roads, car, goal) {
  const h = roads.heading(car); if (!h) return { say: '', turn: 0 }; const { q, ang, way } = h; if (q === goal && !way) return { say: `You are at ${goal.name}`, turn: 0, here: true }; if (q === goal) return { say: `${goal.name}, ${far(h.left)}`, turn: 0, line: [[car.x, car.y], [q.x + Math.cos(ang) * q.ring, q.y + Math.sin(ang) * q.ring]] };
  const steps = roads.route(q, goal, ang, h.dir); if (!steps) return { say: '', turn: 0 }; if (way && steps[0].way === way) return { say: 'Turn round when there is room', turn: 2, line: roads.line(q, ang, steps, 0, h.dir).pts };
  const s = steps[0], out = s.back ? s.way.angB : s.way.angA, d = turn(out - ang), side = (h.dir || Math.sign(d) || 1) > 0 ? -1 : 1, arc = h.dir && Math.sign(d) !== h.dir && Math.abs(d) > 1e-7 ? Math.PI * 2 - Math.abs(d) : Math.abs(d), next = s.back ? s.way.a : s.way.b;
  return { say: way && h.left > 6 ? `${side < 0 ? 'Left' : 'Right'} at the end, ${far(h.left)}` : `${side < 0 ? 'Left' : 'Right'} in ${far(arc * q.ring)} to ${next.name}`, turn: side, line: [[car.x, car.y], ...roads.line(q, ang, steps, 0, h.dir).pts] };
}
