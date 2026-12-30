/** How the car moves: a simple bicycle model, a gearbox, and what happens when it meets something. */
import { LANE, along, turn } from './roads.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), BASE = 1.08; // between the axles
export const TOP = 21;
export class Car {
  constructor(x, y, a) { this.set(x, y, a); this.trip = 0; }
  set(x, y, a) { Object.assign(this, { x, y, a, v: 0, steer: 0, yaw: 0, push: 0, rpm: 850, gear: 1, hit: 0, grass: false, brake: false }); }
  /** How far the front wheels may turn at this speed, so that a bend never throws the car off the road by itself. */
  lock() { return Math.min(0.6, BASE * 5.4 / Math.max(0.1, this.v * this.v)); }
  /**
   * @param c { go: 0..1, stop: 0..1, steer: -1..1, hand: bool, wheel: the steering comes from a hand on the wheel }
   * @param world { land(x, y, m), solid: Grid, road(x, y): on asphalt }
   */
  step(dt, c, world) {
    const want = clamp(c.steer, -1, 1), rate = c.wheel ? 14 : Math.abs(want) > Math.abs(this.steer) || want * this.steer < 0 ? 3.4 : 5; this.steer += clamp(want - this.steer, -rate * dt, rate * dt);
    let acc = 0; const { v } = this; this.brake = c.stop > 0.05 && v > 0.1; this.reverse = v < -0.02 || (c.stop > 0.05 && v <= 0.05);
    if (c.go > 0) acc += v < 0 ? 7 * c.go : c.go * 3.6 * (1 - (v / TOP) ** 2); if (c.stop > 0) acc -= v > 0.05 ? 7.5 * c.stop : c.stop * 2.4 * (1 + v / 3.2); if (c.hand) acc -= Math.sign(v) * 8; acc -= v * 0.05 + Math.sign(v) * (c.go || c.stop ? 0.05 : 0.45); if (this.grass) acc -= v * 0.42;
    let nv = v + acc * dt; if ((v > 0 && nv < 0 && !(c.stop > 0)) || (v < 0 && nv > 0 && !(c.go > 0)) || (c.hand && Math.abs(nv) < 0.2)) nv = 0; if (v > 0.05 && nv < 0) nv = 0; this.push += (acc - this.push) * Math.min(1, dt * 6); this.v = nv;
    this.yaw = nv * Math.tan(this.steer * this.lock() * (c.hand ? 1.35 : 1)) / BASE; const a = this.a + this.yaw * dt, dx = Math.cos(a) * nv * dt, dy = Math.sin(a) * nv * dt; this.a = turn(a); this.hit = Math.max(0, this.hit - dt);
    const ok = (x, y, t) => { const X = Math.cos(t), Y = Math.sin(t); return world.land(x + X * 0.62, y + Y * 0.62, 0.42) && world.land(x - X * 0.62, y - Y * 0.62, 0.42); }; let x = this.x + dx, y = this.y + dy, knock = 0;
    if (!ok(x, y, this.a)) {
      // The rail or the shore: slide along it if there is a way, turning the car a little with it.
      let free = false; for (const d of [0.12, -0.12, 0.3, -0.3, 0.6, -0.6, 1, -1]) { const t = this.a + d, k = Math.cos(d); if (ok(this.x + Math.cos(t) * nv * dt * k, this.y + Math.sin(t) * nv * dt * k, this.a + d * 0.35)) { x = this.x + Math.cos(t) * nv * dt * k; y = this.y + Math.sin(t) * nv * dt * k; this.a = turn(this.a + clamp(d * 0.35, -2.2 * dt, 2.2 * dt)); free = true; knock = Math.abs(d) > 0.25 ? Math.abs(nv) * 0.35 : 0; this.v *= 1 - Math.min(0.9, Math.abs(d) * 1.6 * dt * 6); break; } }
      if (!free) { x = this.x; y = this.y; knock = Math.abs(nv); this.v = -nv * 0.18; }
    }
    // Houses, posts and trees, met by the front half or the back half of the car.
    for (const o of [0.45, -0.45]) { const px = x + Math.cos(this.a) * o, py = y + Math.sin(this.a) * o; for (const s of world.solid ? world.solid.at(px, py) : []) { let nx, ny, deep; const R = 0.40; if (s.r !== undefined) { nx = px - s.x; ny = py - s.y; const d = Math.hypot(nx, ny) || 1e-6; deep = R + s.r - d; nx /= d; ny /= d; } else { const ux = clamp(px, s.x - s.hx, s.x + s.hx), uy = clamp(py, s.y - s.hy, s.y + s.hy); nx = px - ux; ny = py - uy; const d = Math.hypot(nx, ny); if (d < 1e-6) { const ex = s.hx - Math.abs(px - s.x), ey = s.hy - Math.abs(py - s.y); if (ex < ey) { nx = Math.sign(px - s.x) || 1; ny = 0; deep = ex + R; } else { nx = 0; ny = Math.sign(py - s.y) || 1; deep = ey + R; } } else { nx /= d; ny /= d; deep = R - d; } } if (deep > 0) { if (ok(x + nx * deep, y + ny * deep, this.a)) { x += nx * deep; y += ny * deep; } else { x = this.x; y = this.y; } const into = -(Math.cos(this.a) * nx + Math.sin(this.a) * ny) * Math.sign(this.v); if (into > 0.05) { knock = Math.max(knock, Math.abs(this.v) * into); this.v *= 1 - Math.min(1, into * 1.15); } } } }
    if (knock > 1.4 && !this.hit) { this.hit = 0.5; this.bang = knock; } this.trip += Math.hypot(x - this.x, y - this.y); this.x = x; this.y = y; this.grass = !world.road(x, y); this.gears(c.go);
  }
  gears(go) { const s = Math.abs(this.v), up = [0, 3.6, 6.8, 10.5, 15, 99], r = [0, 1040, 610, 415, 310, 245]; if (this.v < 0) this.gear = 1; else { while (this.gear < 5 && s > up[this.gear]) this.gear++; while (this.gear > 1 && s < up[this.gear - 1] * 0.82) this.gear--; } const want = Math.max(850 + go * 700, s * r[this.gear]); this.rpm += (Math.min(6400, want) - this.rpm) * 0.12; }
}

