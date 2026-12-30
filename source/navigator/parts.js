/** The physical parts: signs, dials, drums and pins, drawn as SVG. Colours and shine that never change are in css/navigator.css. */
import { turnBetween } from './route.js';

export function s(tag, attrs = {}, ...kids) { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) e.setAttribute(k, v); e.append(...kids.flat().filter(k => k !== null && k !== undefined)); return e; }
const svg = (size, cls, ...kids) => s('svg', { viewBox: `0 0 ${size} ${size}`, class: cls, 'aria-hidden': 'true', focusable: 'false' }, ...kids);
const RAD = Math.PI / 180, spot = (x, y, r, deg) => [x + r * Math.sin(deg * RAD), y - r * Math.cos(deg * RAD)], at = p => p.map(v => v.toFixed(2)).join(' ');

/* ---------- arrows on signs ---------- */
/** A thick line that ends in an arrow head pointing `way` degrees from straight up. */
const arrow = (d, tip, way, w, size) => [s('path', { d, fill: 'none', stroke: 'currentColor', 'stroke-width': w, 'stroke-linejoin': 'round' }), s('path', { d: `M${at(spot(...tip, size, way))}L${at(spot(...tip, size * .82, way + 112))}L${at(spot(...tip, size * .82, way - 112))}Z`, fill: 'currentColor' })];
const faint = (d, w = 9) => s('path', { d, fill: 'none', stroke: 'currentColor', 'stroke-width': w, opacity: .32 });
const mirror = kids => s('g', { transform: 'matrix(-1 0 0 1 64 0)' }, kids);

/** Drawn for the right. Left is the same in a mirror. */
const SHAPES = {
  straight: (w, z) => arrow('M32 60V22', [32, 20], 0, w, z),
  'slight right': (w, z) => arrow('M24 60V42Q24 36 28 32L41 20', [41, 20], 46, w, z),
  right: (w, z) => arrow('M20 60V34Q20 25 29 25H42', [42, 25], 90, w, z),
  'sharp right': (w, z) => arrow('M18 60V24Q18 14 26 21L41 38', [41, 38], 138, w, z),
  uturn: (w, z) => arrow('M44 60V26Q44 12 31 12T18 26V40', [18, 40], 180, w, z),
};
function shape(side, w, z, left = false) {
  // Where people drive on the left, a U-turn goes round to the right.
  if (side === 'uturn') return left ? mirror(SHAPES.uturn(w, z)) : SHAPES.uturn(w, z);
  return /left/.test(side) ? mirror(SHAPES[side.replace('left', 'right')](w, z)) : (SHAPES[side] || SHAPES.straight)(w, z);
}

function roundabout(step) {
  // The way in is from below. The way out is wherever the road really goes, so the picture matches what the driver sees.
  let out = turnBetween(step.before, step.after); if (Math.abs(out) > 172) out = 172 * (step.left ? 1 : -1);
  const [x, y, r] = [32, 30, 13], a = spot(x, y, r, 180), b = spot(x, y, r, out), span = step.left ? (out + 180 + 360) % 360 : (180 - out + 360) % 360, end = spot(x, y, r + 11, out);
  return [s('circle', { cx: x, cy: y, r, fill: 'none', stroke: 'currentColor', 'stroke-width': 7, opacity: .32 }), ...arrow(`M32 62V${at(a).split(' ')[1]}A${r} ${r} 0 ${span > 180 ? 1 : 0} ${step.left ? 1 : 0} ${at(b)}L${at(end)}`, end, out, 7.5, 11)];
}
const flag = () => [s('path', { d: 'M18 60V8', stroke: 'currentColor', 'stroke-width': 5, fill: 'none', 'stroke-linecap': 'round' }), s('path', { d: 'M21 10H52V36H21Z', fill: 'currentColor' }), s('path', { d: 'M21 10H31.300V18.700H21ZM41.700 10H52V18.700H41.700ZM31.300 18.700H41.700V27.300H31.300ZM21 27.300H31.300V36H21ZM41.700 27.300H52V36H41.700Z', class: 'flag-dark' })];

