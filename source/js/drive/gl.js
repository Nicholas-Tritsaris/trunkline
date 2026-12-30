/**
 * Draws the test drive's world with WebGL. Nothing is loaded from anywhere: every shape, surface and shade is made here.
 * The ground is flat, so it is painted in layers without depth, like a map. Everything that stands on it is drawn after that, with depth.
 */
const COMMON = `
precision highp float;
uniform vec3 uEye, uSun, uSunC, uSky, uFog, uGnd; uniform vec4 uCar; uniform vec2 uFar; uniform float uNight, uTime, uBeam; uniform sampler2D uNoise;
vec3 haze(vec3 c, vec3 p) { float d = length(p - uEye), f = smoothstep(uFar.x, uFar.y, d); return mix(c, uFog, f); }
/* The two headlamps, as one warm cone on whatever stands or lies in it. */
float beam(vec3 p, vec3 n) { vec3 d = p - vec3(uCar.x, .3, uCar.y); float l = length(d); d /= max(l, .001); float c = dot(d, normalize(vec3(uCar.z, -.05, uCar.w))); return uBeam * smoothstep(.84, .97, c) * (1. / (1. + l * l * .0035)) * (.35 + .65 * max(0., -dot(n, d))) * smoothstep(.4, 1.6, l); }
vec3 light(vec3 a, vec3 n, vec3 p) { float s = max(0., dot(n, uSun)), h = .5 + .5 * n.y; return a * (uSunC * s + mix(uGnd, uSky, h) + vec3(1., .92, .74) * beam(p, n) * 1.5); }
`;
const VERT = `precision highp float; uniform mat4 uVP; `;
const STD = '#extension GL_OES_standard_derivatives : enable\n';