/** Drives along a list of points, for the tour and for the other cars on the road. */
export class Pilot {
  constructor(line, top = 10) { this.set(line, top); }
  set(line, top = this.top) {
    const p = line.pts, n = p.length; this.line = line; this.pts = p; this.i = 0; this.top = top; const lim = this.lim = new Float32Array(n);
    for (let i = 0; i < n; i++) { const a = p[Math.max(0, i - 3)], b = p[i], c = p[Math.min(n - 1, i + 3)], t = Math.abs(turn(Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]))) || 0, l = Math.hypot(c[0] - a[0], c[1] - a[1]) / 2 || 1; lim[i] = Math.min(top, Math.sqrt(2.6 * l / Math.max(1e-4, t))); }
    for (let i = n - 2; i >= 0; i--) lim[i] = Math.min(lim[i], Math.sqrt(lim[i + 1] ** 2 + 2 * 2.6 * Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]))); return this;
  }
  get left() { return this.pts.length - 1 - this.i; }
  /** Where to steer and how fast to go from here. `off` is how far the car has strayed. */
  aim(x, y, v) {
    const p = this.pts, n = p.length; let best = Infinity; for (let i = this.i; i < Math.min(n, this.i + 14); i++) { const d = (p[i][0] - x) ** 2 + (p[i][1] - y) ** 2; if (d < best) { best = d; this.i = i; } } const look = Math.max(2, 1.6 + v * 0.42), t = p[Math.min(n - 1, this.i + Math.round(look))]; return { x: t[0], y: t[1], look, speed: this.lim[this.i], off: Math.sqrt(best) };
  }
  /** Which way the next real turning goes: -1 left, 1 right, 0 none soon. */
  bend(ahead) { const p = this.pts, a = this.i, b = Math.min(p.length - 1, a + ahead); for (let i = a; i + 6 < b; i += 2) { const q = turn(Math.atan2(p[i + 6][1] - p[i + 3][1], p[i + 6][0] - p[i + 3][0]) - Math.atan2(p[i + 3][1] - p[i][1], p[i + 3][0] - p[i][0])); if (Math.abs(q) > 0.45) return Math.sign(q); } return 0; }
}
/** The controls a careful driver would use to follow an aim. */
export function follow(car, aim, slow = Infinity) { const want = Math.min(aim.speed, slow), al = turn(Math.atan2(aim.y - car.y, aim.x - car.x) - car.a), d = Math.max(1, Math.hypot(aim.x - car.x, aim.y - car.y)), need = Math.atan(2 * BASE * Math.sin(al) / d); return { steer: clamp(need / Math.max(0.02, car.lock()), -1, 1), go: car.v < want ? clamp((want - car.v) * 0.9, 0.06, 0.9) : 0, stop: car.v > want + 0.25 ? clamp((car.v - want) * 0.5, 0, 1) : 0, hand: false, wheel: true }; }

