/**
 * Trunkline Navigator: a road map with directions, in the shape of a car navigator.
 *
 * Three services answer it (../navigator.json): one for the map, one for finding places and one for directions. The exact
 * position comes from the browser, only after somebody presses a key for it. It stays in this file's memory. It goes out in
 * one case: as the start of a route that somebody asks for, or that has to be worked out again on the way. It is never
 * given to the visit counter, written into the address of the page or saved.
 */
import * as maplibre from './maplibre/maplibre-gl.mjs';
import { h, fill, $, VERSION } from '../js/dom.js';
import { ahead, apart, drivesLeft, far, farWords, goesTo, isNight, lasts, makeRoute, number, onRoute, placeOf, pointAt, pointOf, road, towards, turnBetween, usesMiles, words } from './route.js';
import { driven, pictures, roadStyle } from './style.js';
import { car, compass, drums, icon, laneSigns, pin, speedometer, stepSign } from './parts.js';
import { roadPrivacy } from './privacy.js';

/* global __SERVICES__, outer */
const SERVICES = __SERVICES__, HERE = new URL('./', import.meta.url).href, calm = matchMedia('(prefers-reduced-motion: reduce)'), small = matchMedia('(max-width: 960px)');
const me = { on: false, watch: 0, fix: null, way: null, speed: null };
const trip = { from: null, to: null, route: null, along: 0, mode: 'idle', lost: 0, asked: 0, wait: 20000, told: new Map(), offered: null };
let map, blind = false, night = false, ownLight = false, miles = usesMiles(navigator.language), talk = true, follow = false, northUp = true, touched = 0, glide = null, zoom = 16.5;

/* ---------- words on the display ---------- */
const lcd = (one, two = '') => { $('lcd-1').textContent = one; $('lcd-2').textContent = two; };
const trouble = text => { $('trouble').textContent = text || ''; $('trouble').hidden = !text; if (text) lcd('Not yet', text); };
const driving = () => trip.mode === 'drive' || trip.mode === 'demo';

/* ---------- asking the services ---------- */
class Trouble extends Error { }
async function ask(url, who) {
  let res; try { res = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(20000) }); } catch { throw new Trouble(navigator.onLine === false ? 'There is no internet connection right now.' : `The ${who} did not answer. Try again in a moment.`); }
  if (res.status === 429) throw new Trouble(`The ${who} is busy. Wait a minute and try again.`);
  const j = await res.json().catch(() => null); if (!j) throw new Trouble(`The ${who} is not working right now. Try again later.`); return j;
}
/** Places by name. Those near the place at the other end of the trip come first, or near what the map shows. The service gets that to about 10 kilometres, and never the position itself. */
async function search(text, near) {
  const own = pointOf(text); if (own) return [own];
  const q = new URLSearchParams({ q: text, limit: '6', lang: 'en' }), c = near ? { lng: near[0], lat: near[1] } : map?.getZoom() > 7 ? map.getCenter() : null; if (c) { q.set('lat', c.lat.toFixed(1)); q.set('lon', c.lng.toFixed(1)); q.set('zoom', '9'); }
  const j = await ask(`${SERVICES.search}/api?${q}`, 'place search'); return (j.features || []).filter(f => f.geometry?.type === 'Point').map(placeOf);
}
/** Directions. The people who run the service ask for no more than one request a second. */
let last = 0;
async function directions(from, to, way = null) {
  const gap = last + 1100 - Date.now(); last = Date.now() + Math.max(0, gap); if (gap > 0) await new Promise(k => setTimeout(k, gap));
  const url = `${SERVICES.routes}/route/v1/driving/${[from, to].map(p => p.map(x => x.toFixed(6)).join(',')).join(';')}?steps=true&geometries=geojson&overview=false`, j = await ask(way === null ? url : `${url}&bearings=${Math.round(way)},70;`, 'directions service');
  if (way !== null && j.code !== 'Ok') return directions(from, to);
  if (j.code === 'NoRoute') throw new Trouble('There is no road between those two places.'); if (j.code === 'NoSegment') throw new Trouble('One of those places is too far from any road.');
  if (j.code !== 'Ok' || !j.routes?.length) throw new Trouble('The directions service could not find a way. Try another place nearby.');
  return makeRoute(j.routes[0], drivesLeft(trip.to?.country || trip.from?.country, Intl.DateTimeFormat().resolvedOptions().timeZone));
}