const SRC = {
  sky: { a: ['aP'], v: `precision highp float; attribute vec2 aP; varying vec2 vP; void main() { vP = aP; gl_Position = vec4(aP, .9999, 1.); }`, f: COMMON + `
varying vec2 vP; uniform vec3 uRight, uUp, uFwd; uniform vec4 uLens; uniform vec3 uTop;
void main() {
  vec3 d = normalize(uFwd + uRight * (vP.x + uLens.z) * uLens.x + uUp * (vP.y + uLens.w) * uLens.y); float h = max(0., d.y);
  vec3 c = mix(uFog, uTop, 1. - exp(-h * 3.4)); float s = max(0., dot(d, uSun));
  c += uSunC * (pow(s, 900.) * 3. + pow(s, 24.) * .12) * (1. - uNight * .8);
  if (d.y > .012) { vec2 q = d.xz / (d.y + .12); float n = texture2D(uNoise, q * .055 + uTime * .0006).r * .62 + texture2D(uNoise, q * .17 + .3 - uTime * .0009).g * .28 + texture2D(uNoise, q * .5).b * .1, k = smoothstep(.5, .72, n) * smoothstep(.012, .2, d.y); c = mix(c, mix(uFog, vec3(1.), .55) * (1. - uNight * .86) * (.84 + .3 * smoothstep(.75, .5, n)), k * .85); }
  if (uNight > .01 && d.y > 0.) { vec2 p = d.xz / (d.y + .35) * 64., g = floor(p), o = fract(sin(vec2(dot(g, vec2(12.99, 78.23)), dot(g, vec2(39.35, 11.13)))) * 43758.5); float r = fract(o.x * 91.7 + o.y * 17.3), z = length(p - g - .25 - o * .5); c += vec3(.9, .94, 1.) * step(.955, r) * (.25 + .75 * fract(r * 97.)) * smoothstep(.13, .02, z) * uNight * smoothstep(.05, .35, d.y); } /* stars */
  gl_FragColor = vec4(c, 1.);
}` },
  sea: { a: ['aP'], v: VERT + `attribute vec2 aP; varying vec3 vW; uniform vec4 uSea; void main() { vW = vec3(aP.x * uSea.z + uSea.x, uSea.w, aP.y * uSea.z + uSea.y); gl_Position = uVP * vec4(vW, 1.); }`, f: COMMON + `
varying vec3 vW; uniform vec2 uOrg; uniform vec3 uTop;
void main() {
  vec2 p = vW.xz + uOrg; float d = length(vW - uEye), k = 1. / (1. + d * .012);
  vec2 a = texture2D(uNoise, p * .021 + uTime * vec2(.006, .004)).rg - .5, b = texture2D(uNoise, p * .083 - uTime * vec2(.011, .007)).gb - .5, e = texture2D(uNoise, p * .31 + uTime * .02).rg - .5; vec3 n = normalize(vec3((a.x * .5 + b.x * .42 + e.x * .3) * k, 1., (a.y * .5 + b.y * .42 + e.y * .3) * k));
  vec3 v = normalize(uEye - vW), r = reflect(-v, n); r.y = abs(r.y); float f = .05 + .95 * pow(1. - max(0., dot(n, v)), 4.2);
  vec3 sky = mix(uFog, uTop, 1. - exp(-r.y * 2.6)), deep = mix(vec3(.10, .27, .37), vec3(.16, .38, .45), a.x + .5) * (1. - uNight * .85), c = mix(deep, sky, clamp(f, 0., 1.) * .8);
  c += uSunC * pow(max(0., dot(r, uSun)), 260.) * 1.6 * (1. - uNight * .7) + vec3(1., .92, .74) * beam(vW, vec3(0., 1., 0.)) * .1; gl_FragColor = vec4(haze(c, vW), 1.);
}` },
  /* Every shape on the ground: a0 where its rectangle lies, a1 its turn, kind, surface and a spare number, a2 and a3 the shape itself. */
  ground: { a: ['aP', 'a0', 'a1', 'a2', 'a3'], v: VERT + `attribute vec2 aP; attribute vec4 a0, a1, a2, a3; varying vec3 vW; varying vec4 vA, vB, vC; uniform float uLift;
void main() { float c = cos(a1.x), s = sin(a1.x); vec2 q = aP * a0.zw; vW = vec3(a0.x + q.x * c - q.y * s, uLift, a0.y + q.x * s + q.y * c); vA = a1; vB = a2; vC = a3; gl_Position = uVP * vec4(vW, 1.); }`, f: STD + COMMON + `
varying vec3 vW; varying vec4 vA, vB, vC; uniform vec2 uOrg; uniform float uMode;
float line(float v, float w, float px) { return clamp((w - abs(v)) / px + .5, 0., 1.); }
float dash(float u, float every, float on, float px) { return clamp((on * .5 - abs(fract(u / every) - .5) * every) / px + .5, 0., 1.); }
void main() {
  vec2 p = vW.xz; float px = max(.0008, length(fwidth(p)) * .7), sd, u, v, m = floor(vA.z + .5);
  if (vA.y < .5) { vec2 d = p - vB.xy; float r = length(d); sd = max(r - vB.w, vB.z - r); v = r - (vB.z + vB.w) * .5; u = atan(d.y, d.x) * (vB.z + vB.w) * .5; }
  else { vec2 d = vB.zw - vB.xy; float l = max(length(d), .0001); d /= l; vec2 q = p - vB.xy; u = dot(q, d); v = d.x * q.y - d.y * q.x; sd = vA.y < 1.5 ? length(vec2(max(0., max(-u, u - l)), v)) - vC.x : max(abs(v) - vC.x, max(-u, u - l)); }
  if (uMode > .5) { float k = clamp(-sd / vC.x, 0., 1.); gl_FragColor = vec4(vec3(1., .78, .42) * k * k * vC.y * (1. - smoothstep(uFar.x, uFar.y, length(vW - uEye))), 0.); return; }
  float al = clamp(.5 - sd / px, 0., 1.); if (al <= 0.) discard;
  vec2 w = p + uOrg; vec4 n1 = texture2D(uNoise, w * .013), n2 = texture2D(uNoise, w * .11), n3 = texture2D(uNoise, w * .9); vec3 c; float grain = n3.r - .5;
  if (m < .5) { c = mix(vec3(.80, .72, .54), vec3(.88, .81, .65), n2.r) + grain * .09; c = mix(c * .66, c, smoothstep(0., 1.3, -sd)); }
  else if (m < 1.5) { c = mix(vec3(.29, .43, .17), vec3(.44, .55, .24), smoothstep(.3, .7, n1.g * .6 + n2.r * .4)); c = mix(c, vec3(.55, .56, .30), smoothstep(.62, .8, n1.b) * .5) + (n3.g - .5) * .11; c = mix(vec3(.70, .66, .45), c, smoothstep(0., .9, -sd)); }
  else if (m < 2.5) { /* a district: paved, with a street between each two rows of files, and a kerb round it */
    c = vec3(.70, .67, .61) + (n2.g - .5) * .09 + grain * .05; vec2 g = abs(fract(w * .8) - .5); float t = 1. - smoothstep(0., .06 + px, .5 - max(g.x, g.y)); c *= 1. - t * .13 * clamp(.25 / px, 0., 1.);
    if (vC.x > .1) { float y = p.y - vB.y - vC.y, k = (fract(y / vC.x + .5) - .5) * vC.x, on = line(k, vC.z, px); vec3 as = vec3(.245, .25, .262) + grain * .07 + (n2.b - .5) * .05; as = mix(as, vec3(.80, .79, .74), line(k, .045, px) * dash(p.x + uOrg.x, 3.2, 1.3, px) * .8); c = mix(mix(c, vec3(.52, .51, .48), line(abs(k) - vC.z, .09, px)), as, on); }
    c = mix(c, vec3(.83, .82, .78), 1. - smoothstep(0., .2, -sd)); }
  else if (m < 6.5) { /* asphalt: 3 main road, 4 bridge, 5 plain, 6 side street */
    c = vec3(.235, .24, .252) + grain * .085 + (n2.r - .5) * .055; float hw = vA.y < .5 ? (vB.w - vB.z) * .5 : vC.x, wear = exp(-pow((abs(v) - .86) / .5, 2.)); c *= 1. - wear * .10;
    vec3 white = vec3(.90, .89, .84) - n2.g * .14, yel = vec3(.93, .72, .18);
    if (m < 3.5) { c = mix(c, white, line(abs(v) - hw + .2, .05, px)); c = mix(c, white, line(v, .05, px) * dash(u, 4., 1.7, px)); }
    else if (m < 4.5) { float e = vC.x - .5; c = mix(c, vec3(.60, .60, .58) + grain * .06, step(e, abs(v))); c = mix(c, yel, line(abs(v) - e + .2, .05, px)); c = mix(c, white, line(v, .05, px) * dash(u, 4., 1.7, px)); }
    else if (m > 5.5) { c = mix(c, vec3(.62, .61, .58), line(abs(v) - hw + .08, .09, px)); c = mix(c, white, line(v, .035, px) * dash(u, 3.2, 1.2, px) * .8); } }
  else if (m < 7.5) { float t = vC.y + n2.r * .5; al *= smoothstep(1.4, 0., abs(sd + .7)) * (.35 + .35 * sin(uTime * .8 + n1.r * 20.)); c = vec3(.95, .98, 1.); }
  else if (m < 8.5) { c = vec3(.50, .49, .46); }
  else if (m < 9.5) { c = vec3(.88, .87, .82) - n2.g * .14; } /* white paint */
  else { float k = smoothstep(0., .7, clamp(-sd / vC.x, 0., 1.)); gl_FragColor = vec4(.05, .07, .12, k * .40 * (1. - uNight * .8) * (1. - smoothstep(uFar.x * .5, uFar.y * .7, length(vW - uEye)))); return; } /* the shadow of a tree */
  c = light(c, vec3(0., 1., 0.), vW); gl_FragColor = vec4(haze(c, vW), al);
}` },
  /* The shadow of a box, laid on the ground. aP is a corner; z says whether it is the shifted one. */
  shade: { a: ['aP', 'a0', 'a1'], v: VERT + `attribute vec3 aP; attribute vec4 a0, a1; uniform vec2 uCast; varying vec3 vW; void main() { float c = cos(a1.y), s = sin(a1.y); vec2 q = aP.xy * a0.zw; q = vec2(q.x * c - q.y * s, q.x * s + q.y * c) + aP.z * uCast * a1.x; vW = vec3(a0.x + q.x, 0., a0.y + q.y); gl_Position = uVP * vec4(vW, 1.); }`, f: COMMON + `varying vec3 vW; uniform float uDark; void main() { gl_FragColor = vec4(.05, .07, .12, uDark * (1. - smoothstep(uFar.x * .5, uFar.y * .9, length(vW - uEye)))); }` },
  /* Files. a0 middle and half size, a1 height, ridge, seed and lit, a2 colour. Part: 0 wall, 1 roof, 2 gable. */
  house: { a: ['aP', 'aN', 'a0', 'a1', 'a2'], v: VERT + `attribute vec4 aP; attribute vec3 aN; attribute vec4 a0, a1; attribute vec3 a2; varying vec3 vW, vN, vC; varying vec4 vU; varying vec4 vI;
void main() {
  float over = aP.w > .5 && aP.w < 1.5 && a1.y > .01 ? 1.09 : 1.; vec3 q = vec3(aP.x * a0.z * over, aP.y * a1.x, aP.z * a0.w * over); if (aP.w > .5) q.y = a1.x + (aP.y - 1.) * a1.y - (over > 1. && abs(aP.z) > .5 ? a1.y * .09 : 0.);
  vN = aP.w > .5 && aP.w < 1.5 ? normalize(vec3(0., a0.w, a1.y * aN.z)) : aN; vW = vec3(a0.x + q.x, q.y, a0.y + q.z); float w = abs(aN.x) > .5 ? a0.w : a0.z; vU = vec4(abs(aN.x) > .5 ? q.z : q.x, q.y, w, aP.w); vI = vec4(a1.x, a1.y, a1.z, a1.w); vC = a2; gl_Position = uVP * vec4(vW, 1.);
}`, f: STD + COMMON + `
varying vec3 vW, vN, vC; varying vec4 vU, vI; uniform vec2 uOrg; uniform vec3 uTop;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  vec3 n = normalize(vN), v = normalize(uEye - vW), c, glow = vec3(0.); float px = max(.001, length(fwidth(vU.xy)) * .7), grain = texture2D(uNoise, (vW.xy + vW.zz * .7 + uOrg) * .7).r - .5, lum = dot(vC, vec3(.3, .59, .11));
  if (vU.w > .5 && vU.w < 1.5) {
    if (vI.y > .01) { float t = fract(vW.y * 3.4); c = mix(vC * .55, vec3(.45, .22, .16), .45) * (.82 + .25 * smoothstep(0., .35, t) * clamp(.12 / px, 0., 1.)) + grain * .08; }
    else { vec2 e = vec2(vU.z - abs(vU.x), 1.); c = vec3(.46, .46, .45) + grain * .13; vec2 q = abs(vW.xz - vW.xz); c = mix(c, vC * .5 + .3, step(vU.z - .22, abs(vU.x))); }
  } else {
    float style = floor(vI.z * 3.), fh = 1.22, W = vU.z * 2.; vec3 brick = mix(vC, vec3(.62, .36, .27), .42), stone = mix(vC, vec3(.86, .83, .76), .50), panel = mix(vC, vec3(.74, .77, .80), .34); c = style < .5 ? brick : style < 1.5 ? stone : panel; c += grain * .10;
    if (style < .5) { vec2 b = vec2(vU.x * 2.6, vU.y * 7.); b.x += .5 * mod(floor(b.y), 2.); vec2 g = abs(fract(b) - .5); c *= 1. - .16 * step(.44, max(g.x, g.y)) * clamp(.035 / px, 0., 1.); }
    float fl = floor(vU.y / fh), fy = fract(vU.y / fh), nb = max(1., floor(W / 1.25)), bx = (vU.x / W + .5) * nb, bi = floor(bx), fx = fract(bx), near = clamp(.30 / px - .35, 0., 1.);
    bool top = vU.y > vI.x - .16, shop = fl < .5 && vI.x > 2.; vec2 a = shop ? vec2(.08, .10) : style > 1.5 ? vec2(.06, .30) : vec2(.22, .26), z = shop ? vec2(.92, .62) : style > 1.5 ? vec2(.94, .84) : vec2(.78, .80); vec2 ex = vec2(px * nb / W, px / fh);
    float win = smoothstep(a.x - ex.x, a.x + ex.x, fx) * (1. - smoothstep(z.x - ex.x, z.x + ex.x, fx)) * smoothstep(a.y - ex.y, a.y + ex.y, fy) * (1. - smoothstep(z.y - ex.y, z.y + ex.y, fy)); if ((fl + 1.) * fh > vI.x + .02 || vU.w > 1.5 || top) win = 0.;
    float mean = (z.x - a.x) * (z.y - a.y) * ((fl + 1.) * fh > vI.x ? 0. : 1.); win = mix(mean, win, near);
    vec3 r = reflect(-v, n); float f = .16 + .7 * pow(1. - max(0., dot(n, v)), 3.); vec3 glass = mix(vec3(.10, .15, .19) * (1. - uNight * .7), mix(uFog, uTop, clamp(r.y * 1.6, 0., 1.)), f) ; float on = step(.42, hash(vec2(bi + vI.z * 91., fl + floor(n.x * 3. + n.z * 7.)))); on = mix(.55, on, near);
    float frame = win * (1. - smoothstep(0., .05, min(min(fx - a.x, z.x - fx), (min(fy - a.y, z.y - fy)) * .9))) * near; if (shop && bi == floor(nb * .5) && near > .3) { glass = mix(glass, vC * .35, .7); }
    if (!shop && style < 1.5 && vU.w < .5) c = mix(c, vec3(.88, .86, .80), step(a.y - .09, fy) * step(fy, a.y) * step(a.x - .04, fx) * step(fx, z.x + .04) * near * step(mean, .99) * step(.01, mean)); if (shop) c = mix(c, vC * .75 + .06, step(.64, fy) * near); if (top) c = mix(vC, vec3(.92, .90, .85), .6);
    c = light(c * (.72 + .28 * smoothstep(0., 1.4, vU.y)), n, vW); glass = mix(glass, vec3(.93, .92, .88) * (uSky + uSunC * .4), frame * .8) + vec3(1., .74, .38) * on * uNight * .95 * (shop ? 1.15 : .8) * (1. - frame); c = mix(c, glass, win); if (vI.w > .5) c += vec3(.35, .16, .02) * (.5 + .5 * sin(uTime * 3.)); gl_FragColor = vec4(haze(c, vW), 1.); return;
  }
  c = light(c, n, vW); gl_FragColor = vec4(haze(c, vW), 1.);
}` },
  /* Posts, rails, boards, barges: turned boxes. a0 place and turn, a1 half size and material, a2 colour. */
  box: { a: ['aP', 'aN', 'a0', 'a1', 'a2'], v: VERT + `attribute vec3 aP, aN; attribute vec4 a0, a1; attribute vec3 a2; varying vec3 vW, vN, vC, vL; varying float vM; void main() { float c = cos(a0.w), s = sin(a0.w); vec3 q = aP * a1.xyz; vL = q; vW = a0.xyz + vec3(q.x * c - q.z * s, q.y, q.x * s + q.z * c); vN = vec3(aN.x * c - aN.z * s, aN.y, aN.x * s + aN.z * c); vC = a2; vM = a1.w; gl_Position = uVP * vec4(vW, 1.); }`, f: COMMON + `
varying vec3 vW, vN, vC, vL; varying float vM; uniform vec3 uTop;
void main() {
  vec3 n = normalize(vN), v = normalize(uEye - vW), c = vC; float g = texture2D(uNoise, vL.xy * .9 + vL.zx * .7).r - .5;
  if (vM < .5) { c = light(c + g * .08, n, vW); }
  else if (vM < 1.5) { vec3 r = reflect(-v, n); float b = texture2D(uNoise, vec2(vL.y * 3., vL.x * .2 + vL.z * .2)).g; c = light(c * (.72 + b * .3), n, vW) + mix(uGnd, mix(uFog, uTop, .3), smoothstep(-.15, .25, r.y)) * .28 + uSunC * pow(max(0., dot(r, uSun)), 40.) * .7; }
  else if (vM < 2.5) { c = light(c, n, vW) + vec3(1., .80, .48) * uNight * 1.6; }
  else { float b = texture2D(uNoise, vec2(vL.x * .25, vL.y * 2. + vL.z * 2.)).r; c = light(c * (.7 + b * .55), n, vW); }
  gl_FragColor = vec4(haze(c, vW), 1.);
}` },
  tree: { a: ['aP', 'aN', 'a0', 'a1'], v: VERT + `attribute vec4 aP; attribute vec3 aN; attribute vec4 a0, a1; varying vec3 vW, vN, vC; uniform float uTime; void main() { float c = cos(a0.w), s = sin(a0.w); vec3 q = aP.xyz * a0.z * vec3(a1.w, 1., a1.w); q.x += sin(uTime * 1.1 + a0.x + a0.y) * .012 * q.y; vW = vec3(a0.x + q.x * c - q.z * s, q.y, a0.y + q.x * s + q.z * c); vN = vec3(aN.x * c - aN.z * s, aN.y, aN.x * s + aN.z * c); vC = aP.w > .5 ? a1.xyz * (.62 + .5 * aP.y * .5) : vec3(.36, .27, .19); gl_Position = uVP * vec4(vW, 1.); }`, f: COMMON + `varying vec3 vW, vN, vC; void main() { vec3 n = normalize(vN); float g = texture2D(uNoise, vW.xy * .9 + vW.z * .6).r; vec3 c = light(vC * (.62 + g * .75), n, vW); gl_FragColor = vec4(haze(c, vW), 1.); }` },
  /* Cars. a0 place, turn and lean, a1 colour and brake lamps. The part says what it is made of. */
  car: { a: ['aP', 'aN', 'a0', 'a1'], v: VERT + `attribute vec4 aP; attribute vec3 aN; attribute vec4 a0, a1; varying vec3 vW, vN, vC, vL; varying float vM, vB; void main() { float c = cos(a0.w), s = sin(a0.w); vec3 q = aP.xyz; vL = q; vW = a0.xyz + vec3(q.x * c - q.z * s, q.y, q.x * s + q.z * c); vN = vec3(aN.x * c - aN.z * s, aN.y, aN.x * s + aN.z * c); vC = a1.xyz; vB = a1.w; vM = aP.w; gl_Position = uVP * vec4(vW, 1.); }`, f: COMMON + `
varying vec3 vW, vN, vC, vL; varying float vM, vB; uniform vec3 uTop;
void main() {
  vec3 n = normalize(vN), v = normalize(uEye - vW); if (dot(n, v) < 0.) n = -n; vec3 r = reflect(-v, n), env = mix(uGnd * 1.4, mix(uFog, uTop, clamp(r.y * 1.5, 0., 1.)), smoothstep(-.08, .08, r.y)), c; float f = pow(1. - max(0., dot(n, v)), 4.), s = pow(max(0., dot(r, uSun)), 120.);
  if (vM < .5) c = light(vC, n, vW) + env * (.10 + .75 * f) + uSunC * s * 1.3;
  else if (vM < 1.5) c = mix(vec3(.05, .07, .08), env, .28 + .6 * f) + uSunC * s;
  else if (vM < 2.5) c = light(vec3(.07, .07, .075), n, vW) + env * .03;
  else if (vM < 3.5) c = env * .85 + uSunC * s * 1.5 + .05;
  else if (vM < 4.5) c = vec3(.95, .93, .82) * (.6 + uNight * 1.6) + uSunC * s;
  else c = vec3(.55, .03, .02) * (.6 + uNight * .7 + vB * 1.7);
  gl_FragColor = vec4(haze(c, vW), 1.);
}` },
  /* A painted board, or the lettering over a door. */
  sign: { a: ['aP'], v: VERT + `attribute vec2 aP; uniform vec4 uAt, uSize; varying vec3 vW, vN; varying vec2 vT; void main() { float c = cos(uAt.w), s = sin(uAt.w); vT = vec2(aP.x * .5 + .5, .5 - aP.y * .5); vW = uAt.xyz + vec3(aP.x * uSize.x * c, aP.y * uSize.y, aP.x * uSize.x * s); vN = vec3(-s, 0., c); gl_Position = uVP * vec4(vW, 1.); }`, f: COMMON + `
varying vec3 vW, vN; varying vec2 vT; uniform sampler2D uTex; uniform vec4 uSize;
void main() { vec4 t = texture2D(uTex, vT); if (t.a < .02) discard; vec3 n = normalize(vN), v = normalize(uEye - vW); vec3 c = light(t.rgb * .94, n, vW) * 1.04 + t.rgb * (beam(vW, n) * 1.6 + uNight * uSize.z * .8); c = max(c, t.rgb * mix(c, vec3(.86, .88, .90), .8) * (1. - uNight)); vec3 r = reflect(-v, n); c += uSunC * pow(max(0., dot(r, uSun)), 24.) * .10; c = min(c, t.rgb * 1.06 + .03); gl_FragColor = vec4(haze(c, vW), t.a); }` },
  label: { a: ['aP', 'a0', 'a1', 'a2'], v: VERT + `attribute vec2 aP; attribute vec4 a0, a1, a2; varying vec3 vW; varying vec2 vT; varying vec3 vN; void main() { float c = cos(a0.w), s = sin(a0.w); vT = a2.xy + (aP * vec2(.5, -.5) + .5) * a2.zw; vW = a0.xyz + vec3(aP.x * a1.x * c, aP.y * a1.y, aP.x * a1.x * s); vN = vec3(-s, 0., c); gl_Position = uVP * vec4(vW, 1.); }`, f: COMMON + `varying vec3 vW, vN; varying vec2 vT; uniform sampler2D uTex; void main() { vec4 t = texture2D(uTex, vT); if (t.a < .02) discard; vec3 c = max(light(t.rgb, normalize(vN), vW) * 1.05, t.rgb * .78 * (1. - uNight)) + t.rgb * uNight * .45; gl_FragColor = vec4(haze(c, vW), t.a); }` },
};
export { SRC };

