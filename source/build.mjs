/**
 * Puts the page together: ../../gitthingy.html, ../app.html, ../app.js, ../app.css, ../signed-in.html, ../google.html and ../trunkline-extra.js.
 *   node build.mjs                 build for the site, with a new build number if anything changed since the last one
 *   build({ out, at, api, raw, login, visits, tracker })   used by the tests: somewhere else, for other addresses, with the number left alone
 */
import { build as bundle, transform } from 'esbuild'; import { createHash, randomInt } from 'node:crypto'; import { cpSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'; import { dirname, join } from 'node:path'; import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url)), SITE = join(HERE, '../..'), read = f => readFileSync(join(HERE, f), 'utf8'), sha = t => createHash('sha256').update(t).digest('base64');
/** The names Microsoft Clarity, PostHog and Google Tag Manager have for this page (visits.json). All empty means visits are not counted, and the page says so. */
const counters = () => { const { clarity, posthog, google } = JSON.parse(read('visits.json')); if (!clarity && !posthog && !google) return null; if (!/^[a-z0-9]+$/.test(clarity) || !/^phc_[A-Za-z0-9]+$/.test(posthog) || !/^GTM-[A-Z0-9]+$/.test(google)) throw new Error('visits.json needs the project ID from Clarity, the key from PostHog that starts with phc_ and the container ID from Google that starts with GTM-, or none of them.'); return { clarity, posthog, google }; };
/** Where the GitHub login runs (login.json). Empty means the page has no such button. */
const service = () => { const { address } = JSON.parse(read('login.json')); if (address && !/^https:\/\/[a-z0-9.-]+$/.test(address)) throw new Error('login.json needs an address like https://name.workers.dev, with nothing after it.'); return address; };
/** Where Trunkline's own visit counter runs (tracker.json, and ../workers/tracker). Empty means the page has no such question and never calls it. */
const ownCounter = () => { const { address } = JSON.parse(read('tracker.json')); if (address && !/^https:\/\/[a-z0-9.-]+$/.test(address)) throw new Error('tracker.json needs an address like https://name.workers.dev, with nothing after it.'); return address; };
/** Where the page is. It is written once, as SITE in wrangler.jsonc, because the login service needs it too. The visit counter gets it from here, in site.js. */
export const ADDRESS = read('../../wrangler.jsonc').match(/"SITE": "(https:\/\/[a-z0-9.-]+\/)gitthingy"/)[1], label = v => `Version ${v.name}, build ${v.build}`;

/** What the page may do. `connect-src` is the one that matters most: it is the only list of places a token could ever go. */
const rules = (at, api, raw, login) => `default-src 'none'; script-src ${at}gitthingy/app.js; worker-src blob:; connect-src ${api} ${raw}${login ? ' ' + login : ''}; style-src ${at}gitthingy/app.css 'unsafe-inline'; img-src ${at}gitthingy/img/ https://avatars.githubusercontent.com data: blob:; base-uri 'none'; form-action 'none'`;

/** Where the Google frame may send: Google's tags and Google Analytics, and none of Google's advertising addresses. Nothing of anybody else's can load there. */
const GOOGLE = 'https://www.googletagmanager.com https://*.google-analytics.com https://analytics.google.com https://*.analytics.google.com';

async function parts({ at = ADDRESS, api = 'https://api.github.com', raw = 'https://raw.githubusercontent.com', login = service(), visits = counters(), tracker = ownCounter(), test = false } = {}, version) {
  const common = { bundle: true, write: false, format: 'iife', target: ['es2022', 'safari15.4'], charset: 'utf8', legalComments: 'none', define: { __API__: JSON.stringify(api), __RAW__: JSON.stringify(raw), __LOGIN__: JSON.stringify(login), __VISITS__: String(!!visits), __TRACKER__: String(!!tracker), __VERSION__: JSON.stringify(version ? label(version) : ''), __TEST__: String(test) } };
  const reader = (await bundle({ ...common, minify: true, entryPoints: [join(HERE, 'js/reader.js')] })).outputFiles[0].text;
  const app = (await bundle({ ...common, minifyWhitespace: true, minifySyntax: true, entryPoints: [join(HERE, 'js/main.js')], plugins: [{ name: 'reader', setup(b) { b.onResolve({ filter: /^reader-text$/ }, () => ({ path: 'reader', namespace: 'reader' })); b.onLoad({ filter: /.*/, namespace: 'reader' }, () => ({ contents: reader, loader: 'text' })); } }] })).outputFiles[0].text;
  const shell = read('shell.html').replace('{{EXTRA}}', () => tracker ? '<script defer src="gitthingy/trunkline-extra.js?v={{BUILD}}"></script>\n' : '').replace('{{VISITS}}', () => visits ? read('visits.html').replace('{{CLARITY}}', visits.clarity).replace('{{POSTHOG}}', visits.posthog).replace('{{BUILD}}', String(version?.build ?? '')) : '').replace('{{TRACKER}}', () => tracker ? read('tracker.html').replace('{{ADDRESS}}', tracker).replace('{{OTHERS}}', visits ? ', not the other counters described under ' : '. More is under ') : ''), end = read('signed-in.html'), google = visits ? read('google.html').replace('{{GOOGLE}}', visits.google) : '', part = (t, tag) => [...t.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'g'))].map(m => `'sha256-${sha(m[1])}'`).join(' '), fill = (t, r) => t.replace('{{RULES}}', r).replaceAll('{{BUILD}}', String(version?.build ?? ''));
  return { 'gitthingy/app.js': app, 'gitthingy/app.css': read('css/trunkline.css'), 'gitthingy/app.html': fill(read('app.html'), rules(at, api, raw, login)), 'gitthingy/signed-in.html': fill(end, `default-src 'none'; script-src ${part(end, 'script')}; style-src ${part(end, 'style')}; img-src ${at}gitthingy/img/; base-uri 'none'; form-action 'none'`), 'gitthingy.html': fill(shell, `default-src 'none'; frame-src ${at}gitthingy/app.html${visits ? ` ${at}gitthingy/google.html` : ''}; script-src ${part(shell, 'script')}${visits ? ' https://www.clarity.ms https://scripts.clarity.ms https://eu-assets.i.posthog.com/static/array.js' : ''}${tracker ? ` ${at}gitthingy/trunkline-extra.js` : ''}${visits || tracker ? `; connect-src ${[visits && 'https://*.clarity.ms https://eu.i.posthog.com', tracker].filter(Boolean).join(' ')}` : ''}; style-src ${part(shell, 'style')}; img-src ${at}gitthingy/img/; base-uri 'none'; form-action 'none'`),
    ...(tracker ? { 'gitthingy/trunkline-extra.js': read('trunkline-extra.js').replace('{{ADDRESS}}', tracker) } : {}),
    ...(visits ? { 'gitthingy/google.html': fill(google, `default-src 'none'; script-src ${part(google, 'script')} https://www.googletagmanager.com; connect-src ${GOOGLE}; img-src ${GOOGLE}; frame-src https://www.googletagmanager.com; base-uri 'none'; form-action 'none'`) } : {}) };
}
const put = (out, files) => { mkdirSync(join(out, 'gitthingy'), { recursive: true }); for (const [f, t] of Object.entries(files)) writeFileSync(join(out, f), t); };

