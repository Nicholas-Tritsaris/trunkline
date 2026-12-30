/** The test drive: roads that reach everything, signs that only say what is known, a car that can drive itself, and no calls to anywhere. */
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync, readdirSync } from 'node:fs'; import { unify } from '../core/unify.js'; import { layout } from '../core/layout.js';
import { Roads } from '../js/drive/roads.js'; import { World } from '../js/drive/world.js'; import { Car, Pilot, follow, onRoad } from '../js/drive/car.js'; import { factsOf, sentence, ticker } from '../js/drive/facts.js'; import { guide } from '../js/drive/nav.js';
const sample = JSON.parse(readFileSync(new URL('../data/sample.json', import.meta.url), 'utf8')).shards;
/** Made-up accounts: `sizes` says how many files each project has. */
const town = (sizes, meta = () => ({}), kind = 'repo') => sizes.map((n, r) => ({ v: 1, id: kind === 'gist' ? `g${r}` : `me/p${r}`, kind, sha: '', meta: { branch: 'main', private: false, fork: false, ...meta(r) }, dirs: [{ n: '', p: -1 }, { n: 'src', p: 0 }], files: Array.from({ length: n }, (_, f) => ({ n: `f${f}.js`, d: f % 2, s: 900 + f, l: 30 + f * 7 % 400, t: 'js', h: `${r}-${f}` })), links: [], pkgs: [], urls: n > 1 ? [[0, `github.com/me/p${(r + 3) % sizes.length}`, 1]] : [], provides: { pkgs: [], domains: [] }, submodules: [] }));
const place = shards => { const G = unify(shards), L = layout(G); return { G, L, roads: new Roads(G, L) }; };
const MAPS = { sample, one: town([4]), empty: town([0]), 'five empty ones': town([0, 0, 0, 0, 0]), two: town([30, 2]), gists: town([1, 1, 1, 1, 1, 1, 1], undefined, 'gist'), 'one giant among many': town([4000, ...Array(40).fill(3)]), many: town(Array(160).fill(12)) };