/** How fast a car may go because of the one in front. After a while of waiting for each other it goes on regardless, so that nobody is stuck for good. */
export function behind(c, others, dt) {
  if (c.bold > 0) { c.bold -= dt; return Infinity; } let slow = Infinity; const X = Math.cos(c.a), Y = Math.sin(c.a); for (const o of others) { if (o === c) continue; const dx = o.x - c.x, dy = o.y - c.y, f = dx * X + dy * Y, s = Math.abs(dy * X - dx * Y); if (f > 0 && f < 3 + c.v * 1.4 && s < 0.95 + f * 0.04) slow = Math.min(slow, Math.max(0, (f - 2.6) * 1.1 + Math.max(0, o.v * Math.cos(turn(o.a - c.a))) * 0.6)); }
  c.wait = slow < 0.1 && c.v < 0.1 ? (c.wait || 0) + dt : 0; if (c.wait > 5) { c.wait = 0; c.bold = 2.5; } return slow;
}
/** A light hand on the wheel: on a main road, and only while the driver isn't steering, the car keeps to its own lane. Returns nothing when it is off the road or turning across it. */
export function lane(roads, car) {
  const at = roads.nearest(car.x, car.y, car.a), look = Math.max(2.2, 1.8 + car.v * 0.42); if (at.d > 2.5 || car.v < 0.5) return null; let x, y;
  if (at.isl) { const q = at.isl, s = Math.sign(Math.sin(car.a - at.ang)) || 1, t = at.ang + s * look / q.ring; x = q.x + Math.cos(t) * (q.ring + s * LANE); y = q.y + Math.sin(t) * (q.ring + s * LANE); }
  else { const w = at.way, on = Math.cos(car.a - w.angA) >= 0, dx = Math.cos(on ? w.angA : w.angB), dy = Math.sin(on ? w.angA : w.angB); if ((on ? 1 - at.t : at.t) * w.len < look) return null; x = at.x + dx * look + dy * LANE; y = at.y + dy * look - dx * LANE; }
  return follow(car, { x, y, speed: Infinity }).steer;
}

