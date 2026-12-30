/**
 * Old paper and faded ink. The map is a road atlas that has been in the glovebox for twenty years: grain in the paper,
 * creases where it was folded, ink worn off along them, and woods, water and buildings printed as little patterns.
 * All of it is drawn here once, so nothing has to be fetched, and all of it fits its own edges, so it can be laid side by side.
 */

/** The same "random" numbers every time, so that the paper looks the same on every visit. */
const dice = seed => () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
/** Soft blotches between -1 and 1, `cells` of them side by side, that meet at the edges. */
function blotches(size, cells, roll) {
  const g = Float32Array.from({ length: cells * cells }, () => roll() * 2 - 1), out = new Float32Array(size * size), at = Array.from({ length: size }, (_, i) => { const f = i * cells / size, a = Math.floor(f), t = f - a; return [a, (a + 1) % cells, t * t * (3 - 2 * t)]; });
  for (let y = 0; y < size; y++) { const [a, b, v] = at[y]; for (let x = 0; x < size; x++) { const [c, d, u] = at[x], top = g[a * cells + c] + (g[a * cells + d] - g[a * cells + c]) * u, low = g[b * cells + c] + (g[b * cells + d] - g[b * cells + c]) * u; out[y * size + x] = top + (low - top) * v; } }
  return out;
}
/** Shade as see-through colour: below 0 darkens the paper, above 0 lightens it. */
function shaded(size, night, shade) {
  const img = new ImageData(size, size), d = img.data, [dark, light, much] = night ? [[8, 4, 0], [226, 190, 130], .55] : [[92, 56, 14], [255, 249, 228], 1];
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i += 4) { const v = shade(x, y), c = v < 0 ? dark : light; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255 * Math.min(.95, v < 0 ? -v : v * much); }
  return img;
}

/** Four panels of a folded map. Between them run the creases, one fold up and one down, and the ink has come off along them. */
function folds(night) {
  const size = 768, half = size / 2, roll = dice(20011), big = blotches(size, 5, roll), mid = blotches(size, 17, roll), fine = blotches(size, 150, roll), TURN = Math.PI / half;
  // How far a point is from the nearest crease. The creases are not quite straight, and they fold up and down by turns.
  const crease = v => (v < half / 2 ? v : v < half * 1.5 ? v - half : v - size);
  const slope = Float32Array.from({ length: 400 }, (_, i) => { const a = i / 4; return .15 * Math.exp(-a / 13); }), fold = (d, up) => { const a = Math.abs(d); return (a < 99 ? (d * up < 0 ? 1 : -1) * slope[Math.floor(a * 4)] : 0) + (a < .8 ? -.34 : a < 1.9 ? (night ? .16 : .28) : 0); }, wave = Float32Array.from({ length: size }, (_, i) => Math.cos(i * TURN));
  return shaded(size, night, (x, y) => {
    const i = y * size + x, dx = crease(x + mid[y * size] * .9), dy = crease(y + mid[x] * .9), ux = wave[x] > 0 ? 1 : -1, uy = wave[y] > 0 ? 1 : -1, near = Math.min(Math.abs(dx), Math.abs(dy)), corner = Math.sqrt(dx * dx + dy * dy);
    if (fine[i] * .8 + mid[i] * .5 > .12 + near / 5 || fine[i] + mid[i] * .4 > .1 + corner / 17) return night ? .4 : .66; // worn through to the bare paper, less so at night, where it could pass for a road
    const stain = big[i] * .6 + mid[i] * .4; return wave[x] * .045 + wave[y] * .03 + fold(dx, ux) + fold(dy, uy) * .8 + (stain < -.18 ? (stain + .18) * .3 : stain * .06);
  });
}
/** What the paper is made of: specks, and fibres that lie every way. */
function grain(night) {
  const size = 512, roll = dice(77), soft = blotches(size, 128, roll), c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d'), img = shaded(size, night, (a, b) => { const r = roll(), s = soft[b * size + a]; return r > .994 ? -.34 : (r - .5) * .13 + s * .05; });
  x.putImageData(img, 0, 0); x.lineWidth = 1.1;
  for (let i = 0; i < 420; i++) { const a = roll() * size, b = roll() * size, w = roll() * 6.3, l = 7 + roll() * 16, bend = (roll() - .5) * 9; x.strokeStyle = i % 3 ? (night ? 'rgba(226,190,130,.09)' : 'rgba(255,250,232,.34)') : (night ? 'rgba(0,0,0,.25)' : 'rgba(96,62,20,.15)'); wrapped(size, size, a, b, 30, (p, q) => { x.beginPath(); x.moveTo(p, q); x.quadraticCurveTo(p + Math.cos(w) * l / 2 - Math.sin(w) * bend, q + Math.sin(w) * l / 2 + Math.cos(w) * bend, p + Math.cos(w) * l, q + Math.sin(w) * l); x.stroke(); }); }
  return x.getImageData(0, 0, size, size);
}
/** Draws something that sticks out over an edge on the other side too. */
function wrapped(w, h, x, y, reach, draw) { for (const a of [-w, 0, w]) for (const b of [-h, 0, h]) if (x + a > -reach && x + a < w + reach && y + b > -reach && y + b < h + reach) draw(x + a, y + b); }

/** The pictures for the paper and for what is printed on it. `make` draws one on a canvas (style.js). */
export function printed(night, make) {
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