/* ---------- the map ---------- */
/** Before anybody says where they are, the map opens on their part of the world, going by the clock's time zone. */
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
/** A circle as wide as the browser says it can be wrong, while that is worth seeing. */
function drawRough() {
  const f = me.fix, r = f && me.on && f.near > 25 && trip.mode !== 'demo' ? f.near : 0, k = r / 111195, ring = Array.from({ length: 49 }, (_, i) => { const a = i / 24 * Math.PI; return f ? [f.p[0] + k * Math.sin(a) / Math.cos(f.p[1] * Math.PI / 180), f.p[1] + k * Math.cos(a)] : [0, 0]; });
  map.getSource('me')?.setData(r ? { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } } : { type: 'FeatureCollection', features: [] });
}
function setPin(which, p) { pins[which]?.remove(); delete pins[which]; if (p && !blind) pins[which] = new maplibre.Marker({ element: h('div', { class: 'stuck' }, pin(which === 'to' ? 'red' : 'green')), anchor: 'bottom', offset: [0, 3] }).setLngLat(p).addTo(map); }
function light(on) { if (night === on) return; night = on; document.body.classList.toggle('night', on); $('night').setAttribute('aria-pressed', String(on)); map?.setStyle(roadStyle(on, SERVICES, HERE + 'fonts/'), { diff: false }); }
/** The screen goes dark when the sun sets where the map is, until somebody presses the Night key. */
function lightByItself() { if (ownLight || !map) return; const c = me.fix && me.on ? me.fix.p : map.getZoom() > 5 ? map.getCenter().toArray() : null; if (c) light(isNight(c)); }

/** The car is about two thirds down the glass, so that more of the road ahead shows than of the road behind. */
const room = () => { const b = $('map').clientHeight; return northUp ? { top: 0, bottom: 0, left: 0, right: 0 } : { top: Math.round(b * .42), bottom: 0, left: 0, right: 0 }; };
const wantZoom = () => { const v = (me.speed ?? 8) * 3.6, away = trip.route ? ahead(trip.route, trip.along).away : 999, z = v < 45 ? 17 : v < 75 ? 16.3 : v < 95 ? 15.6 : 15; return (away < 260 ? Math.max(z, 16.9) : z) + bias; };

/* ---------- moving ---------- */
/** Positions come about once a second. In between, the car and the map glide from one to the next. */
function glideTo(next, ms) { const now = shown(); glide = { a: now || next, b: next, at: performance.now(), ms: calm.matches ? 0 : ms }; if (!ticking) { ticking = true; requestAnimationFrame(tick); } }
function shown() {
  if (!glide) return null; const { a, b, at, ms } = glide, k = ms ? Math.min(1, (performance.now() - at) / ms) : 1;
  if (b.along !== undefined && a.along !== undefined && b.route === a.route) { const along = a.along + (b.along - a.along) * k, q = pointAt(b.route, along), look = pointAt(b.route, Math.min(b.route.length, along + 12)); return { ...b, along, p: q.p, way: look.way }; }
  return { ...b, along: b.along, p: [a.p[0] + (b.p[0] - a.p[0]) * k, a.p[1] + (b.p[1] - a.p[1]) * k], way: a.way + turnBetween(a.way, b.way) * k };
}
let ticking = false, eye = 0, nose = null, held = false, bias = 0;
function tick() {
  const s = shown(); if (!s || !(me.on || trip.mode === 'demo')) { ticking = false; return; }
  if (!blind) {
    puck ||= new maplibre.Marker({ element: h('div', { class: 'puck' }, car()), rotationAlignment: 'map', pitchAlignment: 'map' }).setLngLat(s.p).addTo(map);
    nose = nose === null || calm.matches ? s.way : nose + turnBetween(nose, s.way) * .16; puck.setLngLat(s.p).setRotation(nose);
  }
  if (follow) {
    zoom += (wantZoom() - zoom) * .03; eye += turnBetween(eye, s.way) * .07; const target = driving() ? { zoom, pitch: northUp ? 0 : 52, bearing: northUp ? 0 : eye } : {};
    // While a finger or the mouse is down the map stays put, or it would never feel the drag begin.
    if (!easing && !held) map.jumpTo({ center: s.p, ...target, padding: driving() ? room() : { top: 0, bottom: 0, left: 0, right: 0 } });
  } else if (driving() && !follow && Date.now() - touched > 15000) look();
  if (performance.now() - glide.at > glide.ms + 4000 && !driving()) { ticking = false; return; } requestAnimationFrame(tick);
}
/** Brings the map back to the car, in one sweep, and then keeps it there. */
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
/** One position while a route is being driven: which part of it that is, or whether it is another road altogether. */
function onTheWay(p, ms) {
  const { route } = trip, r = onRoute(route, p, trip.along), wide = Math.max(35, Math.min(80, (me.fix?.near ?? 0) * 1.3));
  if (r.off <= wide) { trip.lost = 0; if (r.along > trip.along - 40) trip.along = r.along; glideTo({ p: pointAt(route, trip.along).p, along: trip.along, route, way: me.way ?? pointAt(route, trip.along).way }, ms); return progress(); }
  trip.lost++; glideTo({ p, way: me.way ?? glide?.b.way ?? 0 }, ms); if (trip.lost < 3) return; $('gantry').hidden = true; if (!trip.busy) lcd('Off the route', 'New directions in a moment'); if ((me.speed ?? 0) > 1) again(p);
}
/** Off the route. It is worked out again from here, at first 20 seconds apart at most and more slowly each time after. */
async function again(p) {
  if (trip.busy || Date.now() - trip.asked < trip.wait) return; trip.busy = true; trip.asked = Date.now(); trip.wait = Math.min(120000, trip.wait * 1.5); lcd('Another way', 'Working it out from here');
  try { const route = await directions(p, trip.to.p, me.way); if (trip.mode === 'drive') { useRoute(route); trip.along = onRoute(route, me.fix.p).along; trip.lost = 0; progress(); } } catch (e) { lcd('No new directions yet', e instanceof Trouble ? e.message : ''); } finally { trip.busy = false; }
}