/* ---------- small matrix helpers (columns first) ---------- */
export function mul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; }
/** Eye, direction (yaw as an angle on the map, pitch), half field of view as tangents, and how far the horizon is moved off the middle. */
export function camera(ex, ey, ez, yaw, pitch, roll, tx, ty, ox, oy, near, far, flip) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), f = [cy * cp, sp, sy * cp]; let r = [-sy, 0, cy], u = [-cy * sp, cp, -sy * sp]; if (roll) { const c = Math.cos(roll), s = Math.sin(roll); [r, u] = [r.map((v, i) => v * c + u[i] * s), u.map((v, i) => v * c - r[i] * s)]; }
  const V = new Float32Array([r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -(r[0] * ex + r[1] * ey + r[2] * ez), -(u[0] * ex + u[1] * ey + u[2] * ez), f[0] * ex + f[1] * ey + f[2] * ez, 1]);
  const m = flip ? -1 : 1, P = new Float32Array([m / tx, 0, 0, 0, 0, 1 / ty, 0, 0, ox * m, oy, -(far + near) / (far - near), -1, 0, 0, -2 * far * near / (far - near), 0]);
  return { VP: mul(P, V), f, r: flip ? r.map(v => -v) : r, u, lens: [tx, ty, flip ? -ox : ox, oy] };
}