export async function build({ out, ...where }) { put(out, await parts(where, JSON.parse(read('version.json')))); cpSync(join(HERE, '../img'), join(out, 'gitthingy/img'), { recursive: true }); }

/** The visit counter's own pages look like Trunkline because they use its own rules and pictures. These are the ones they need, picked out of css/trunkline.css and ../img. They travel inside the Worker (its src/look.js), so its pages load nothing from anywhere. */
const SHARED = new Set('btn main link silk big-silk row menubar who toolbar tb-set tb lcd status cell-msg lamp green panel panel-head head-note dlg dlg-head dlg-body dlg-foot say warn site-top wrap brand small'.split(' ')), PLAIN = /^(:root|\*|html|body|button|a|img|p|ul|ol|h[1-3]|\[hidden\]|:focus-visible|::-webkit-scrollbar.*)$/;
const PICTURES = { logo: 'logo.svg', refresh: 'tool/refresh.svg', map: 'tool/fit.svg', user: 'silk/user.png', page: 'silk/page.png', key: 'silk/key.png', lock: 'silk/lock.png', tick: 'silk/tick.png', error: 'silk/error.png' };
export async function look() {
  const data = f => `data:image/${f.endsWith('.svg') ? 'svg+xml' : 'png'};base64,${readFileSync(join(HERE, '../img', f)).toString('base64')}`, wanted = part => { const names = part.match(/[.#][\w-]+/g); return !/fieldset/.test(part) && (names ? names.every(n => SHARED.has(n.slice(1))) : PLAIN.test(part.trim())); };
  const rules = [...read('css/trunkline.css').replace(/\/\*[\s\S]*?\*\//g, '').split('@media')[0].matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, who, what]) => [who.split(',').filter(wanted).map(w => w.trim()).join(','), what.trim()]).filter(([who]) => who).map(([who, what]) => `${who}{${what}}`).join('');
  const css = `:root{--metal:url(${data('metal.png')});--weave:url(${data('weave.png')})}` + rules.replaceAll('url(img/metal.png)', 'var(--metal)'); if (/url\((?!data:)/.test(css)) throw new Error('The visit counter would have to load a picture from somewhere.');
  return `// Written by gitthingy/source/build.mjs from css/trunkline.css and ../img. Change them there, not here.\nexport const TRUNKLINE = ${JSON.stringify((await transform(css, { loader: 'css', minifyWhitespace: true })).code.trim())};\nexport const PICTURES = ${JSON.stringify(Object.fromEntries(Object.entries(PICTURES).map(([name, f]) => [name, data(f)])), null, 1)};\n`;
}

/** What Cloudflare runs. A change there counts as a new version too. */
const SERVICES = ['../login/index.js', '../login/seal.js', '../workers/tracker/src/index.js', '../workers/tracker/src/pages.js', '../workers/tracker/src/look.js', '../workers/tracker/src/site.js', '../workers/tracker/wrangler.jsonc'];
/** A build that differs from the last one in anything but its number, what Cloudflare runs included, gets a new random number, never one used before. */
export function nextVersion(v, of) { if (v.of === of && v.build) return v; const used = new Set(v.used); let build; do build = randomInt(10000, 100000); while (used.has(build)); return { ...v, build, used: [...v.used, build], of }; }
async function release() {
  writeFileSync(join(HERE, '../workers/tracker/src/look.js'), await look());
  writeFileSync(join(HERE, '../workers/tracker/src/site.js'), `// Written by gitthingy/source/build.mjs from SITE in the top folder's wrangler.jsonc. Change it there, not here.\nexport const SITE = '${ADDRESS.slice(0, -1)}';\n`);
  const old = JSON.parse(read('version.json')), pics = readdirSync(join(HERE, '../img'), { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => join(f.parentPath, f.name)).sort().map(f => sha(readFileSync(f))), services = SERVICES.map(read), of = sha(JSON.stringify([old.name, await parts(), pics, services])), v = nextVersion(old, of); put(SITE, await parts({}, v)); writeFileSync(join(HERE, 'version.json'), JSON.stringify(v, null, 2) + '\n');
  console.log(v === old ? `Nothing changed, still ${label(v)}.` : `${label(v)}.`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await release();