/* ---------- the road sign, the counter and the voice ---------- */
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
/** Each turn is said twice: once in good time, once just before it. A long stretch is said as well, so that silence does not worry anybody. */
function tellNext(a) {
  const v = Math.max(5, trip.mode === 'demo' ? trip.pace : me.speed ?? 8), said = trip.told.get(a.next) || 0, text = words(a.step), soon = a.then && a.thenAway < 160 && a.step.type !== 'arrive' ? `, then ${words(a.then)[0].toLowerCase()}${words(a.then).slice(1)}` : '', near = Math.max(45, v * 7), early = Math.max(300, v * 32), told = n => trip.told.set(a.next, n);
  if (said < 3 && a.away <= near) { told(3); if (a.step.type !== 'arrive') speak(text + soon); } else if (said < 2 && a.away <= early && a.away > near * 1.8) { told(2); speak(`In ${farWords(a.away, miles)}, ${text[0].toLowerCase()}${text.slice(1)}${soon}`); } else if (!said && a.away > Math.max(2500, early * 2)) { told(1); speak(`Go on for ${farWords(a.away, miles)}`); }
}
/** Only voices that live on the device are used. The others would send every street name to whoever makes them. */
const voice = () => { const all = (window.speechSynthesis?.getVoices() || []).filter(v => v.localService && /^en/i.test(v.lang)); return all.find(v => v.lang.replace('_', '-') === navigator.language) || all.find(v => v.default) || all[0] || null; };
function speak(text) { if (!talk || !window.speechSynthesis) return; const v = voice(); if (!v) return; const u = new SpeechSynthesisUtterance(text); u.voice = v; u.lang = v.lang; if (trip.mode === 'demo') speechSynthesis.cancel(); speechSynthesis.speak(u); }

/* ---------- a trip ---------- */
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
/** More than one place has that name, so they are listed. Pressing one goes on from there. */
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
    // A place can be far from any road, or right above a tunnel, and the nearest road is not always the right one. So it says where the route really starts and ends.
    const line = route.line, say = (does, s, p, place) => { const gap = apart(p, place.p), r = road(s); return gap > 100 ? `The route ${does}${r ? ` on ${r},` : ''} about ${farWords(gap, miles)} from ${place.mine ? 'you' : place.name}.` : ''; };
    const note = [say('starts', route.steps[0], line[0], from), say('ends', route.steps[route.steps.length - 1], line[line.length - 1], to)].filter(Boolean).join(' '); $('trouble').textContent = note; $('trouble').hidden = !note;
  } catch (e) { if (own === turn) { trouble(e instanceof Trouble ? e.message : 'That did not work. Try again.'); if (!(e instanceof Trouble)) console.error(e); board(true); } } finally { if (own === turn) $('plan').disabled = false; }
}
/** The whole route on the glass, with room for the pins. */
function whole() { map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 }); const b = new maplibre.LngLatBounds(); for (const p of trip.route.line) b.extend(p); map.fitBounds(b, { padding: { top: 84, bottom: 48, left: 56, right: 84 }, pitch: 0, bearing: 0, maxZoom: 16.5, duration: calm.matches ? 0 : 1100 }); }