for (const [name, shards] of Object.entries(MAPS)) test(`Roads, ${name}: every project can be reached, and no road runs into the sea`, () => {
  const { roads } = place(shards), { isl, ways } = roads; assert.equal(isl.length, shards.length); assert.equal(roads.spread(isl[0]).size, isl.length);
  for (const q of isl) for (let a = 0; a < 6.28; a += 0.2) assert.ok(roads.land(q.x + Math.cos(a) * q.ring, q.y + Math.sin(a) * q.ring, 1)); for (const w of ways) for (let t = 0; t <= 1; t += 0.1) assert.ok(roads.land(w.ax + (w.bx - w.ax) * t, w.ay + (w.by - w.ay) * t, 0.5));
});
for (const name of ['sample', 'one', 'two', 'gists', 'five empty ones']) test(`Self-drive, ${name}: it stays on the road, hits nothing and gets round`, () => {
  const { G, L, roads } = place(MAPS[name]), world = new World(G, L, roads), q = roads.isl[0], p = q.ports[0], car = p ? new Car(q.x + Math.cos(p.ang) * (q.ring + 5), q.y + Math.sin(p.ang) * (q.ring + 5), p.ang + Math.PI) : new Car(q.x + q.ring + 0.86, q.y, Math.PI / 2), seen = new Set(), want = o => !seen.has(o.i);
  let N = world.gather(car.x, car.y, 200), stopped = null, wait = 0, grass = 0; const pilot = new Pilot(roads.trip(car, want), 9.5), ground = { land: (x, y, m) => roads.land(x, y, m), get solid() { return N.solid; }, road: (x, y) => onRoad(roads, N.near, x, y) };
  for (let i = 0; i < 60 * 150; i++) {
    const at = roads.island(car.x, car.y, 13); if (at) seen.add(at.i); const l = pilot.line, d = l.stop - pilot.i; let slow = Infinity;
    if (l.stop >= 0 && stopped !== l) { slow = Math.sqrt(Math.max(0, d - 0.6) * 4.4); if (d <= 1.2 || (car.v < 0.15 && d < 2.5)) { slow = 0; if (++wait > 30) { stopped = l; wait = 0; } } } else if (stopped === l && l.turn) { car.set(car.x - Math.sin(car.a) * 1.72, car.y + Math.cos(car.a) * 1.72, car.a + Math.PI); pilot.set(roads.trip(car, want)); } else if (l.stop < 0 ? pilot.left < 4 : pilot.i > l.stop + 6) pilot.set(roads.trip(car, want));
    const aim = pilot.aim(car.x, car.y, car.v); assert.ok(aim.off < 2.5, `strayed ${aim.off}`); car.step(1 / 60, follow(car, aim, slow), ground); assert.ok(!car.bang, 'hit something'); if (car.grass) grass++; if (Math.hypot(car.x - N.x, car.y - N.y) > 24) N = world.gather(car.x, car.y, 200);
  }
  assert.ok(grass < 30, `${grass} moments on the grass`); assert.ok(seen.size >= Math.min(roads.isl.length, 4), `saw ${seen.size}`); assert.ok(car.trip > 200);
});
test('The satnav finds the way from anywhere to anywhere', () => { const { roads } = place(sample), [a] = roads.isl; for (const b of roads.isl) { const g = guide(roads, { x: a.x + a.ring + 0.86, y: a.y, a: Math.PI / 2, v: 3 }, b); assert.ok(b === a ? g.here : /^(Left|Right) in [\d.]+ k?m to /.test(g.say), g.say); } });
test('Signs say what the project says, and otherwise only what is known', () => {
  const { roads } = place(town([5, 5, 0], r => (r === 0 ? { description: 'Sells <b>umbrellas</b>\u202e' } : r === 1 ? { description: 'P1!' } : {}))), [a, b, c] = roads.isl.map(q => factsOf(roads, q));
  assert.equal(a.what, 'Sells <b>umbrellas</b>'); assert.equal(a.source, 'GitHub'); assert.equal(sentence(b), 'No description yet. It is written in JavaScript.'); assert.equal(sentence(c), 'There are no files in it yet.'); assert.ok(ticker(c).every(t => typeof t === 'string' && t));
  const s = place(sample).roads, f = factsOf(s, s.isl.find(q => q.name === 'express')); assert.equal(f.what, 'Fast, unopinionated, minimalist web framework for Node.js.'); assert.match(f.source, /readme/i);
});
test('Projects hidden on the map are left out of the drive', () => { const { G, L } = place(sample), off = new Set([G.repos[0].root, G.repos[5].root]), r = new Roads(G, L, off); assert.equal(r.isl.length, sample.length - 2); assert.equal(r.spread(r.isl[0]).size, sample.length - 2); });
test('The drive asks nobody for anything', () => { const dir = new URL('../js/drive/', import.meta.url); for (const f of readdirSync(dir)) { const t = readFileSync(new URL(f, dir), 'utf8'); assert.ok(!/\bfetch\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|postMessage|localStorage|innerHTML|insertAdjacentHTML|importScripts/.test(t), f); assert.deepEqual([...t.matchAll(/https?:\/\/[^\s'"`)]+/g)].map(m => m[0]).filter(u => u !== 'http://www.w3.org/2000/svg'), [], f); } });
test('No tree stands in front of a sign', () => {
  const { G, L, roads } = place(sample), world = new World(G, L, roads); let looked = 0;
  for (const q of roads.isl.slice(0, 12)) { const N = world.gather(q.x + q.ring, q.y, 200); for (const s of N.signs) { if (!['project', 'exit', 'brown'].includes(s.kind)) continue; const a = s.turn + Math.PI / 2, nx = Math.cos(a), ny = Math.sin(a); looked++; for (let i = 0; i < N.trees.length; i += 8) { const dx = N.trees[i] + N.org[0] - s.x, dy = N.trees[i + 1] + N.org[1] - s.z, f = dx * nx + dy * ny; assert.ok(f < 0.5 || f > 13 || Math.abs(dy * nx - dx * ny) > s.w, `${s.key} is hidden`); } } }
  assert.ok(looked > 60);
});
