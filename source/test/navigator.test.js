/** The road map: the sums and words of a route, and what its page is allowed to do. navigator-route.json is a real answer of the directions service, with some points left out. Map data (c) OpenStreetMap contributors, ODbL. */
import test from 'node:test'; import assert from 'node:assert/strict'; import { createHash } from 'node:crypto'; import { mkdtempSync, readFileSync, rmSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { build } from '../build.mjs';
import { needed, offGlass, onGlass, parted, place, readTile, world } from '../navigator/flat.js'; import { roadStyle } from '../navigator/style.js';
import { ahead, apart, drivesLeft, far, farWords, goesTo, isNight, lasts, makeRoute, number, onRoute, placeOf, pointAt, pointOf, towards, turnBetween, usesMiles, words } from '../navigator/route.js';
const answer = JSON.parse(readFileSync(new URL('./navigator-route.json', import.meta.url), 'utf8')).routes[0], route = makeRoute(answer), near = (a, b, by) => assert.ok(Math.abs(a - b) <= by, `${a} is not near ${b}`);
const step = (type, side, more = {}) => ({ type, side, name: '', ref: '', to: '', exits: '', exit: 0, after: 0, before: 0, ...more });

test('distances and directions on the ground', () => {
  near(apart([151.2153, -33.8568], [151.2107, -33.8523]), 656, 3); near(towards([0, 0], [1, 0]), 90, .01); near(towards([0, 1], [0, 0]), 180, .01); near(turnBetween(350, 10), 20, 1e-9); near(turnBetween(10, 350), -20, 1e-9); near(turnBetween(720 + 5, 0), -5, 1e-9);
});
test('a route: one line, and steps that know where they start', () => {
  near(route.length, answer.distance, 40); assert.equal(route.line.length, route.at.length); for (let i = 1; i < route.at.length; i++) assert.ok(route.at[i] > route.at[i - 1]);
  assert.deepEqual(route.steps.map(s => s.quiet), [true, false, false, false, true, true, false, false, false]); for (const s of route.steps.slice(0, -1)) assert.ok(apart(pointAt(route, s.start).p, s.place) < 2); assert.equal(route.steps.at(-1).start, route.length);
});
test('what comes next: names that only change get no sign, and the end is the end', () => {
  const at = m => ahead(route, m); assert.equal(words(at(0).step), 'At the end of the road, turn right onto Dorotheenstraße'); near(at(0).away, 194, 2); assert.equal(words(at(0).then), 'Turn right onto Wilhelmstraße');
  assert.equal(words(at(1000).step), 'Turn right onto Alexanderstraße', 'past two changes of name'); assert.equal(at(1000).step.lanes.length, 3); assert.equal(at(route.length).step.type, 'arrive'); assert.equal(at(route.length).left, 0); assert.equal(at(route.length).then, null);
  near(at(0).time, answer.duration, .1); let before = Infinity; for (let m = 0; m <= route.length; m += 50) { const a = at(m); assert.ok(a.time <= before + 1e-6 && a.away >= 0 && a.left >= 0); before = a.time; }
});
test('where on the route: snapped to it, not thrown ahead where it comes close to itself, and far off when it is another road', () => {
  const { p } = pointAt(route, 1200), r = onRoute(route, [p[0], p[1] + .00009], 1150); near(r.along, 1200, 3); near(r.off, 10, 1); assert.ok(onRoute(route, [13.39, 52.525], 1200).off > 500); near(onRoute(route, pointAt(route, 2900).p, 100).along, 2900, 2, 'somebody who joins it further on is found');
  // Out along a road and back the same way: the same point twice, and the one just passed is the right one.
  const there = makeRoute({ duration: 100, legs: [{ steps: [{ maneuver: { type: 'depart', location: [0, 0], bearing_before: 0, bearing_after: 90 }, geometry: { coordinates: [[0, 0], [.01, 0]] }, distance: 1112, duration: 50 }, { maneuver: { type: 'turn', modifier: 'uturn', location: [.01, 0], bearing_before: 90, bearing_after: 270 }, geometry: { coordinates: [[.01, 0], [0, 0]] }, distance: 1112, duration: 50 }, { maneuver: { type: 'arrive', location: [0, 0], bearing_before: 270, bearing_after: 0 }, geometry: { coordinates: [[0, 0], [0, 0]] }, distance: 0, duration: 0 }] }] });
  near(onRoute(there, [.002, 0], 200).along, 222, 2); near(onRoute(there, [.002, 0], 1950).along, 2002, 2); near(there.steps[1].start, 1112, 1);
});
test('a roundabout is one step, with the road it leaves on', () => {
  const g = (...c) => ({ coordinates: c }), r = makeRoute({ duration: 30, legs: [{ steps: [{ maneuver: { type: 'depart', location: [0, 0], bearing_before: 0, bearing_after: 0 }, geometry: g([0, 0], [0, .001]), distance: 111, duration: 10 }, { maneuver: { type: 'roundabout', modifier: 'left', exit: 2, location: [0, .001], bearing_before: 0, bearing_after: 300 }, geometry: g([0, .001], [-.0002, .0012]), distance: 30, duration: 5, driving_side: 'left' }, { name: 'Pacific Highway', ref: 'A1', maneuver: { type: 'exit roundabout', modifier: 'left', exit: 2, location: [-.0002, .0012], bearing_before: 20, bearing_after: 10 }, geometry: g([-.0002, .0012], [0, .003]), distance: 200, duration: 15, driving_side: 'left' }, { maneuver: { type: 'arrive', modifier: 'left', location: [0, .003], bearing_before: 0, bearing_after: 0 }, geometry: g([0, .003], [0, .003]), distance: 0, duration: 0 }] }] });
  assert.equal(r.steps.length, 3); assert.equal(words(r.steps[1]), 'At the roundabout, take the 2nd exit onto Pacific Highway'); assert.equal(r.steps[1].length, 230); assert.equal(r.steps[1].time, 20); assert.equal(r.steps[1].after, 10, 'the sign shows the way out, not the way in'); assert.ok(r.steps[1].left); assert.equal(words(r.steps[2]), 'Arrive. Your destination is on the left');
});
test('which side people drive on: the roundabout itself, then the country, then the clock, never the word of the service', () => {
  assert.deepEqual([['AU'], ['gb'], ['DE', 'Australia/Sydney'], ['US'], [undefined, 'Australia/Sydney'], [undefined, 'Europe/London'], [undefined, 'Europe/Berlin'], [undefined, undefined]].map(a => drivesLeft(...a)), [true, true, false, false, true, true, false, false]);
  // A roundabout on Bradleys Head Road in Sydney, as the service gives it: driving_side is wrong and the points go round clockwise.
  const c = [[151.244896, -33.839034], [151.244907, -33.839053], [151.24491, -33.839074], [151.244905, -33.839094], [151.244891, -33.839113], [151.24487, -33.839128], [151.244845, -33.839135], [151.244818, -33.839135], [151.244793, -33.839128]], leg = (points, side) => ({ duration: 9, legs: [{ steps: [{ driving_side: side, distance: 19, duration: 5, geometry: { coordinates: points }, maneuver: { type: 'roundabout', modifier: 'left', exit: 2, location: points[0], bearing_before: 209, bearing_after: 154 } }, { driving_side: side, distance: 0, duration: 0, geometry: { coordinates: [points[points.length - 1], points[points.length - 1]] }, maneuver: { type: 'arrive', location: points[points.length - 1], bearing_before: 285, bearing_after: 0 } }] }] });
  assert.equal(makeRoute(leg(c, 'right')).steps[0].left, true); assert.equal(makeRoute(leg([...c].reverse(), 'right'), true).steps[0].left, false); assert.equal(makeRoute(leg(c.slice(0, 2), 'right'), true).steps[0].left, true); assert.equal(makeRoute(leg(c.slice(0, 2), 'right')).steps[0].left, false);
});
test('the words of every kind of step', () => {
  for (const [s, t] of [[step('turn', 'left', { name: 'George Street' }), 'Turn left onto George Street'], [step('turn', 'uturn'), 'Make a U-turn'], [step('turn', 'sharp right'), 'Turn sharp right'], [step('turn', 'straight', { ref: 'A1; M1' }), 'Go straight on along A1'], [step('fork', 'slight left', { to: 'Wollongong, Canberra, Melbourne' }), 'Keep left towards Wollongong, Canberra'], [step('on ramp', 'right', { name: 'M4', to: 'M4: Parramatta' }), 'Take the ramp on the right towards Parramatta'], [step('off ramp', 'slight left', { exits: '12;13', to: 'Airport' }), 'Take exit 12 on the left towards Airport'], [step('merge', 'slight right', { name: 'Hume Motorway' }), 'Merge right onto Hume Motorway'], [step('continue', 'slight right', { name: 'Bridge Road' }), 'Bear right to stay on Bridge Road'], [step('new name', 'straight', { name: 'High Street' }), 'Go on along High Street'], [step('roundabout', 'left', { exit: 4 }), 'At the roundabout, take the 4th exit'], [step('roundabout turn', 'right', { name: 'Park Road' }), 'At the roundabout, turn right onto Park Road'], [step('depart', '', { after: 268, name: 'Mill Lane' }), 'Head west on Mill Lane'], [step('arrive', ''), 'Arrive at your destination'], [step('use lane', 'straight'), 'Go straight on'], [step('something new', ''), 'Go on']]) assert.equal(words(s), t);
  assert.equal(number(step('turn', '', { ref: 'B 2; B 5' })), 'B 2'); assert.equal(goesTo(step('turn', '', { to: 'A7: Bourke, Dubbo' })), 'Bourke, Dubbo');
});
test('distances and times as signs give them', () => {
  assert.deepEqual([4, 47, 296, 640, 1234, 9949, 9960, 48200].map(m => far(m).join(' ')), ['0 m', '50 m', '300 m', '650 m', '1.2 km', '9.9 km', '10 km', '48 km']); assert.deepEqual([30, 200, 1609, 40000].map(m => far(m, true).join(' ')), ['100 ft', '650 ft', '1.0 mi', '25 mi']);
  assert.equal(farWords(1000), '1 kilometre'); assert.equal(farWords(2500), '2.5 kilometres'); assert.equal(farWords(1609, true), '1 mile'); assert.deepEqual([20, 3000, 3600, 9000].map(lasts), ['1 min', '50 min', '1 h 00 min', '2 h 30 min']); assert.deepEqual(['en-AU', 'en-US', 'en-GB', 'de', undefined].map(usesMiles), [false, true, true, false, false]);
});
test('places: two lines for each, and a point typed by hand', () => {
  const f = (properties, c = [1, 2]) => placeOf({ properties, geometry: { coordinates: c } }); assert.deepEqual(f({ name: 'Sydney Opera House', housenumber: '2', street: 'Macquarie Street', district: 'Sydney', city: 'Sydney', state: 'New South Wales', country: 'Australia' }), { name: 'Sydney Opera House', where: '2 Macquarie Street, Sydney, New South Wales, Australia', p: [1, 2] }); assert.equal(f({ housenumber: '10', street: 'Main Road', city: 'Hobart' }).name, '10 Main Road'); assert.equal(f({}).name, 'Unnamed place');
  assert.deepEqual(pointOf(' -33.8568, 151.2153 ').p, [151.2153, -33.8568]); for (const t of ['12 George Street', '95, 10', '2000', '1.5.2, 3']) assert.equal(pointOf(t), null, t);
});
test('the lamp: day and night at a place, whatever the clock here says', () => {
  const sydney = [151.2, -33.87], berlin = [13.4, 52.52]; for (const [p, t, dark] of [[sydney, '2026-12-30T02:00Z', false], [sydney, '2026-12-30T08:50Z', false], [sydney, '2026-12-30T09:45Z', true], [sydney, '2026-12-30T18:20Z', true], [sydney, '2026-12-30T19:30Z', false], [berlin, '2026-12-30T06:30Z', true], [berlin, '2026-12-30T12:00Z', false], [berlin, '2026-12-30T16:00Z', true], [berlin, '2026-06-21T19:00Z', false], [[15, 78], '2026-12-30T12:00Z', true]]) assert.equal(isNight(p, new Date(t)), dark, `${p} ${t}`);
});

test('the old paper: every pattern on the map is one that paper.js draws, and the names of places and roads lie on top of it', () => {
  const made = [...readFileSync(new URL('../navigator/paper.js', import.meta.url), 'utf8').matchAll(/'(old-[a-z]+)':/g)].map(m => m[1]);
  for (const night of [false, true]) {
    const { layers } = roadStyle(night, { tiles: 'https://t' }, 'f/'), used = layers.map(l => l.paint?.['fill-pattern'] || l.paint?.['background-pattern']).filter(Boolean), at = id => layers.findIndex(l => l.id === id);
    assert.deepEqual([...new Set(used)].sort(), [...made].sort()); assert.equal(new Set(layers.map(l => l.id)).size, layers.length); assert.ok(at('bridge') < at('folds') && at('folds') < at('route-edge') && at('route') < at('grain')); assert.ok(layers.findIndex(l => l.type === 'symbol') > at('grain'), 'no crease or stain ever covers a name');
  }
});
/** Writes a small vector tile: what flat.js reads. */
const num = v => { const b = []; do { b.push(v % 128 + (v > 127 ? 128 : 0)); v = Math.floor(v / 128); } while (v); return b; }, part = (n, bytes) => [...num(n * 8 + 2), ...num(bytes.length), ...bytes], word = (n, t) => part(n, [...Buffer.from(t)]), whole = (n, v) => [...num(n * 8), ...num(v)], zig = v => (v < 0 ? -v * 2 - 1 : v * 2);
test('the flat map reads tiles: shapes, names, numbers and yes or no', () => {
  const road = part(2, [...part(2, [0, 0, 1, 1, 2, 2]), ...whole(3, 2), ...part(4, [9, ...num(zig(1024)), ...num(zig(2048)), 18, ...num(zig(8)), ...num(zig(-16)), ...num(zig(0)), ...num(zig(300))])]), area = part(2, [...whole(3, 3), ...part(4, [9, 0, 0, 18, ...num(zig(4096)), 0, 0, ...num(zig(4096)), 15])]);
  const tile = part(3, [...word(1, 'streets'), ...whole(15, 2), ...road, ...area, ...word(3, 'kind'), ...word(3, 'oneway'), ...word(3, 'lanes'), ...part(4, word(1, 'Straße')), ...part(4, whole(7, 1)), ...part(4, whole(6, zig(-3))), ...whole(5, 4096)]), { streets } = readTile(Uint8Array.from(tile).buffer);
  assert.deepEqual(streets, [{ facts: { kind: 'Straße', oneway: true, lanes: -3 }, type: 2, lines: [[[128, 256], [129, 254], [129, 291.5]]] }, { facts: {}, type: 3, lines: [[[0, 0], [512, 0], [512, 512], [0, 0]]] }]); assert.deepEqual(readTile(new ArrayBuffer(0)), {});
});
test('the flat map puts a place where it belongs, turned or not, and asks for no more tiles than it shows', () => {
  const v = { w: 800, h: 500, c: world([151.2153, -33.8568]), z: 15.3, b: 37, pad: { top: 200, bottom: 0, left: 0, right: 0 } }; onGlass(v, v.c).forEach((n, i) => near(n, [400, 350][i], 1e-6)); for (const p of [[0, 0], [791, 13]]) onGlass(v, offGlass(v, p)).forEach((n, i) => near(n, p[i], 1e-3));
  place(world([151.2153, -33.8568])).toArray().forEach((n, i) => near(n, [151.2153, -33.8568][i], 1e-9)); const up = onGlass({ ...v, b: 0 }, world([151.2153, -33.85])); near(up[0], 400, 1e-6); assert.ok(up[1] < 350, 'north is up'); const east = onGlass({ ...v, b: 90 }, world([151.23, -33.8568])); near(east[0], 400, 1e-6); assert.ok(east[1] < 350, 'driving east, east is up');
  assert.deepEqual(needed({ ...v, c: [.5, .5], z: 0, w: 300, h: 100, b: 0, pad: { ...v.pad, top: 0 } }), [[0, 0, 0]]); const list = needed(v); assert.ok(list.length < 12 && list.every(t => t[0] === 14) && list.some(t => t[1] === 15074 && t[2] === 9830), JSON.stringify(list));
});

test('the flat map turns the route grey up to the car and no further', () => {
  const trip = { line: [[0, 0], [4, 0], [4, 6]], far: [0, .4, 1] }; assert.deepEqual(parted({ ...trip, behind: 0 }), [[], trip.line]); assert.deepEqual(parted({ ...trip, behind: .2 }), [[[0, 0], [2, 0]], [[2, 0], [4, 0], [4, 6]]]);
  const [was, next] = parted({ ...trip, behind: .7 }); assert.deepEqual(was.slice(0, 2), [[0, 0], [4, 0]]); near(was[2][1], 3, 1e-9); assert.deepEqual(next, [was[2], [4, 6]]); assert.deepEqual(parted({ ...trip, behind: 1 })[1].at(-1), [4, 6]);
});

const hashes = (page, tag) => [...page.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'g'))].map(m => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`);
test('its page: a page of its own that no token reaches, with only its three services, the visit counter and no other counters', async () => {
  const out = mkdtempSync(join(tmpdir(), 'trunkline-')), AT = 'https://trunkline.moe.page/', TRACKER = 'https://blocksco-tracker.nicholas-tritsaris13.workers.dev'; await build({ out }); const f = n => readFileSync(join(out, n), 'utf8'), page = f('navigator/index.html'), js = f('app/navigator.js'), rules = Object.fromEntries(page.match(/Policy" content="([^"]*)"/)[1].split('; ').map(r => [r.split(' ')[0], r.split(' ').slice(1)]));
  assert.deepEqual(rules['default-src'], ["'none'"]); assert.deepEqual(rules['script-src'], [AT + 'app/navigator.js', AT + 'app/maplibre/maplibre-gl.mjs', ...hashes(page, 'script'), AT + 'app/trunkline-extra.js']); assert.deepEqual(rules['worker-src'], [AT + 'app/maplibre/maplibre-gl-worker.mjs']); assert.deepEqual(rules['style-src'].slice(2), hashes(page, 'style'));
  assert.deepEqual(rules['connect-src'], ['https://tiles.versatiles.org/tiles/', 'https://geocode.versatiles.org/api', 'https://routing.openstreetmap.de/routed-car/route/', AT + 'app/fonts/', TRACKER]); assert.ok(!/unsafe/.test(page.match(/Policy" content="([^"]*)"/)[1])); assert.ok(!/{{|__[A-Z]+__/.test(page + js));
  // The other counters record or watch the page they are on, and this one shows where people are and where they go.
  assert.ok(!/clarity\.ms|posthog\.com|googletagmanager|GTM-|phc_/.test(page + js)); assert.ok(!/workers\.dev/.test(js), 'the part that knows the position cannot name the counter'); assert.ok(!/localStorage\.setItem|document\.cookie|pushState|replaceState|location\.(hash|search)|sendBeacon/.test(js.replace(/localStorage\.setItem\('trunkline\.'/, '')), 'nothing about a trip is saved, or put in the address'); assert.ok(!/api\.github\.com/.test(page + js));
  // The page that takes tokens keeps its own rules: none of the three services is in them.
  for (const other of ['index.html', 'app/app.html']) assert.ok(!/versatiles|openstreetmap/.test(f(other).match(/Policy" content="([^"]*)"/)[1])); assert.match(page, /Your exact position, searches and routes are never logged\./); assert.ok(page.includes('class="ask"') && page.includes('trunkline-extra.js?v=')); rmSync(out, { recursive: true });
});
test('what people are told: the same list on both pages, and who gets what', () => {
  const logged = readFileSync(new URL('../js/logged.js', import.meta.url), 'utf8'), site = readFileSync(new URL('../js/site.js', import.meta.url), 'utf8'), own = readFileSync(new URL('../navigator/privacy.js', import.meta.url), 'utf8'), main = readFileSync(new URL('../navigator/main.js', import.meta.url), 'utf8');
  assert.match(site, /\.\.\.logged\(VISITS, false, !!LOGIN\)/); assert.match(own, /\.\.\.logged\(false, true\)/); assert.match(logged, /never the exact position from your device/); for (const who of ['VersaTiles', 'FOSSGIS']) assert.ok(own.includes(who)); assert.ok(main.includes('https://www.openstreetmap.org/copyright') && main.includes('https://www.openstreetmap.org/fixthemap'), 'the credit the map and the directions ask for');
});
