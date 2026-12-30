/**
 * The test drive: the map as a place to drive through. This part joins the road, the car, the dashboard and the signs, and takes the keys, the wheel and the pedals.
 * It draws from the map that is already open and asks nobody for anything.
 */
import { h, fill, n, plural } from '../dom.js';
import { KMH, LANE, METRES, Roads, turn } from './roads.js';
import { Engine, camera } from './gl.js';
import { World } from './world.js';
import { Labels, SignShop } from './signs.js';
import { Car, Pilot, Traffic, behind, follow, lane, onRoad } from './car.js';
import { SWEEP, glassOver, lcdOf, paintCar, paintNeedle, paintPedal, paintWheel, plan, screenOf } from './dash.js';
import { Nav, guide } from './nav.js';
import { houseCard, projectCard } from './card.js';
import { factsOf, sentence, ticker } from './facts.js';
import { Sound } from './sound.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), hyp = Math.hypot, OWN = [0.04, 0.24, 0.13], GRIP = 2.1;
/** How much is drawn, from everything down to what a slow machine can manage: pixels per point, how far one can see, how rich the roadside is, and whether the mirror works. */
const LEVELS = [[2, 420, 1, true], [1.35, 420, 1, true], [1, 340, 1, false], [0.8, 270, 0, false], [0.6, 220, 0, false]];
/** White pictures on the rocker switches, as in a real car. */
const SIGN = {
  tour: '<circle cx="12" cy="12" r="8.500"/><circle cx="12" cy="12" r="2.200"/><path d="M3.800 11h6M14.200 11h6M12 14.200V20.500"/>', next: '<path d="M5 5l7 7-7 7M12.500 5l7 7-7 7"/>', view: '<path d="M3 15v-2.500l3-1 2.500-4h7l2.500 4 3 1V15zM6.500 15v2.500M17.500 15v2.500"/>',
  lights: '<path d="M10 6c5-1.500 9.500 1.500 9.500 6s-4.500 7.500-9.500 6zM7.500 7.500L3 9M7 12H2.500M7.500 16.500L3 18"/>', sound: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15 9c1.500 1.800 1.500 4.200 0 6M17.500 6.500c3 3.200 3 7.800 0 11"/>', map: '<path d="M3.500 6.500l5.500-2 6 2 5.500-2v13l-5.500 2-6-2-5.500 2zM9 4.500v13M15 6.500v13"/>',
};
const picture = d => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="#f3eedd" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`);
const canvas = (w, q) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(q)); return c; };
const put = (e, r) => { e.hidden = !r; if (r) for (const [k, v] of [['left', r.x], ['top', r.y], ['width', r.w], ['height', r.h]]) e.style[k] = v === undefined ? '' : `${Math.round(v * 10) / 10}px`; };

/** Whether there is anywhere to drive on the open map. */
export const canDrive = app => !!app.G && app.G.repos.some(R => !app.view.off.has(R.root));

/** Starts a drive over the open map. `done(i)` is called when it ends, with the place to show on the map if the driver picked one. */
export function testDrive(app, done) {
  const { G, L, view } = app, media = q => typeof matchMedia === 'function' && matchMedia(q).matches, calm = media('(prefers-reduced-motion: reduce)'), roads = new Roads(G, L, view.off), world = new World(G, L, roads, { types: view.types }); let touch = media('(pointer: coarse)');
  const car = new Car(0, 0, 0), traffic = new Traffic(roads, touch ? 6 : 12), held = new Set(), seen = new Set(); let lap = new Set(), here = null, N = null, engine = null, shop = null, tags = null, sound = null, auto = null, goal = null, live = true, lost = 0;
  let P, w = 1, ht = 1, vis = 1, level = touch ? 1 : 0, outside = false, dark = 0, lights = false, glance = 0, chase = 0, loud = false, cam = null, hand = null, pedal = { go: 0, stop: 0 }, rest = 0;

  /* ---------- what is on the page ---------- */
  let glass = h('canvas', { class: 'dr-view', role: 'img', 'aria-label': 'The road ahead' }); const cabin = h('canvas', { class: 'dr-cabin' }), lit = h('canvas', { class: 'dr-lit' }), shine = h('canvas', { class: 'dr-shine' }), blank = h('i', { class: 'dr-blank' }), needles = ['speedo', 'tach'].map(k => h('canvas', { class: 'dr-needle ' + k })), wheel = h('canvas', { class: 'dr-wheel', title: 'Turn the wheel. Press the middle for the horn.' }), brake = h('canvas', { class: 'dr-pedal' }), gas = h('canvas', { class: 'dr-pedal' });
  const arrows = [-1, 1].map(d => h('i', { class: `dr-ind ${d < 0 ? 'l' : 'r'}` })), map = h('canvas', { class: 'dr-map', title: 'Press to see more or less of the map' }), nav = new Nav(map, view, roads), way = h('i', { class: 'dr-arrow' }), words = h('span', null), top = h('div', { class: 'dr-turn' }, way, words), count = h('span', { class: 'dr-count' });
  const names = roads.isl.map(q => [q, factsOf(roads, q).name]).sort((a, b) => a[1].localeCompare(b[1])), pick = h('select', { 'aria-label': 'Drive to', onchange: () => { aimAt(roads.isl[+pick.value]); pick.blur(); root.focus({ preventScroll: true }); } }, h('option', { value: '' }, 'Drive to...'), names.map(([q, t]) => h('option', { value: String(q.i) }, t)));
  const sat = h('div', { class: 'dr-sat' }, map, top, h('div', { class: 'dr-foot' }, pick, count)), lcd = [h('div', null), h('div', null)], radio = h('div', { class: 'dr-lcd' }, lcd), knobs = [h('button', { type: 'button', class: 'dr-knob', title: 'Sound', 'aria-label': 'Sound', onclick: () => noise() }), h('button', { type: 'button', class: 'dr-knob', title: 'Say something else', 'aria-label': 'Say something else', onclick: () => tune(1) })];
  const rock = (id, text, key, fn, holds = true) => h('button', { type: 'button', class: 'dr-rock', 'data-id': id, title: `${text} (${key})`, 'aria-pressed': holds ? 'false' : null, onclick: fn }, h('i', { class: 'dr-lamp' }), h('img', { src: picture(SIGN[id]), alt: '' }), h('span', null, text));
  const rocks = { tour: rock('tour', 'Self-drive', 'T', () => self(!auto)), next: rock('next', 'Next stop', 'N', () => hop(), false), view: rock('view', 'Outside', 'C', () => step(!outside)), lights: rock('lights', 'Lights', 'L', () => lamps(!lights)), sound: rock('sound', 'Sound', 'M', () => noise()), map: rock('map', 'Map', 'Esc', () => end(), false) }, panel = h('div', { class: 'dr-rocks', role: 'toolbar', 'aria-label': 'Switches' }, Object.values(rocks));
  const card = h('section', { class: 'dr-card', hidden: true, onpointerdown: () => { fade = 0; } }), tab = h('button', { type: 'button', class: 'dr-tab', hidden: true, onclick: () => { away(false); fade = 0; } }), said = h('p', { class: 'dr-said', 'aria-live': 'polite' });
  const keys = [['\u2191 \u2193 \u2190 \u2192', 'Drive (or W A S D)'], ['Space', 'Handbrake'], ['T', calm ? 'Go from stop to stop' : 'Let the car drive itself'], ['N', 'Jump to the next stop'], ['Q  E', 'Look left, look right'], ['C', 'See the car from outside'], ['L  M  H', 'Lights, sound, horn'], ['R', 'Back onto the road'], ['Esc', 'Back to the map']];
  const note = h('aside', { class: 'dr-note', 'aria-label': 'How to drive' }, h('button', { type: 'button', class: 'dr-x', 'aria-label': 'Take the note off', onclick: () => { note.hidden = true; root.focus({ preventScroll: true }); } })), root = h('div', { class: 'drive', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Test drive', tabindex: '-1' }, glass, blank, cabin, lit, arrows, needles, shine, sat, radio, knobs, wheel, brake, gas, panel, card, tab, note, said);
  function jot() { note.append(h('h2', null, 'How to drive'), touch ? h('p', null, 'Turn the wheel with one thumb and press the pedals with the other. The car keeps its lane when you let go. Self-drive takes you round by itself.') : h('table', null, keys.map(([k, t]) => h('tr', null, h('th', null, k), h('td', null, t)))), h('p', { class: 'small' }, 'Keep left. Every island is a project, and every building is a file.')); }

  /* ---------- the car's own picture ---------- */
  const sharp = () => clamp(window.devicePixelRatio || 1, 1, 2), paint = (c, a, b, fn) => { const s = sharp(); c.width = Math.max(1, Math.round(a * s)); c.height = Math.max(1, Math.round(b * s)); const x = c.getContext('2d'); x.scale(s, s); fn(x); };
  function size() {
    if (!live) return; w = root.clientWidth || innerWidth; ht = root.clientHeight || innerHeight; if (w < 2 || ht < 2) return; P = plan(w, ht, touch, outside); if (flat) P.mirror = null; root.style.setProperty('--k', String(clamp(P.k, 0.72, 1.3))); root.dataset.mode = P.mode; root.classList.toggle('outside', outside); root.classList.toggle('touch', touch); vis = outside ? ht : Math.min(ht, Math.ceil(P.top + 14 * P.k));
    paint(cabin, w, ht, x => paintCar(x, P, canvas)); put(cabin, { x: 0, y: 0, w, h: ht }); const dials = [P.speedo, P.tach].filter(Boolean); paint(shine, w, ht, x => dials.forEach(g => glassOver(x, g))); put(shine, { x: 0, y: 0, w, h: ht });
    paint(lit, w, ht, x => { x.beginPath(); for (const g of dials) { x.moveTo(g.x + g.r, g.y); x.arc(g.x, g.y, g.r, 0, 7); } x.clip(); x.drawImage(cabin, 0, 0, w, ht); }); put(lit, { x: 0, y: 0, w, h: ht });
    [P.speedo, P.tach].forEach((g, i) => { put(needles[i], g && { x: g.x - g.r, y: g.y - g.r, w: g.r * 2, h: g.r * 2 }); if (g) paint(needles[i], g.r * 2, g.r * 2, x => paintNeedle(x, g.r)); }); const r = P.wheel?.r; put(wheel, P.wheel && { x: P.wheel.x - r * 1.08, y: P.wheel.y - r * 1.08, w: r * 2.16, h: r * 2.16 }); if (r) paint(wheel, r * 2.16, r * 2.16, x => paintWheel(x, r, canvas));
    const p = P.pedals, a = p && (p.w - 10) * 0.55, b = p && (p.w - 10) * 0.45; put(brake, p && { x: p.x, y: p.y + p.h * 0.3, w: a, h: p.h * 0.7 }); put(gas, p && { x: p.x + a + 10, y: p.y, w: b, h: p.h }); if (p) { paint(brake, a, p.h * 0.7, x => paintPedal(x, a, p.h * 0.7, canvas)); paint(gas, b, p.h, x => paintPedal(x, b, p.h, canvas)); }
    arrows.forEach((e, i) => { const { x, y, r } = P.speedo; put(e, { x: x + (i ? 0.16 : -0.42) * r, y: y + r * 0.34, w: r * 0.26, h: r * 0.24 }); }); const s = screenOf(P.sat); put(sat, s); nav.resize(s.w, s.h, sharp()); put(radio, P.radio && lcdOf(P.radio)); knobs.forEach((k, i) => put(k, P.radio && { x: i ? P.radio.x + P.radio.w - P.radio.h * 0.95 : P.radio.x, y: P.radio.y, w: P.radio.h * 0.95, h: P.radio.h })); put(panel, P.rockers); put(blank, P.mirror && !(engine && LEVELS[level][3]) ? P.mirror : null);
    card.style.left = `${P.card.x}px`; card.style.width = `${P.card.w}px`; card.style.top = P.card.top === undefined ? '' : `${P.card.top}px`; card.style.bottom = P.card.bottom === undefined ? '' : `${P.card.bottom}px`; for (const e of ['left', 'top', 'bottom']) tab.style[e] = card.style[e]; tab.style.maxWidth = card.style.width; card.style.maxHeight = `${P.card.max || Math.max(150, (outside ? P.rockers.y : P.top) - 20)}px`; lens(); drawn = 0;
  }
  /** The windscreen's own size in pixels. */
  function lens() { const s = engine ? Math.min(window.devicePixelRatio || 1, LEVELS[level][0]) : sharp(); glass.style.width = `${w}px`; glass.style.height = `${vis}px`; if (engine) { glass.width = Math.round(w * s); glass.height = Math.round(vis * s); } else flat?.resize(w, vis, s); }

  /* ---------- 3D, or the map from above where there is none ---------- */
  let flat = null, slow = 0, frames = 0, was = 0, vain = 0;
  function build() {
    try { engine = new Engine(glass, { small: touch }); shop = new SignShop(engine, roads, canvas, { half: touch }); tags = new Labels(engine, G, canvas); N = null; glass.addEventListener('webglcontextlost', e => { e.preventDefault(); if (!live) return; lost++; engine = shop = tags = null; const g = glass; swap(); if (lost > 2) above(); else setTimeout(() => { if (live && !engine && !flat) { build(); size(); } }, 400); void g; }, { once: true }); }
    catch (e) { console.info(`Test drive without 3D: ${e.message}`); engine = shop = tags = null; swap(); above(); }
  }
  function swap() { const g = h('canvas', { class: 'dr-view', role: 'img', 'aria-label': 'The road ahead' }); glass.replaceWith(g); glass = g; N = null; watch(); }
  function above() { flat = new Nav(glass, view, roads); flat.night(lights, view.paper); root.classList.add('flat'); size(); say('This browser has no 3D graphics, so here is the road from above', 9000); }

  /* ---------- where the car is ---------- */
  const ground = { land: (x, y, m) => roads.land(x, y, m), get solid() { return N?.solid; }, road: (x, y) => onRoad(roads, N.near, x, y) };
  function look() {
    const [, far, rich] = LEVELS[level]; N = world.gather(car.x, car.y, far, rich); if (!engine) return; const f = (k, d, s) => engine.fill(k, d, s), g = new Float32Array(N.ground.reduce((s, a) => s + a.length, 0)); let o = 0; for (const a of N.ground) { g.set(a, o); o += a.length; }
    f('shore', N.shore, [4, 4, 4, 4]); f('ground', g, [4, 4, 4, 4]); f('pools', N.pools, [4, 4, 4, 4]); f('shade', N.shade, [4, 4]); f('houses', N.houses, [4, 4, 3]); f('boxes', N.boxes, [4, 4, 3]); f('under', N.under, [4, 4, 3]); f('trees', N.trees, [4, 4]); tagged = 0;
  }
  function stand(x, y, a) { car.set(x, y, a); chase = a; glance = 0; hand = null; traffic.cars = traffic.cars.filter(c => hyp(c.x - x, c.y - y) > 14); look(); rest = 0; eager = 14; }
  /** On the way in to a project, facing its board. */
  function park(q) {
    const p = q.ports.slice().sort((a, b) => b.way.len - a.way.len)[0], out = p ? clamp(p.way.len * 0.55, 5, 26) : 0, a = p ? p.ang + Math.PI : -Math.PI / 2 - Math.min(1.6, 24 / q.ring); if (p) stand(q.x + Math.cos(p.ang) * (q.ring + out) + Math.sin(a) * LANE, q.y + Math.sin(p.ang) * (q.ring + out) - Math.cos(a) * LANE, a); else stand(q.x + Math.cos(a) * (q.ring + LANE), q.y + Math.sin(a) * (q.ring + LANE), a + Math.PI / 2); arrive(q);
  }
  function back() { const at = roads.nearest(car.x, car.y), on = Math.cos(car.a - at.dir) >= 0, a = on ? at.dir : at.dir + Math.PI; stand(at.x + Math.sin(a) * LANE, at.y - Math.cos(a) * LANE, turn(a)); }
  function hop() { const was = !!auto && calm; if (!was) self(false); const h0 = roads.heading(car), q = here || h0?.q; if (!q) return; let to = roads.next(q, h0?.ang || 0, o => !lap.has(o.i)); if (!to) { lap = new Set([q.i]); to = roads.next(q, h0?.ang || 0, () => true); } if (!to) { park(q); say('This is the only project on the map'); return; } park(to.isl); say(`Next stop: ${factsOf(roads, to.isl).name}`); }
  /** What happens on reaching a project: its card, the radio, the logbook. */
  function arrive(q) {
    if (here === q) return; here = q; lap.add(q.i); const f = factsOf(roads, q); show(projectCard(app, roads, q, { show: end, close: () => away(true) }), f.name); talk = ticker(f); told = 0; tune(0); fill(said, `${f.name}. ${sentence(f)}`); const fresh = !seen.has(q.i); seen.add(q.i); if (goal === q && !auto) { say(`You have arrived at ${f.name}`); goal = null; pick.value = ''; }
    if (fresh && seen.size === roads.isl.length && seen.size > 2) { full = true; sound?.chime(); }
  }
  let full = false, talk = ['Trunkline Radio', 'Drive to a project to hear about it'], told = 0, talked = 0, fade = 0, tagged = 0, drawn = 0, eager = 0, message = '', until = 0, bobbed = 0, tilt = 0, roll = 0, blink = 0, ticked = false, stuck = 0, zoom = 0;
  function tune(d) { told = (told + d + talk.length) % talk.length; talked = performance.now(); fill(lcd[0], talk[told]); }
  function say(t, ms = 4200) { message = t; until = performance.now() + ms; drawn = 0; if (!P?.radio) fill(said, t); }
  function show(parts, name) { fill(card, h('i', { class: 'dr-clip' }), parts); card.setAttribute('aria-label', name); fill(tab, name); away(false); fade = P?.mode === 'wide' && !touch ? 0 : performance.now() + 9000; }
  function away(yes) { card.hidden = yes; tab.hidden = !yes; if (yes && card.contains(document.activeElement)) root.focus({ preventScroll: true }); }
  /** Every project seen: a small certificate, on the same paper. */
  function medal() { full = false; show([h('header', null, h('h2', null, 'Certificate')), h('div', { class: 'dr-body dr-medal' }, h('p', null, 'This is to certify that the driver has seen all'), h('strong', null, plural(roads.isl.length, 'project')), h('p', null, `of ${app.name}${car.trip * METRES > 100 ? `, in a drive of ${(car.trip * METRES / 1000).toFixed(1)} km` : ''}.`), h('p', { class: 'dr-sign' }, 'Trunkline Motor Works')), h('div', { class: 'dr-acts' }, h('button', { type: 'button', class: 'btn', onclick: () => away(true) }, 'Drive on'))], 'Certificate'); fade = 0; }

  /* ---------- switches ---------- */
  const press = (id, on) => rocks[id].setAttribute('aria-pressed', String(!!on));
  function self(on, to = null) {
    press('tour', on); if (!on) { auto = null; return; } to ||= goal; note.hidden = true; if (calm) { auto = { at: performance.now() + 9000 }; if (to) { park(to); self(false); } else hop(); return; }
    if (roads.nearest(car.x, car.y).d > 2.6) back(); const want = q => !lap.has(q.i); let line = roads.trip(car, want, to); if (line && !line.to && roads.isl.length > 1) { lap = new Set(here ? [here.i] : []); line = roads.trip(car, want, to); } if (!line) { auto = null; press('tour', false); return; }
    if (auto) { auto.pilot.set(line, 9.5); auto.wait = 0; auto.done = false; auto.to = to; } else auto = { pilot: new Pilot(line, 9.5), wait: 0, done: false, to };
  }
  function aimAt(q) { goal = q || null; pick.value = goal ? String(goal.i) : ''; if (!goal) return; if (goal === here) { say(`You are at ${factsOf(roads, goal).name}`); goal = null; pick.value = ''; return; } if (auto) self(true, goal); else say(`Follow the blue line to ${factsOf(roads, goal).name}`); }
  function step(out) { outside = out; press('view', out); chase = car.a; size(); }
  function lamps(on) { lights = on; nav.night(on, view.paper); flat?.night(on, view.paper); drawn = 0; press('lights', on); root.classList.toggle('night', on); if (calm) dark = on ? 1 : 0; }
  function noise() { loud = !loud; try { sound ||= new Sound(); sound.on(loud); } catch { loud = false; say('This browser has no sound'); } press('sound', loud); }

  /* ---------- driving ---------- */
  const down = (...k) => k.some(q => held.has(q));
  function drive(dt, now) {
    const c = { go: 0, stop: 0, steer: 0, hand: down('Space'), wheel: false }, v = car.v; let side = 0;
    if (auto?.at) { if (now > auto.at) { hop(); if (auto) auto.at = now + 9000; } } else if (auto) {
      const { pilot: p } = auto, l = p.line, left = l.stop - p.i; let gap = behind(car, traffic.cars, dt); if (l.stop >= 0 && !auto.done) { gap = Math.min(gap, Math.sqrt(Math.max(0, left - 0.6) * 4.4)); if (left <= 1.2 || (car.v < 0.15 && left < 2.5)) { gap = 0; auto.wait += dt; if (auto.wait > (auto.to ? 0.6 : 3.2)) auto.done = true; } }
      if (auto.done && auto.to) { say(`You have arrived at ${factsOf(roads, auto.to).name}`); goal = null; pick.value = ''; self(false); } else if (auto.done && l.turn) { stand(car.x - Math.sin(car.a) * LANE * 2, car.y + Math.cos(car.a) * LANE * 2, car.a + Math.PI); self(true); } else if ((auto.done || l.stop < 0) && (l.stop < 0 ? p.left < 4 : p.i > l.stop + 6)) self(true);
      if (auto) { const aim = p.aim(car.x, car.y, car.v); if (aim.off > 5) { back(); self(true, auto.to); } Object.assign(c, follow(car, aim, gap)); side = auto && !auto.wait ? p.bend(16) : p.bend(16); }
    } else {
      c.go = Math.max(down('ArrowUp', 'KeyW') ? 1 : 0, pedal.go); c.stop = Math.max(down('ArrowDown', 'KeyS') ? 1 : 0, pedal.stop); c.steer = (down('ArrowRight', 'KeyD') ? 1 : 0) - (down('ArrowLeft', 'KeyA') ? 1 : 0); if (hand) { c.steer = clamp(hand.a / GRIP, -1, 1); c.wheel = true; } if (c.steer || hand) rest = 0; else rest += dt; const keep = rest > 0.3 && !c.hand ? lane(roads, car) : null; if (keep !== null) { c.steer = keep * Math.min(1, (rest - 0.3) * 2.5); c.wheel = rest > 1; }
      if (c.go && Math.abs(v) < 0.2) { stuck += dt; if (stuck > 1.6) { stuck = -6; say(touch ? 'Press the brake to go backwards' : 'Down arrow goes backwards, R puts you back on the road'); } } else stuck = Math.min(stuck + dt, 0) || 0;
    }
    if (!N || hyp(car.x - N.x, car.y - N.y) > 24) look(); const k = Math.max(1, Math.ceil(dt / 0.017)); for (let i = 0; i < k; i++) car.step(dt / k, c, ground); if (auto || car.trip > 30) note.hidden = note.hidden || !note.dataset.keep;
    for (const o of traffic.step(dt, car, LEVELS[level][1])) { const dx = car.x - o.x, dy = car.y - o.y, d = hyp(dx, dy); if (d < 1.15 && d > 0.01) { const into = -(Math.cos(car.a) * dx + Math.sin(car.a) * dy) / d * Math.sign(car.v || 1); if (into > 0.2 && Math.abs(car.v) > 0.4) { car.bang = Math.abs(car.v) * into; car.v *= -0.25; } o.v = 0; } }
    if (car.bang) { sound?.bump(car.bang); if (!calm) tilt -= Math.min(0.05, car.bang * 0.008); car.bang = 0; } sound?.run(car.rpm, c.go, Math.abs(car.v), car.grass);
    const at = roads.island(car.x, car.y, 13); if (at) arrive(at); else if (here && !roads.island(car.x, car.y, 24)) { here = null; card.hidden = tab.hidden = true; } if (full && here && Math.abs(car.v) < 0.3) medal();
    const f = Math.floor(now / 380) % 2 === 0; blink = side; if (side && f !== ticked) { ticked = f; sound?.tick(f); } root.classList.toggle('left', side < 0 && (f || calm)); root.classList.toggle('right', side > 0 && (f || calm));
    const q = (down('KeyE') ? 1 : 0) - (down('KeyQ') ? 1 : 0); if (q) glance = clamp(glance + q * dt * 3, -2.4, 2.4); else if (!drag) glance -= glance * Math.min(1, dt * (Math.abs(car.v) > 0.5 ? 4 : 1.2)); chase += turn(car.a - chase) * (calm ? 1 : Math.min(1, dt * 4.5)); dark += clamp((lights ? 1 : 0) - dark, -dt * 0.9, dt * 0.9);
  }

  /* ---------- drawing ---------- */
  function scene(now, dt) {
    const s = glass.width / w, [, far, , mirror] = LEVELS[level], [ox, oy] = N.org, X = Math.cos(car.a), Y = Math.sin(car.a), v = Math.abs(car.v), time = calm ? 0 : now / 1000; if (!calm) { bobbed += v * dt; tilt += (-car.push * 0.0035 - tilt) * Math.min(1, dt * 7); roll += (car.yaw * car.v * 0.0035 - roll) * Math.min(1, dt * 6); } const bob = calm ? 0 : Math.sin(bobbed * (car.grass ? 5 : 1.4)) * (car.grass ? 0.012 : 0.0022) * Math.min(1, v / 4);
    const list = [], shade = [car.x - ox, car.y - oy, 0.84, 0.34, 0.46, car.a, 0, 0]; for (const c of traffic.cars) { list.push(c.x - ox, 0, c.y - oy, c.a, ...c.paint, c.brake ? 1 : 0); shade.push(c.x - ox, c.y - oy, 0.84, 0.34, 0.46, c.a, 0, 0); } engine.fill('cars', list, [4, 4]); engine.fill('carshade', shade, [4, 4]); engine.fill('own', [car.x - ox, 0, car.y - oy, car.a, ...OWN, car.brake ? 1 : 0], [4, 4]);
    if (now - tagged > 260) { tagged = now; const near = N.house.filter(o => Math.abs(o.x - car.x) < 24 && Math.abs(o.y - car.y) < 24).map(o => [hyp(o.x - car.x, o.y - car.y), o]).sort((a, b) => a[0] - b[0]).slice(0, 72).map(o => o[1]); engine.fill('labels', tags.serve(near, N.org, eager ? 40 : 7), [4, 4, 4]); }
    const signs = shop.serve(N.signs, car.x, car.y, now, eager || 1); eager = 0; const ty = clamp(0.95 * ht / w, 0.5, 0.92), tx = ty * w / ht, line = outside ? ht * (P.mode === 'tall' ? 0.30 : 0.40) : P.top * (P.mode === 'tall' ? 0.60 : 0.55), low = ty * vis / ht, rise = -(1 - 2 * line / vis); let eye, yaw, pitch;
    if (outside) { yaw = chase + glance; const d = P.mode === 'tall' ? 5.4 : 4.4; eye = [car.x - ox - Math.cos(yaw) * d, 1.65, car.y - oy - Math.sin(yaw) * d]; pitch = -0.13; } else { yaw = car.a + glance; eye = [car.x - ox - Y * 0.1, 0.535 + bob, car.y - oy + X * 0.1]; pitch = tilt; }
    cam = camera(...eye, yaw, pitch, outside ? 0 : roll, tx, low, 0, rise, 0.05, far * 3); const all = { org: N.org, car, night: dark, time, beam: dark, far, signs, atlas: tags.tex, bonnet: !outside && Math.abs(glance) < 1.2, chase: outside }; engine.look({ x: 0, y: 0, w: glass.width, h: glass.height }, cam, eye, all);
    const m = P.mirror; if (m && mirror) { const e = [car.x - ox - X * 0.95, 0.62, car.y - oy - Y * 0.95], t = 0.46; engine.look({ x: Math.round(m.x * s), y: Math.round((vis - m.y - m.h) * s), w: Math.round(m.w * s), h: Math.round(m.h * s) }, camera(...e, car.a + Math.PI, 0.02, 0, t, t * m.h / m.w, 0, 0, 0.05, far * 3, true), e, { ...all, bonnet: false, chase: false, labels: false }); }
  }
  let turned = 1e9, sped = 1e9, revs = 1e9, spent = 0;
  function dials(now) {
    const a = Math.round((hand ? hand.a : car.steer * (0.25 + car.lock() * 1.3)) * 573) / 10, b = Math.round(-SWEEP * 573 + Math.min(200, Math.abs(car.v) * KMH) / 200 * SWEEP * 1146) / 10, t = Math.round(-SWEEP * 573 + car.rpm / 7000 * SWEEP * 1146) / 10; if (a !== turned) wheel.style.transform = `rotate(${turned = a}deg)`; if (b !== sped) needles[0].style.transform = `rotate(${sped = b}deg)`; if (t !== revs) needles[1].style.transform = `rotate(${revs = t}deg)`;
    if (now - talked > 6500) tune(1); if (fade && now > fade) { fade = 0; away(true); } if (now - drawn < Math.max(130, spent * 14)) return; drawn = now; const g = goal ? guide(roads, car, goal) : null, go = auto?.pilot, next = go?.line.to, line = go ? go.pts.slice(go.i) : g?.line, text = now < until ? message : g ? g.say : next ? `Next stop: ${factsOf(roads, next).name}` : here ? factsOf(roads, here).name : 'Drive on, or pick a project below'; fill(words, text); way.dataset.turn = String(now < until ? 0 : g ? g.turn : go ? blink : 0);
    const h0 = performance.now(); nav.show(car, { k: nav.w / [230, 640][zoom] || 1, whole: zoom === 2, route: line, goal: goal || next }); spent = performance.now() - h0; fill(count, `${n(seen.size)} of ${n(roads.isl.length)} seen`); fill(lcd[1], `Trip ${(car.trip * METRES / 1000).toFixed(1)} km`, h('span', null, `${Math.round(Math.abs(car.v) * KMH)} km/h`));
  }
  /** When pictures come too slowly, draw less. If that does not help, the browser is keeping the pace down itself, so draw more again and leave it. */
  function pace(gap) {
    if (gap > 250 || vain > 1 || !engine) return; slow = frames ? slow * 0.96 + gap * 0.04 : gap; if (++frames < 70) return; frames = 0; if (was && slow > was * 0.93) { if (++vain > 1) { level = Math.max(touch ? 1 : 0, level - 2); N = null; size(); return; } } else vain = 0; was = 0; if (slow > 25 && level < LEVELS.length - 1) { was = slow; level++; N = null; size(); }
  }
  let last = 0, raf = 0;
  function frame(now) {
    if (!live) return; raf = requestAnimationFrame(frame); const gap = last ? now - last : 16; last = now; if (document.hidden || !P) return; const dt = clamp(gap / 1000, 0.001, 0.1);
    drive(dt, now); if (!live) return; if (engine && !engine.gl.isContextLost()) { if (!N) look(); scene(now, dt); } else if (flat) flat.show(car, { k: clamp(Math.min(w, vis) / 60, 6, 11), route: goal ? guide(roads, car, goal).line : auto?.pilot?.pts.slice(auto.pilot.i), body: true, cars: traffic.cars }); dials(now); pace(gap);
  }

  /* ---------- hands and feet ---------- */
  const quiet = () => { held.clear(); pedal = { go: 0, stop: 0 }; hand = null; brake.classList.remove('down'); gas.classList.remove('down'); }, DRIVING = /^(Arrow|Key[WASD]$|Space$)/;
  function key(e) {
    if (document.querySelector('.modal') || e.ctrlKey || e.metaKey || e.altKey) return; const t = e.target, field = t.tagName === 'SELECT', button = /^(BUTTON|A)$/.test(t.tagName);
    if (e.type === 'keyup') { held.delete(e.code); return; } if (e.key === 'Escape') { e.preventDefault(); end(); return; } if (field || e.key === 'Tab' || (button && (e.code === 'Space' || e.key === 'Enter')) || (t.classList?.contains('dr-body') && /^(Arrow(Up|Down)|Page|Home|End|Space)/.test(e.code) && t.scrollHeight > t.clientHeight + 2)) return;
    if (DRIVING.test(e.code) || e.code === 'KeyQ' || e.code === 'KeyE') { e.preventDefault(); if (e.repeat) return; held.add(e.code); if (auto && !/Key[QE]/.test(e.code)) { self(false); say('You have the wheel'); } return; } if (e.repeat) return;
    const act = { t: () => self(!auto), n: hop, c: () => step(!outside), l: () => lamps(!lights), h: () => sound?.horn(), m: noise, r: () => { self(false); back(); }, f1: () => { note.hidden = !note.hidden; note.dataset.keep = '1'; }, '?': () => { note.hidden = !note.hidden; note.dataset.keep = '1'; } }[e.key.toLowerCase()]; if (act) { e.preventDefault(); act(); }
  }
  const angle = e => { const r = wheel.getBoundingClientRect(); return Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2); };
  wheel.addEventListener('pointerdown', e => { e.preventDefault(); const r = wheel.getBoundingClientRect(); if (hyp(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2) < r.width * 0.11) { sound?.horn(); if (!sound || !loud) say('Beep. Switch the sound on to hear it'); return; } wheel.setPointerCapture(e.pointerId); if (auto) self(false); hand = { id: e.pointerId, at: angle(e), a: car.steer * GRIP * 0.5 }; });
  wheel.addEventListener('pointermove', e => { if (hand?.id !== e.pointerId) return; const a = angle(e); hand.a = clamp(hand.a + turn(a - hand.at), -GRIP * 1.15, GRIP * 1.15); hand.at = a; }); for (const t of ['pointerup', 'pointercancel']) wheel.addEventListener(t, e => { if (hand?.id === e.pointerId) hand = null; });
  for (const [c, k] of [[brake, 'stop'], [gas, 'go']]) { c.addEventListener('pointerdown', e => { e.preventDefault(); c.setPointerCapture(e.pointerId); pedal[k] = 1; c.classList.add('down'); if (auto) self(false); }); for (const t of ['pointerup', 'pointercancel']) c.addEventListener(t, () => { pedal[k] = 0; c.classList.remove('down'); }); }
  let drag = null; map.addEventListener('click', () => { zoom = (zoom + 1) % 3; drawn = 0; });
  /** Dragging the view looks round. Pressing a building or a project's board shows its card. */
  function watch() {
    glass.addEventListener('pointerdown', e => { root.focus({ preventScroll: true }); glass.setPointerCapture(e.pointerId); drag = { x: e.clientX, y: e.clientY, a: glance, far: 0 }; }); glass.addEventListener('pointermove', e => { if (!drag) return; const d = e.clientX - drag.x; drag.far = Math.max(drag.far, Math.abs(d)); if (drag.far > 5) glance = clamp(drag.a - d / w * 2.6, -2.6, 2.6); });
    for (const t of ['pointerup', 'pointercancel']) glass.addEventListener(t, e => { const d = drag; drag = null; if (d && d.far <= 5 && t === 'pointerup') poke(e); });
  }
  function poke(e) {
    const r = glass.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top; if (flat) { const i = flat.at(px, py); if (i >= 0) card1(i); return; } if (!cam || !N) return; const m = cam.VP, [ox, oy] = N.org; let best = Infinity, got = null;
    const on = (x, y, z) => { const c = m[3] * x + m[7] * y + m[11] * z + m[15]; return c < 0.1 ? null : [(1 + (m[0] * x + m[4] * y + m[8] * z + m[12]) / c) * w / 2, (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / c) * vis / 2, c]; }, test = (x, z, half, y0, y1, what) => { const a = on(x - ox, y0, z - oy), b = on(x - ox, y1, z - oy); if (!a || !b || a[2] > best || a[2] > 130) return; const s = half * Math.abs(a[1] - b[1]) / Math.max(0.01, y1 - y0); if (px > a[0] - s && px < a[0] + s && py > b[1] - 3 && py < a[1] + 3) { best = a[2]; got = what; } };
    for (const o of N.house) test(o.x, o.y, Math.max(o.hx, o.hy) * 1.15, 0, o.h, () => card1(o.i)); for (const s of N.signs) if (s.kind === 'project') test(s.x, s.z, s.w, s.y - s.h, s.y + s.h, () => { here = null; arrive(s.isl); }); got?.();
  }
  function card1(i) { world.lit = i; show(houseCard(app, i, { show: end, close: () => away(true) }), G.name[i]); fade = 0; if (engine) look(); }

  /* ---------- starting and stopping ---------- */
  const finger = e => { if (e.pointerType === 'touch' && !touch) { touch = true; size(); } }, hide = () => { quiet(); if (loud) sound?.on(!document.hidden); }, grown = () => { clearTimeout(grown.t); grown.t = setTimeout(size, 90); }, sizes = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(grown), leaving = document.activeElement;
  /** Leaves the car. Nothing of the drive stays behind, and the map is as it was. */
  function end(i = -1) {
    if (!live) return; live = false; cancelAnimationFrame(raf); clearTimeout(grown.t); document.removeEventListener('keydown', key, true); document.removeEventListener('keyup', key, true); document.removeEventListener('visibilitychange', hide); window.removeEventListener('blur', quiet); window.removeEventListener('resize', grown); sizes?.disconnect(); sound?.end(); shop?.end(); tags?.end(); engine?.end(); root.remove(); done(typeof i === 'number' ? i : -1, leaving);
  }
  jot(); watch(); document.body.append(root); document.addEventListener('keydown', key, true); document.addEventListener('keyup', key, true); document.addEventListener('visibilitychange', hide); window.addEventListener('blur', quiet); window.addEventListener('resize', grown); root.addEventListener('pointerdown', finger, true); root.addEventListener('contextmenu', e => { if (e.target.tagName === 'CANVAS') e.preventDefault(); }); sizes?.observe(root); size();
  // Start on the way in to the chosen project, or else to the one nearest the middle of the map as it is on the screen.
  const chosen = roads.at.get(app.sel >= 0 ? G.repo[app.sel] : -1), near = roads.isl.reduce((a, b) => (hyp(b.x - view.cam.x, b.y - view.cam.y) - b.r < hyp(a.x - view.cam.x, a.y - view.cam.y) - a.r ? b : a)); if (app.sel >= 0) world.lit = app.sel; park(chosen || near); if (P.mode !== 'wide' || touch) away(true); root.focus({ preventScroll: true }); say('Starting the engine...', 60000); raf = requestAnimationFrame(frame);
  // The dashboard is on the screen first, because a graphics card can take a second or two to get ready.
  requestAnimationFrame(() => requestAnimationFrame(() => { if (!live) return; until = 0; build(); size(); }));
  return { end, el: root, car, roads, get state() { return { seen: seen.size, here: here?.name, auto: !!auto, level, flat: !!flat, outside, engine }; }, self, hop, park };
}