/** Other cars, which go about their way between the projects that are linked. They only exist near the driver. */
export class Traffic {
  constructor(roads, count, rnd = Math.random) { this.roads = roads; this.rnd = rnd; this.cars = []; this.count = roads.isl.length ? count : 0; }
  route(q, ang) {
    const { roads, rnd } = this; if (!q.ports.length) return roads.line(q, ang, [], (rnd() < 0.5 ? -1 : 1) * 5.6); let here = q, at = ang; const steps = []; for (let k = 0; k < 3; k++) { const last = steps[steps.length - 1]?.way, open = here.ports.filter(p => p.way !== last), list = open.length ? open : here.ports, w = list.map(p => 1 + Math.log2(1 + p.way.n)); let r = rnd() * w.reduce((a, b) => a + b, 0), j = 0; while (j < list.length - 1 && (r -= w[j]) > 0) j++; const p = list[j], back = p.way.b === here; steps.push({ way: p.way, back }); here = p.to; } void at; return roads.line(q, ang, steps, 0.5);
  }
  step(dt, me, far) {
    const { roads, rnd } = this, out = [];
    while (this.cars.length < this.count) { const near = roads.isl.filter(q => { const d = Math.hypot(q.x - me.x, q.y - me.y); return d < far + q.ring && d > 60; }), q = (near.length ? near : roads.isl)[Math.floor(rnd() * (near.length || roads.isl.length))], ang = rnd() * 6.283, x = q.x + Math.cos(ang) * q.ring, y = q.y + Math.sin(ang) * q.ring, d = Math.hypot(x - me.x, y - me.y); if (d < 90 || d > far * 1.25) { if (rnd() < 0.2) break; continue; } const line = this.route(q, ang), c = new Car(line.pts[0][0], line.pts[0][1], Math.atan2(line.pts[2][1] - line.pts[0][1], line.pts[2][0] - line.pts[0][0])); c.pilot = new Pilot(line, 5.5 + rnd() * 3); c.v = 4; c.paint = PAINTS[Math.floor(rnd() * PAINTS.length)]; this.cars.push(c); }
    this.cars = this.cars.filter(c => Math.hypot(c.x - me.x, c.y - me.y) < far * 1.35);
    for (const c of this.cars) {
      if (c.pilot.left < 4) { const l = c.pilot.line; c.pilot.set(this.route(l.end, l.ang)); }
      const slow = behind(c, [me, ...this.cars], dt);
      const aim = c.pilot.aim(c.x, c.y, c.v), k = follow(c, aim, slow); c.brake = k.stop > 0; c.v = Math.max(0, c.v + (k.go * 3 - k.stop * 8) * dt); if (slow < 0.05) c.v *= 1 - Math.min(1, dt * 6); const al = turn(Math.atan2(aim.y - c.y, aim.x - c.x) - c.a); c.a = turn(c.a + clamp(2 * Math.sin(al) / Math.max(1, aim.look) * c.v, -2.4, 2.4) * dt); c.x += Math.cos(c.a) * c.v * dt; c.y += Math.sin(c.a) * c.v * dt; out.push(c);
    } return out;
  }
}
const PAINTS = [[0.62, 0.06, 0.05], [0.83, 0.80, 0.70], [0.10, 0.17, 0.34], [0.78, 0.52, 0.09], [0.35, 0.50, 0.55], [0.13, 0.13, 0.14], [0.44, 0.11, 0.17], [0.70, 0.72, 0.73]];
/** Whether a point is on asphalt or paving rather than on grass or sand. */
export function onRoad(roads, near, x, y) { const { L, G } = roads; for (const q of near) { const d = Math.hypot(x - q.x, y - q.y); if (d > q.r + 9) continue; if (Math.abs(d - q.ring) < 1.9) return true; for (const s of q.streets) if (along(x, y, s.ax, s.ay, s.bx, s.by)[0] < 1.5) return true; const st = [q.root]; while (st.length) { const i = st.pop(); if (Math.hypot(x - L.ox[i], y - L.oy[i]) < L.own[i]) return true; for (let k = G.kidAt[i]; k < G.kidAt[i + 1]; k++) { const c = G.kids[k]; if (G.kind[c] !== 2) continue; if (along(x, y, L.ox[i], L.oy[i], L.ox[c], L.oy[c])[0] < 1.4) return true; if (Math.hypot(x - L.x[c], y - L.y[c]) < L.r[c] + 2) st.push(c); } } } for (const w of roads.ways) if (Math.abs(x - (w.ax + w.bx) / 2) < w.len / 2 + 4 && Math.abs(y - (w.ay + w.by) / 2) < w.len / 2 + 4 && along(x, y, w.ax, w.ay, w.bx, w.by)[0] < 2.4) return true; return false; }