/** A square of soft noise that repeats without a seam, in three independent channels. */
function noise(n = 256) {
  const out = new Uint8Array(n * n * 4); let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let ch = 0; ch < 3; ch++) { const sum = new Float32Array(n * n); let amp = 1, tot = 0; for (let cells = 4; cells <= 128; cells *= 2) { const g = Float32Array.from({ length: cells * cells }, rnd), s = cells / n; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const fx = x * s, fy = y * s, x0 = fx | 0, y0 = fy | 0, tx = fx - x0, ty = fy - y0, a = tx * tx * (3 - 2 * tx), b = ty * ty * (3 - 2 * ty), x1 = (x0 + 1) % cells, y1 = (y0 + 1) % cells; sum[y * n + x] += amp * ((g[y0 * cells + x0] * (1 - a) + g[y0 * cells + x1] * a) * (1 - b) + (g[y1 * cells + x0] * (1 - a) + g[y1 * cells + x1] * a) * b); } tot += amp; amp *= 0.6; } let lo = Infinity, hi = -Infinity; for (const v of sum) { lo = Math.min(lo, v); hi = Math.max(hi, v); } for (let i = 0; i < n * n; i++) out[i * 4 + ch] = (sum[i] - lo) / (hi - lo) * 255; }
  for (let i = 3; i < out.length; i += 4) out[i] = 255; return out;
}