/** The picture for one step of the route. */
export function stepSign(step) {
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
/** The lanes at a junction, as they are painted on the road. The ones to be in are bright. */
export function laneSigns(lanes, wanted) {
  if (lanes.length < 2 || lanes.every(l => l.valid)) return [];
  return lanes.map(l => { const own = l.indications.filter(x => x !== 'none'), best = own.find(x => x === wanted) || own.find(x => /left|right/.test(x) && wanted && x.split(' ').pop() === wanted.split(' ').pop()) || own[0] || 'straight', e = svg(64, l.valid ? 'lane good' : 'lane', shape(best, 9, 14)); return e; });
}

/* ---------- the instruments ---------- */
let ids = 0;
const shade = (id, stops, attrs = { x1: 0, y1: 0, x2: 0, y2: 1 }) => s('linearGradient', { id, ...attrs }, stops.map(([o, c]) => s('stop', { offset: o, 'stop-color': c })));

/** The speedometer. `set` takes kilometres an hour or miles an hour, whichever the dial was made for, or null when nobody knows. */
export function speedometer(miles) {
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

/** The counter in a dashboard: a row of drums with the digits printed on them. The last drum is tenths. */
export function drums(count) {
  const strips = Array.from({ length: count }, (_, i) => { const strip = document.createElement('span'); strip.className = 'strip'; for (const d of '0123456789') { const x = document.createElement('i'); x.textContent = d; strip.append(x); } const drum = document.createElement('span'); drum.className = i === count - 1 ? 'drum tenth' : 'drum'; drum.append(strip); return strip; });
  const el = document.createElement('span'); el.className = 'drums'; el.setAttribute('role', 'img'); el.append(...strips.map(x => x.parentNode));
  const set = (v, unit) => { const t = Math.max(0, Math.min(10 ** count - 1, Math.round(v * 10))), digits = String(t).padStart(count, '0'); strips.forEach((x, i) => { x.style.transform = `translateY(${-10 * digits[i]}%)`; }); el.setAttribute('aria-label', `${(t / 10).toFixed(1)} ${unit} to go`); };
  return { el, set };
}

/** The compass on the glass. Its card turns against the map, as a real one does against the car. */
export function compass() {
  const card = s('g', { class: 'card' }), id = 'rose' + ++ids; for (let d = 0; d < 360; d += 15) card.append(s('path', { d: `M${at(spot(50, 50, 37, d))}L${at(spot(50, 50, d % 90 ? (d % 45 ? 34 : 31) : 29, d))}`, stroke: '#2a3135', 'stroke-width': d % 45 ? 1 : 1.8 }));
  for (const [t, d] of [['N', 0], ['E', 90], ['S', 180], ['W', 270]]) { const p = spot(50, 50, 23, d), e = s('text', { x: p[0].toFixed(1), y: (p[1] + 4.3).toFixed(1), class: t === 'N' ? 'wind north' : 'wind' }); e.textContent = t; card.append(e); }
  card.append(s('path', { d: 'M50 32L55 50H45Z', fill: '#cf3b1e' }), s('path', { d: 'M50 68L55 50H45Z', fill: '#707a80' }), s('circle', { cx: 50, cy: 50, r: 3, fill: '#e9edee', stroke: '#3c4449' }));
  const el = s('svg', { viewBox: '0 0 100 100', 'aria-hidden': 'true', class: 'rose' }, s('defs', {}, shade(id, [[0, '#fbfcfc'], [.3, '#a5aeb4'], [.55, '#eaeeef'], [1, '#717b81']])), s('circle', { cx: 50, cy: 50, r: 48, fill: `url(#${id})`, stroke: '#434c52' }), s('circle', { cx: 50, cy: 50, r: 40, fill: '#f5f5ee', stroke: '#5b656b', 'stroke-width': 1.5 }), card, s('path', { d: 'M46.500 3.500H53.500L50 11Z', fill: '#cf3b1e' }), s('path', { d: 'M14 42A37 37 0 0 1 86 42Q50 26 14 42Z', fill: '#fff', opacity: .28 }));
  return { el, set: way => { card.style.transform = `rotate(${-way}deg)`; } };
}

/** The marker for the car. It lies flat on the map and points where the car is going. */
export function car() {
  const id = 'car' + ++ids; return s('svg', { viewBox: '0 0 72 72', class: 'car', 'aria-hidden': 'true' }, s('defs', {}, shade(id, [[0, '#ffffff'], [.5, '#c3cbd0'], [1, '#8b959b']]), shade(id + 'l', [[0, '#5aa0ee'], [1, '#1c5cb4']], { x1: 0, y1: 0, x2: 1, y2: 0 })),
    s('circle', { cx: 36, cy: 37.5, r: 32, fill: 'rgba(0,0,0,.28)' }), s('circle', { cx: 36, cy: 36, r: 31, fill: `url(#${id})`, stroke: '#39424a' }), s('circle', { cx: 36, cy: 36, r: 27.5, fill: '#f7f9f9', stroke: '#8a949b' }), s('path', { d: 'M36 8L50.500 58L36 48Z', fill: '#123f80' }), s('path', { d: 'M36 8L21.500 58L36 48Z', fill: `url(#${id}l)` }), s('path', { d: 'M36 8L50.500 58L36 48L21.500 58Z', fill: 'none', stroke: '#0c2f62', 'stroke-width': 1.8, 'stroke-linejoin': 'round' }));
}
/** A map pin with a round head. Red is where the trip ends and green is where it starts. */
export function pin(colour) {
  const id = 'pin' + ++ids, [a, b, c] = colour === 'red' ? ['#ff9c86', '#d8321a', '#7c1204'] : ['#a6ecc0', '#23824c', '#0c4a26'];
  return s('svg', { viewBox: '0 0 44 62', class: 'pin', 'aria-hidden': 'true' }, s('defs', {}, s('radialGradient', { id, cx: .36, cy: .3, r: .75 }, [[0, a], [.42, b], [1, c]].map(([o, k]) => s('stop', { offset: o, 'stop-color': k }))), shade(id + 'n', [[0, '#f4f6f7'], [.5, '#a6afb5'], [1, '#6c767c']], { x1: 0, y1: 0, x2: 1, y2: 0 })),
    s('ellipse', { cx: 27, cy: 58, rx: 13, ry: 3, fill: 'rgba(0,0,0,.32)' }), s('path', { d: 'M20.500 30H23.500L22.500 60L21.500 60Z', fill: `url(#${id}n)`, stroke: '#4b555b', 'stroke-width': .5 }), s('circle', { cx: 22, cy: 18, r: 15.5, fill: `url(#${id})`, stroke: c, 'stroke-width': .8 }), s('ellipse', { cx: 17, cy: 11.5, rx: 5, ry: 3.4, fill: '#fff', opacity: .75, transform: 'rotate(-32 17 11.500)' }));
}

/* ---------- symbols pressed into the keys ---------- */
const line = d => s('path', { d, fill: 'none', stroke: 'currentColor', 'stroke-width': 2.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }), solid = d => s('path', { d, fill: 'currentColor' });
const ICONS = {
  trip: () => [line('M7 5H25V27H7Z'), line('M11 11H21M11 16H21M11 21H17')], find: () => [line('M16 3V8M16 24V29M3 16H8M24 16H29'), s('circle', { cx: 16, cy: 16, r: 8, fill: 'none', stroke: 'currentColor', 'stroke-width': 2.6 }), s('circle', { cx: 16, cy: 16, r: 3, fill: 'currentColor' })],
  voice: () => [solid('M4 12H9L16 6V26L9 20H4Z'), line('M20 12Q23 16 20 20M24 8.500Q29.500 16 24 23.500')], night: () => [solid('M13 5Q6 10 6 16T13 27Q8 16 13 5Z'), solid('M13 5Q18 16 13 27Q22 26 22 16T13 5Z'), line('M25 8H30M25 13.500H30M25 19H30M25 24.500H30')],
  go: () => [solid('M16 3L28 28L16 22.500L4 28Z')], stop: () => [solid('M6 6H26V26H6Z')], swap: () => [line('M10 6V26M10 26L5 21M10 26L15 21M22 26V6M22 6L17 11M22 6L27 11')], back: () => [solid('M16 2L23 12H9Z'), line('M16 12V29')],
};
export const icon = name => s('svg', { viewBox: '0 0 32 32', class: 'ico', 'aria-hidden': 'true' }, ICONS[name]());