let lock = null, timer = 0;
/** Keeps the screen from switching off on the way. Browsers take it back whenever the page is hidden. */
async function awake() { try { if (driving() && !lock && document.visibilityState === 'visible') { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } } catch { } }
async function drive() {
  if (!trip.route) return; trouble(''); if (talk) window.speechSynthesis?.speak(new SpeechSynthesisUtterance(''));   // iPhones only let a page speak later if it spoke at a press
  try { await findMe(true, true); } catch (e) { trouble(e.message); board(true); return; }
  // Somebody who planned a trip from elsewhere, or who has moved since, gets the way from where they are now.
  const r = onRoute(trip.route, me.fix.p); if (r.off > 60) { lcd('Finding the way', 'from where you are'); try { useRoute(await directions(me.fix.p, trip.to.p, null)); } catch (e) { trouble(e.message); board(true); return; } }
  trip.along = onRoute(trip.route, me.fix.p).along; begin('drive'); onTheWay(me.fix.p, 0); look();
}
function begin(mode) { northUp = false; bias = 0; nose = null; trip.wait = 20000; trip.asked = 0; glide = null; phase(mode); setPin('from', null); board(false); speak(mode === 'demo' ? 'This is a demo.' : 'Follow the road signs.'); awake(); }
/** The same trip without leaving the chair: a car that keeps to the route, at four times the speed. */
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

/* ---------- the keys ---------- */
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

/** Without WebGL 2 there is no picture of the roads, but finding places, the directions and the voice need none. This takes the map's place there and does nothing. */
function noMap() {
  blind = true; const none = () => null; map = new Proxy({}, { get: (_, what) => (what === 'getZoom' ? () => 0 : none) });
  $('map').append(h('p', { class: 'no-map' }, h('strong', null, 'This browser cannot draw the map'), ' It has WebGL 2 switched off or does not have it. Finding places and directions still work.')); document.body.classList.add('blind'); lcd('No map here', 'Directions still work');
}
function open() {
  try { map = new maplibre.Map({ container: 'map', style: roadStyle(false, SERVICES, HERE + 'fonts/'), ...firstView(), attributionControl: false, maxPitch: 60, minZoom: 1.2, maxZoom: 19.5, dragRotate: true, fadeDuration: calm.matches ? 0 : 200, locale: { 'Map.Title': 'Road map' } }); } catch (e) { console.warn(e); return noMap(); }
  map.setMissingStyleImageResolver(id => { const p = pictures(night)[id]; if (p && !map.hasImage(id)) map.addImage(id, p[0], p[1]); }); map.on('style.load', dress); map.on('rotate', () => rose.set(map.getBearing())); map.on('moveend', () => { if (!driving()) lightByItself(); }); setInterval(lightByItself, 240000);
  for (const e of ['dragstart', 'wheel', 'rotatestart', 'pitchstart', 'zoomstart']) map.on(e, x => { if (x.originalEvent) letGo(); });
  let bad = 0; map.on('error', e => { if (/tile|fetch|load/i.test(String(e.error?.message)) && Date.now() - bad > 30000) { bad = Date.now(); if (!driving()) lcd('Part of the map is missing', navigator.onLine === false ? 'There is no internet connection' : 'The map service did not answer'); } });
  // Press and hold, or the right button of a mouse: go to that place.
  let hold = 0; const here = at => { if (driving()) return; const p = map.unproject(at), place = { name: `${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}`, where: 'A point on the map', p: [p.lng, p.lat] }; choose('to', place); setPin('to', place.p); trip.route = null; drawRoute(); phase('idle'); lcd('Go here?', 'Press Get directions'); trouble(''); board(true); };
  map.on('contextmenu', e => here(e.point)); map.on('mousedown', () => { held = true; }); addEventListener('mouseup', () => { held = false; }); map.on('touchstart', e => { held = true; clearTimeout(hold); if (e.points.length === 1) hold = setTimeout(() => here(e.point), 650); }); for (const e of ['touchend', 'touchcancel']) map.on(e, () => { held = false; }); for (const e of ['touchmove', 'touchend', 'touchcancel', 'movestart']) map.on(e, () => clearTimeout(hold));
}
document.fonts?.load('800 15px "Overpass Sign"').catch(() => { }).finally(() => { wire(); open(); });