/* ---------- shapes ---------- */
const QUAD = [-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1];
const boxMesh = () => { const p = [], n = []; for (const [N, U, V] of [[[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]]]) for (let i = 0; i < 12; i += 2) { p.push(...N.map((v, k) => v + U[k] * QUAD[i] + V[k] * QUAD[i + 1])); n.push(...N); } return [p, n]; };
function houseMesh() {
  const p = [], n = [], put = (q, N) => { for (const v of q) { p.push(...v); n.push(...N); } };
  for (const [N, a, b] of [[[1, 0, 0], [1, 1], [1, -1]], [[-1, 0, 0], [-1, -1], [-1, 1]], [[0, 0, 1], [-1, 1], [1, 1]], [[0, 0, -1], [1, -1], [-1, -1]]]) put([[a[0], 0, a[1], 0], [b[0], 0, b[1], 0], [b[0], 1, b[1], 0], [a[0], 0, a[1], 0], [b[0], 1, b[1], 0], [a[0], 1, a[1], 0]], N);
  for (const s of [1, -1]) { put([[s, 1, 1, 2], [s, 1, -1, 2], [s, 2, 0, 2]], [s, 0, 0]); put([[-1, 1, s, 1], [1, 1, s, 1], [1, 2, 0, 1], [-1, 1, s, 1], [1, 2, 0, 1], [-1, 2, 0, 1]], [0, 1, s]); } return [p, n];
}
function treeMesh() {
  const p = [], n = []; for (let i = 0; i < 5; i++) { const a = i / 5 * 6.2832, b = (i + 1) / 5 * 6.2832, A = [Math.cos(a) * 0.06, Math.sin(a) * 0.06], B = [Math.cos(b) * 0.06, Math.sin(b) * 0.06]; for (const v of [[A, 0], [B, 0], [B, 0.5], [A, 0], [B, 0.5], [A, 0.5]]) { p.push(v[0][0], v[1], v[0][1], 0); n.push(v[0][0] / 0.06, 0, v[0][1] / 0.06); } }
  // Three overlapping lumps of leaves.
  const rings = 5, seg = 8; for (const [cx, cy, cz, rx, ry] of [[0, 0.98, 0, 0.42, 0.42], [0.18, 0.72, 0.1, 0.34, 0.28], [-0.17, 0.74, -0.1, 0.33, 0.29]]) for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) { const at = (i2, j2) => { const t = i2 / rings * Math.PI, u = (j2 % seg) / seg * 6.2832 + (i2 & 1) * 0.35, k = 1 + 0.13 * Math.sin(j2 % seg * 2.4 + i2 * 1.9 + cx * 9), x = Math.sin(t) * Math.cos(u), y = Math.cos(t), z = Math.sin(t) * Math.sin(u); return [[cx + x * rx * k, cy + y * ry * k, cz + z * rx * k, 1], [x, y, z]]; }; const a = at(i, j), b = at(i, j + 1), c = at(i + 1, j + 1), d = at(i + 1, j); for (const v of [a, b, c, a, c, d]) { p.push(...v[0]); n.push(...v[1]); } }
  return [p, n];
}
/** A small rounded car of no make in particular, built from slices. It faces along x. Parts: 0 paint, 1 glass, 2 rubber, 3 chrome, 4 headlamp, 5 tail lamp. */
export function carMesh() {
  const p = [], n = [], tri = (a, b, c, m, N) => { const u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]); let q = N || [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; const l = Math.hypot(...q) || 1; q = q.map(v => v / l); for (const v of [a, b, c]) { p.push(...v, m); n.push(...q); } };
  // Body: [x, half width, bottom, waist, top]
  const S = [[0.88, 0.20, 0.17, 0.22, 0.27], [0.85, 0.28, 0.12, 0.24, 0.315], [0.76, 0.335, 0.10, 0.26, 0.345], [0.55, 0.36, 0.09, 0.27, 0.365], [0.28, 0.368, 0.09, 0.28, 0.378], [0.0, 0.372, 0.09, 0.285, 0.372], [-0.35, 0.372, 0.09, 0.285, 0.375], [-0.6, 0.362, 0.10, 0.28, 0.372], [-0.78, 0.335, 0.12, 0.27, 0.35], [-0.86, 0.27, 0.15, 0.25, 0.315], [-0.885, 0.20, 0.19, 0.24, 0.28]];
  const ring = ([x, w, b, m, t]) => [[x, b, 0], [x, b, w * 0.86], [x, b + 0.035, w * 0.97], [x, m, w], [x, t - 0.03, w * 0.965], [x, t - 0.008, w * 0.87], [x, t + 0.008, w * 0.55], [x, t + 0.014, 0]], R = S.map(ring), bodyEnd = () => p.length / 4;
  const smooth = (rows, m, close) => { const N = rows.map((r, i) => r.map((_, j) => { const a = rows[Math.max(0, i - 1)][j], b = rows[Math.min(rows.length - 1, i + 1)][j], c = r[Math.max(0, j - 1)], d = r[Math.min(r.length - 1, j + 1)], u = a.map((v, k) => v - b[k]), w = d.map((v, k) => v - c[k]), q = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...q) || 1; let o = q.map(v => v / l); const out = [0, r[j][1] - 0.2, r[j][2]]; if (o[1] * out[1] + o[2] * out[2] < 0) o = o.map(v => -v); return o; })); for (const s of [1, -1]) for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j + 1 < rows[i].length; j++) { const v = (a, b) => { const q = rows[a][b], k = N[a][b]; p.push(q[0], q[1], q[2] * s, typeof m === 'function' ? m(i, j) : m); n.push(k[0], k[1], k[2] * s); }; v(i, j); v(i + 1, j); v(i + 1, j + 1); v(i, j); v(i + 1, j + 1); v(i, j + 1); } if (close) for (const s of [1, -1]) for (const r of [rows[0], rows[rows.length - 1]]) for (let j = 1; j + 1 < r.length; j++) tri([r[0][0], r[0][1], 0], [r[j][0], r[j][1], r[j][2] * s], [r[j + 1][0], r[j + 1][1], r[j + 1][2] * s], typeof m === 'function' ? 0 : m, [Math.sign(r[0][0]), 0, 0]); };
  smooth(R, 0, true); const body = bodyEnd();
  // Cabin: glass below, a painted roof above.
  const C = [[0.30, 0.31, 0.372, 0.374], [0.10, 0.30, 0.372, 0.505], [0.0, 0.285, 0.372, 0.552], [-0.16, 0.28, 0.372, 0.572], [-0.36, 0.278, 0.372, 0.560], [-0.50, 0.285, 0.372, 0.520], [-0.68, 0.29, 0.366, 0.372]].map(([x, w, b, t]) => [[x, b, w], [x, b + (t - b) * 0.80, w * 0.90], [x, b + (t - b) * 0.95, w * 0.82], [x, t, w * 0.5], [x, t + 0.004, 0]]);
  smooth(C, (i, j) => (i === 0 || i === C.length - 2 ? (j < 4 ? 1 : 1) : j === 0 ? 1 : 0), false);
  const wheel = (x, z) => { const s = Math.sign(z), k = 14, r = 0.125; for (let i = 0; i < k; i++) { const a = i / k * 6.2832, b = (i + 1) / k * 6.2832, A = [x + Math.cos(a) * r, r + Math.sin(a) * r], B = [x + Math.cos(b) * r, r + Math.sin(b) * r]; const o = z + s * 0.012, q = z - s * 0.1; tri([A[0], A[1], o], [B[0], B[1], o], [B[0], B[1], q], 2, [Math.cos(a), Math.sin(a), 0]); tri([A[0], A[1], o], [B[0], B[1], q], [A[0], A[1], q], 2, [Math.cos(a), Math.sin(a), 0]); tri([x, r, o], [A[0], A[1], o], [B[0], B[1], o], 2, [0, 0, s]); const h = (P, f) => [x + (P[0] - x) * f, r + (P[1] - r) * f, o + s * 0.006]; tri([x, r, o + s * 0.014], h(A, 0.62), h(B, 0.62), i % 2 ? 3 : 2, [Math.cos(a) * 0.3, Math.sin(a) * 0.3, s]); } };
  for (const x of [0.54, -0.55]) for (const z of [0.355, -0.355]) wheel(x, z);
  const [bp, bn] = boxMesh(), block = (x, y, z, a, b, c, m) => { for (let i = 0; i < bp.length; i += 3) { p.push(x + bp[i] * a, y + bp[i + 1] * b, z + bp[i + 2] * c, m); n.push(bn[i], bn[i + 1], bn[i + 2]); } };
  for (const s of [1, -1]) { block(0.862, 0.262, s * 0.205, 0.02, 0.034, 0.042, 4); block(-0.874, 0.268, s * 0.205, 0.016, 0.026, 0.045, 5); block(-0.02, 0.255, s * 0.374, 0.42, 0.004, 0.003, 3); } block(0.875, 0.165, 0, 0.022, 0.016, 0.275, 3); block(-0.885, 0.175, 0, 0.022, 0.016, 0.265, 3); block(0.875, 0.235, 0, 0.012, 0.028, 0.105, 3); block(-0.893, 0.225, 0, 0.004, 0.025, 0.07, 4); return { p, n, body, all: p.length / 4 };
}
const CAST = [-1, -1, 0, 1, -1, 0, 1, -1, 1, 1, 1, 1, -1, 1, 1, -1, 1, 0]; // the outline of a box and its shadow, for light that comes from behind on the left
const fan = a => { const o = []; for (let i = 1; i < 5; i++) for (const k of [0, i, i + 1]) o.push(a[k * 3], a[k * 3 + 1], a[k * 3 + 2]); return o; };

