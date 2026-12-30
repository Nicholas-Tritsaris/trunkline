/**
 * Puts the page together: ../index.html, ../app/app.html, ../app/app.js, ../app/app.css, ../app/signed-in.html, ../app/google.html and ../app/trunkline-extra.js.
 * The road map is a page of its own: ../navigator/index.html, ../app/navigator.js and ../app/navigator.css.
 *   node build.mjs                 build for the site, with a new build number if anything changed since the last one
 *   build({ out, at, api, raw, login, visits, tracker, roads })   used by the tests: somewhere else, for other addresses, with the number left alone
 */
import { build as bundle, transform } from 'esbuild'; import { createHash, randomInt } from 'node:crypto'; import { cpSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'; import { dirname, join } from 'node:path'; import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url)), SITE = join(HERE, '..'), read = f => readFileSync(join(HERE, f), 'utf8'), sha = t => createHash('sha256').update(t).digest('base64');
/** The names Microsoft Clarity, PostHog and Google Tag Manager have for this page (visits.json). All empty means visits are not counted, and the page says so. */
const counters = () => { const { clarity, posthog, google } = JSON.parse(read('visits.json')); if (!clarity && !posthog && !google) return null; if (!/^[a-z0-9]+$/.test(clarity) || !/^phc_[A-Za-z0-9]+$/.test(posthog) || !/^GTM-[A-Z0-9]+$/.test(google)) throw new Error('visits.json needs the project ID from Clarity, the key from PostHog that starts with phc_ and the container ID from Google that starts with GTM-, or none of them.'); return { clarity, posthog, google }; };
/** Where the GitHub login runs (login.json). Empty means the page has no such button. */
const service = () => { const { address } = JSON.parse(read('login.json')); if (address && !/^https:\/\/[a-z0-9.-]+$/.test(address)) throw new Error('login.json needs an address like https://name.workers.dev, with nothing after it.'); return address; };
/** Where Trunkline's own visit counter runs (tracker.json, and ../tracker). Empty means the page has no such question and never calls it. */
const ownCounter = () => { const { address } = JSON.parse(read('tracker.json')); if (address && !/^https:\/\/[a-z0-9.-]+$/.test(address)) throw new Error('tracker.json needs an address like https://name.workers.dev, with nothing after it.'); return address; };
/** The services the road map asks for its roads, for places and for directions (navigator.json). */
const roadServices = () => { const all = JSON.parse(read('navigator.json')); for (const k of ['tiles', 'search', 'routes']) if (!/^https:\/\/[a-z0-9.-]+(\/[a-z0-9-]+)*$/.test(all[k])) throw new Error(`navigator.json needs an address like https://name.org for "${k}", with no / at the end.`); return all; };
/** Where the page is. It is written once, as SITE in ../login/wrangler.jsonc, because the login service needs it too. The visit counter gets it from here, in site.js. */
export const ADDRESS = read('../login/wrangler.jsonc').match(/"SITE": "(https:\/\/[a-z0-9.-]+\/)app"/)[1], label = v => `Version ${v.name}, build ${v.build}`;

/** What the page may do. `connect-src` is the one that matters most: it is the only list of places a token could ever go. */
const rules = (at, api, raw, login) => `default-src 'none'; script-src ${at}app/app.js; worker-src blob:; connect-src ${api} ${raw}${login ? ' ' + login : ''}; style-src ${at}app/app.css 'unsafe-inline'; img-src ${at}app/img/ https://avatars.githubusercontent.com data: blob:; base-uri 'none'; form-action 'none'`;

/**
 * The road map loads from other services, so it has rules of its own and the pages above keep theirs. It holds no token. It may load no
 * script from anywhere else, and talks to its three services, its own typefaces and Trunkline's visit counter.
 */
const roadRules = (at, page, part, roads, tracker) => `default-src 'none'; script-src ${at}app/navigator.js ${at}app/maplibre/maplibre-gl.mjs ${part(page, 'script')}${tracker ? ` ${at}app/trunkline-extra.js` : ''}; worker-src ${at}app/maplibre/maplibre-gl-worker.mjs; connect-src ${roads.tiles}/tiles/ ${roads.search}/api ${roads.routes}/route/ ${at}app/fonts/${tracker ? ' ' + tracker : ''}; style-src ${at}app/navigator.css ${at}app/maplibre/maplibre-gl.css ${part(page, 'style')}; font-src ${at}app/fonts/; img-src ${at}app/img/ data: blob:; base-uri 'none'; form-action 'none'`;

/** Where the Google frame may send: Google's tags and Google Analytics, and none of Google's advertising addresses. Nothing of anybody else's can load there. */
const GOOGLE = 'https://www.googletagmanager.com https://*.google-analytics.com https://analytics.google.com https://*.analytics.google.com';

async function parts({ at = ADDRESS, api = 'https://api.github.com', raw = 'https://raw.githubusercontent.com', login = service(), visits = counters(), tracker = ownCounter(), roads = roadServices(), test = false } = {}, version) {
  const common = { bundle: true, write: false, format: 'iife', target: ['es2022', 'safari15.4'], charset: 'utf8', legalComments: 'none', define: { __API__: JSON.stringify(api), __RAW__: JSON.stringify(raw), __LOGIN__: JSON.stringify(login), __VISITS__: String(!!visits), __TRACKER__: String(!!tracker), __SERVICES__: JSON.stringify(roads), __VERSION__: JSON.stringify(version ? label(version) : ''), __TEST__: String(test) } };
  const reader = (await bundle({ ...common, minify: true, entryPoints: [join(HERE, 'js/reader.js')] })).outputFiles[0].text;
  const app = (await bundle({ ...common, minifyWhitespace: true, minifySyntax: true, entryPoints: [join(HERE, 'js/main.js')], plugins: [{ name: 'reader', setup(b) { b.onResolve({ filter: /^reader-text$/ }, () => ({ path: 'reader', namespace: 'reader' })); b.onLoad({ filter: /.*/, namespace: 'reader' }, () => ({ contents: reader, loader: 'text' })); } }] })).outputFiles[0].text;
  // MapLibre draws the roads. It is loaded beside this file as its makers publish it, because it starts its own helper from the same folder.
  const navigator = (await bundle({ ...common, format: 'esm', minifyWhitespace: true, minifySyntax: true, entryPoints: [join(HERE, 'navigator/main.js')], plugins: [{ name: 'maplibre', setup(b) { b.onResolve({ filter: /^\.\/maplibre\// }, a => ({ path: a.path, external: true })); } }] })).outputFiles[0].text;
  const extra = up => tracker ? `<script defer src="${up}app/trunkline-extra.js?v={{BUILD}}"></script>\n` : '', question = others => tracker ? read('tracker.html').replace('{{ADDRESS}}', tracker).replace('{{OTHERS}}', others) : '';
  const map = read('navigator.html').replace('{{EXTRA}}', () => extra('../')).replace('{{TRACKER}}', () => question('. Your exact position, searches and routes are never logged. More is under '));
  const shell = read('shell.html').replace('{{EXTRA}}', () => extra('')).replace('{{VISITS}}', () => visits ? read('visits.html').replace('{{CLARITY}}', visits.clarity).replace('{{POSTHOG}}', visits.posthog).replace('{{BUILD}}', String(version?.build ?? '')) : '').replace('{{TRACKER}}', () => question(visits ? ', not the other counters described under ' : '. More is under ')), end = read('signed-in.html'), google = visits ? read('google.html').replace('{{GOOGLE}}', visits.google) : '', part = (t, tag) => [...t.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'g'))].map(m => `'sha256-${sha(m[1])}'`).join(' '), fill = (t, r) => t.replace('{{RULES}}', r).replaceAll('{{BUILD}}', String(version?.build ?? ''));
  return { 'app/app.js': app, 'app/app.css': read('css/trunkline.css'), 'app/app.html': fill(read('app.html'), rules(at, api, raw, login)), 'app/signed-in.html': fill(end, `default-src 'none'; script-src ${part(end, 'script')}; style-src ${part(end, 'style')}; img-src ${at}app/img/; base-uri 'none'; form-action 'none'`), 'index.html': fill(shell, `default-src 'none'; frame-src ${at}app/app.html${visits ? ` ${at}app/google.html` : ''}; script-src ${part(shell, 'script')}${visits ? ' https://www.clarity.ms https://scripts.clarity.ms https://eu-assets.i.posthog.com/static/array.js' : ''}${tracker ? ` ${at}app/trunkline-extra.js` : ''}${visits || tracker ? `; connect-src ${[visits && 'https://*.clarity.ms https://eu.i.posthog.com', tracker].filter(Boolean).join(' ')}` : ''}; style-src ${part(shell, 'style')}; img-src ${at}app/img/; base-uri 'none'; form-action 'none'`),
    'navigator/index.html': fill(map, roadRules(at, map, part, roads, tracker)), 'app/navigator.js': navigator, 'app/navigator.css': read('css/navigator.css'),
    ...(tracker ? { 'app/trunkline-extra.js': read('trunkline-extra.js').replace('{{ADDRESS}}', tracker) } : {}),
    ...(visits ? { 'app/google.html': fill(google, `default-src 'none'; script-src ${part(google, 'script')} https://www.googletagmanager.com; connect-src ${GOOGLE}; img-src ${GOOGLE}; frame-src https://www.googletagmanager.com; base-uri 'none'; form-action 'none'`) } : {}) };
}
const put = (out, files) => { for (const d of ['app', 'navigator']) mkdirSync(join(out, d), { recursive: true }); for (const [f, t] of Object.entries(files)) writeFileSync(join(out, f), t); };

/** What is used as it is: the pictures, the typefaces and MapLibre. They live in ../app and no build writes them. */
const READY = ['img', 'fonts', 'maplibre'];
export async function build({ out, ...where }) { put(out, await parts(where, JSON.parse(read('version.json')))); for (const d of READY) cpSync(join(HERE, '../app', d), join(out, 'app', d), { recursive: true }); }

/** The visit counter's own pages look like Trunkline because they use its own rules and pictures. These are the ones they need, picked out of css/trunkline.css and ../app/img. They travel inside the Worker (its src/look.js), so its pages load nothing from anywhere. */
const SHARED = new Set('btn main link silk big-silk row menubar who toolbar tb-set tb lcd status cell-msg lamp green panel panel-head head-note dlg dlg-head dlg-body dlg-foot say warn site-top wrap brand small'.split(' ')), PLAIN = /^(:root|\*|html|body|button|a|img|p|ul|ol|h[1-3]|\[hidden\]|:focus-visible|::-webkit-scrollbar.*)$/;
const PICTURES = { logo: 'logo.svg', refresh: 'tool/refresh.svg', map: 'tool/fit.svg', user: 'silk/user.png', page: 'silk/page.png', key: 'silk/key.png', lock: 'silk/lock.png', tick: 'silk/tick.png', error: 'silk/error.png' };
export async function look() {
  const data = f => `data:image/${f.endsWith('.svg') ? 'svg+xml' : 'png'};base64,${readFileSync(join(HERE, '../app/img', f)).toString('base64')}`, wanted = part => { const names = part.match(/[.#][\w-]+/g); return !/fieldset/.test(part) && (names ? names.every(n => SHARED.has(n.slice(1))) : PLAIN.test(part.trim())); };
  const rules = [...read('css/trunkline.css').replace(/\/\*[\s\S]*?\*\//g, '').split('@media')[0].matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, who, what]) => [who.split(',').filter(wanted).map(w => w.trim()).join(','), what.trim()]).filter(([who]) => who).map(([who, what]) => `${who}{${what}}`).join('');
  const css = `:root{--metal:url(${data('metal.png')});--weave:url(${data('weave.png')})}` + rules.replaceAll('url(img/metal.png)', 'var(--metal)'); if (/url\((?!data:)/.test(css)) throw new Error('The visit counter would have to load a picture from somewhere.');
  return `// Written by source/build.mjs from css/trunkline.css and ../app/img. Change them there, not here.\nexport const TRUNKLINE = ${JSON.stringify((await transform(css, { loader: 'css', minifyWhitespace: true })).code.trim())};\nexport const PICTURES = ${JSON.stringify(Object.fromEntries(Object.entries(PICTURES).map(([name, f]) => [name, data(f)])), null, 1)};\n`;
}

/** What Cloudflare runs. A change there counts as a new version too. */
const SERVICES = ['../login/index.js', '../login/seal.js', '../tracker/src/index.js', '../tracker/src/pages.js', '../tracker/src/look.js', '../tracker/src/site.js', '../tracker/wrangler.jsonc'];
/** A build that differs from the last one in anything but its number, what Cloudflare runs included, gets a new random number, never one used before. */
export function nextVersion(v, of) { if (v.of === of && v.build) return v; const used = new Set(v.used); let build; do build = randomInt(10000, 100000); while (used.has(build)); return { ...v, build, used: [...v.used, build], of }; }
async function release() {
  writeFileSync(join(HERE, '../tracker/src/look.js'), await look());
  writeFileSync(join(HERE, '../tracker/src/site.js'), `// Written by source/build.mjs from SITE in login/wrangler.jsonc. Change it there, not here.\nexport const SITE = '${ADDRESS.slice(0, -1)}';\n`);
  const old = JSON.parse(read('version.json')), pics = READY.flatMap(d => readdirSync(join(HERE, '../app', d), { recursive: true, withFileTypes: true })).filter(f => f.isFile()).map(f => join(f.parentPath, f.name)).sort().map(f => sha(readFileSync(f))), services = SERVICES.map(read), of = sha(JSON.stringify([old.name, await parts(), pics, services])), v = nextVersion(old, of); put(SITE, await parts({}, v)); writeFileSync(join(HERE, 'version.json'), JSON.stringify(v, null, 2) + '\n');
  console.log(v === old ? `Nothing changed, still ${label(v)}.` : `${label(v)}.`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await release();