/** The drawing machine. `sets` hold what is near: numbers per thing, uploaded only when they change. */
export class Engine {
  constructor(canvas, { small = false } = {}) {
    const opt = { alpha: false, antialias: true, stencil: true, powerPreference: 'high-performance' }, gl = this.gl = canvas.getContext('webgl', opt) || canvas.getContext('experimental-webgl', opt); if (!gl) throw new Error('no WebGL');
    this.c = canvas; this.ia = gl.getExtension('ANGLE_instanced_arrays'); if (!this.ia || !gl.getExtension('OES_standard_derivatives') || !gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT)?.precision) throw new Error('WebGL without what the drive needs');
    this.aniso = gl.getExtension('EXT_texture_filter_anisotropic'); this.small = small; this.setup();
  }
  setup() {
    const { gl } = this; this.prog = {}; const all = Object.entries(SRC).map(([k, s]) => [k, s, this.compile(s)]); for (const [k, s, p] of all) this.prog[k] = this.ready(k, s, p); // all are handed over before any is waited for, so that the driver can work on several at once
    const buf = d => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.STATIC_DRAW); return b; }, mesh = ([p, n], s) => ({ p: buf(p), n: n && buf(n), s, count: p.length / s });
    const car = this.car = carMesh(); this.mesh = { quad: mesh([QUAD], 2), box: mesh(boxMesh(), 3), house: mesh(houseMesh(), 4), tree: mesh(treeMesh(), 4), car: mesh([car.p, car.n], 4), cast: mesh([fan(CAST)], 3) }; this.sets = {};
    this.noise = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.noise); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, noise()); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); if (this.aniso) gl.texParameterf(gl.TEXTURE_2D, this.aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    gl.clearColor(0.6, 0.7, 0.8, 1); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE);
  }
  compile({ v, f, a }) { const { gl } = this, p = gl.createProgram(), sh = [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]].map(([t, s]) => { const q = gl.createShader(t); gl.shaderSource(q, s.trim()); gl.compileShader(q); gl.attachShader(p, q); return q; }); a.forEach((n, i) => gl.bindAttribLocation(p, i, n)); gl.linkProgram(p); return { p, sh }; }
  ready(name, { a }, { p, sh }) {
    const { gl } = this; if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`${name}: ${sh.map(q => gl.getShaderInfoLog(q)).join(' ')} ${gl.getProgramInfoLog(p)}`);
    const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const q = gl.getActiveUniform(p, i); u[q.name] = { at: gl.getUniformLocation(p, q.name), t: q.type }; } return { p, u, a };
  }
  use(name, vals) {
    const { gl } = this, P = this.prog[name]; gl.useProgram(P.p); for (const src of [this.env, vals]) for (const k in src) { const u = P.u[k]; if (!u) continue; const x = src[k]; if (u.t === gl.FLOAT) gl.uniform1f(u.at, x); else if (u.t === gl.FLOAT_VEC2) gl.uniform2fv(u.at, x); else if (u.t === gl.FLOAT_VEC3) gl.uniform3fv(u.at, x); else if (u.t === gl.FLOAT_VEC4) gl.uniform4fv(u.at, x); else if (u.t === gl.FLOAT_MAT4) gl.uniformMatrix4fv(u.at, false, x); else gl.uniform1i(u.at, x); } return P;
  }
  /** Hands a list of numbers to the graphics card. `sizes` says how many belong to each attribute. */
  fill(name, data, sizes) { const { gl } = this, w = sizes.reduce((a, b) => a + b, 0), s = this.sets[name] || (this.sets[name] = { b: gl.createBuffer() }); s.sizes = sizes; s.w = w; s.count = data.length / w; gl.bindBuffer(gl.ARRAY_BUFFER, s.b); gl.bufferData(gl.ARRAY_BUFFER, data instanceof Float32Array ? data : new Float32Array(data), gl.DYNAMIC_DRAW); }
  many(prog, mesh, set, vals, first = 0, count = mesh.count) {
    const s = this.sets[set]; if (!s?.count) return; const { gl, ia } = this; this.use(prog, vals); let i = 0; gl.bindBuffer(gl.ARRAY_BUFFER, mesh.p); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, mesh.s, gl.FLOAT, false, 0, 0); ia.vertexAttribDivisorANGLE(i++, 0); if (mesh.n && this.prog[prog].a[1] === 'aN') { gl.bindBuffer(gl.ARRAY_BUFFER, mesh.n); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 0, 0); ia.vertexAttribDivisorANGLE(i++, 0); }
    gl.bindBuffer(gl.ARRAY_BUFFER, s.b); let o = 0; for (const n of s.sizes) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, s.w * 4, o * 4); ia.vertexAttribDivisorANGLE(i++, 1); o += n; } ia.drawArraysInstancedANGLE(gl.TRIANGLES, first, count, s.count); while (i > 1) { i--; ia.vertexAttribDivisorANGLE(i, 0); gl.disableVertexAttribArray(i); }
  }
  one(prog, vals) { const { gl } = this, m = this.mesh.quad; this.use(prog, vals); gl.bindBuffer(gl.ARRAY_BUFFER, m.p); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.TRIANGLES, 0, 6); }
  /** A painted canvas as a texture. Its sides must be powers of two. */
  texture(canvas, old = null, mips = true) { const { gl } = this, t = old || gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); if (mips) gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); if (this.aniso && mips) gl.texParameterf(gl.TEXTURE_2D, this.aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8); return t; }
  drop(t) { this.gl.deleteTexture(t); }

  /** One look at the world: `view` = { x, y, w, h } on the canvas, `cam` from camera(), `eye`, `parts` that can be left out. */
  look(view, cam, eye, { org, car, night = 0, time = 0, beam = 0, far = 420, signs = [], atlas = null, bonnet = false, chase = false, labels = true } = {}) {
    const { gl, mesh } = this, mix = (a, b) => a.map((v, i) => v + (b[i] - v) * night), top = mix([0.23, 0.45, 0.74], [0.012, 0.02, 0.06]), fog = mix([0.74, 0.82, 0.88], [0.045, 0.06, 0.10]);
    this.env = { uVP: cam.VP, uEye: eye, uSun: SUN, uSunC: mix([1.02, 0.95, 0.80], [0.07, 0.09, 0.15]), uSky: mix([0.48, 0.54, 0.62], [0.055, 0.07, 0.12]), uGnd: mix([0.30, 0.30, 0.26], [0.03, 0.03, 0.045]), uFog: fog, uTop: top, uCar: [car.x - org[0], car.y - org[1], Math.cos(car.a), Math.sin(car.a)], uFar: [far * 0.35, far * 0.97], uNight: night, uTime: time % 1000, uBeam: beam, uNoise: 0, uTex: 1, uOrg: [org[0] % 4000, org[1] % 4000] };
    gl.viewport(view.x, view.y, view.w, view.h); gl.enable(gl.SCISSOR_TEST); gl.scissor(view.x, view.y, view.w, view.h); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.noise);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); this.one('sky', { uRight: cam.r, uUp: cam.u, uFwd: cam.f, uLens: cam.lens }); this.one('sea', { uSea: [eye[0], eye[2], far * 1.6, -0.55] });
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); this.many('ground', mesh.quad, 'shore', { uLift: -0.5, uMode: 0 }); this.many('box', mesh.box, 'under'); this.many('ground', mesh.quad, 'ground', { uLift: 0, uMode: 0 });
    const dark = 0.40 * (1 - night * 0.8); if (dark > 0.1) { gl.enable(gl.STENCIL_TEST); gl.stencilFunc(gl.EQUAL, 0, 1); gl.stencilOp(gl.KEEP, gl.INCR, gl.INCR); this.many('shade', mesh.cast, 'shade', { uCast: CASTS, uDark: dark }); this.many('shade', mesh.cast, 'carshade', { uCast: CASTS, uDark: dark * 1.25 }); gl.disable(gl.STENCIL_TEST); }
    if (night > 0.02) { gl.blendFunc(gl.ONE, gl.ONE); this.many('ground', mesh.quad, 'pools', { uLift: 0, uMode: 1 }); }
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); this.many('box', mesh.box, 'boxes'); this.many('house', mesh.house, 'houses'); this.many('tree', mesh.tree, 'trees'); this.many('car', mesh.car, 'cars'); if (chase) this.many('car', mesh.car, 'own'); else if (bonnet) this.many('car', mesh.car, 'own', undefined, 0, this.car.body);
    gl.activeTexture(gl.TEXTURE1); for (const s of signs) { if (!s.tex) continue; gl.bindTexture(gl.TEXTURE_2D, s.tex); this.one('sign', { uAt: [s.x - org[0], s.y, s.z - org[1], s.turn], uSize: [s.w, s.h, s.glow || 0, 0] }); }
    if (atlas && labels) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.bindTexture(gl.TEXTURE_2D, atlas); this.many('label', mesh.quad, 'labels'); gl.depthMask(true); } gl.activeTexture(gl.TEXTURE0); gl.disable(gl.SCISSOR_TEST);
  }
  /** Gives everything back to the browser. */
  end() { this.gl.getExtension('WEBGL_lose_context')?.loseContext(); }
}
const norm = v => { const l = Math.hypot(...v); return v.map(x => x / l); };
/** Where the light comes from, and how long shadows are for each unit of height. */
export const SUN = norm([-0.52, 0.70, -0.42]), CASTS = [0.52 / 0.70, 0.42 / 0.70];
