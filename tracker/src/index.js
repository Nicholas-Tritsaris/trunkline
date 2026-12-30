/**
 * Trunkline's own visit counter: a small Cloudflare Worker, apart from the one that runs the GitHub login.
 *
 *   POST /collect              one visit with the details of the device, sent by the page of somebody who pressed Agree. The answer is always "ok"
 *   GET  /log                  the same visit without the details, for a page where the part that finds them did not load
 *   GET  /dashboard            the visits. Only the people in PEOPLE (wrangler.jsonc) get in, with their GitHub account
 *   GET  /dashboard/api        the same, as JSON
 *   POST /dashboard/in         to GitHub, and back at /dashboard/back
 *   POST /dashboard/out        signs out
 *   GET  /dashboard/setup      for the owner: makes the GitHub App in one press, and puts its secret straight into the vault
 *   every night                visits older than 12 months are deleted
 *
 * Everything visitors send can be made up by anybody. It goes into the database as values, never as SQL, and onto the
 * dashboard as text, never as HTML.
 */
import { DurableObject } from 'cloudflare:workers';
import { random, same, sha256 } from '../../login/seal.js';
import { DASHBOARD, esc, page } from './pages.js';
import { SITE } from './site.js';

const WEB = 'https://github.com', API = 'https://api.github.com', NAME = 'Trunkline Visits', SPARE = 'Trunkline Visits Dashboard';
const IN = '__Host-visits', GOING = '__Host-visits-go', SETUP = '__Host-visits-setup', HOURS = 8, KEEP_YEARS = 1;

/* ---------- the vault: the GitHub App's own details, and who is signed in ---------- */
export class Vault extends DurableObject {
  async app() { return (await this.ctx.storage.get('app')) || null; }
  /** A new app signs everybody out. */
  async save(app) { await this.ctx.storage.deleteAll(); await this.ctx.storage.put('app', app); }
  /** Sessions are kept under the fingerprint of their key, so nothing in here can be used to sign in. */
  async open(print, id) { await this.tidy(); await this.ctx.storage.put('in ' + print, { id, until: Date.now() + HOURS * 3600e3 }); }
  async who(print) { const s = await this.ctx.storage.get('in ' + print); return s && s.until > Date.now() ? s.id : null; }
  async close(print) { await this.ctx.storage.delete('in ' + print); }
  async tidy() { for (const [k, s] of await this.ctx.storage.list({ prefix: 'in ' })) if (s.until <= Date.now()) await this.ctx.storage.delete(k); }
}
const vault = env => env.VAULT.get(env.VAULT.idFromName('visits'));

/* ---------- /log ---------- */
const cut = (text, most) => String(text ?? '').trim().slice(0, most) || null;
/** The path alone. Anything after ? or # could hold something private, so it is dropped here too, whatever the page sent. */
const pathOf = text => { const p = String(text ?? '').split(/[?#]/)[0]; return p.startsWith('/') ? cut(p, 256) : null; };
/** The site somebody came from, without the page on it. */
const siteOf = text => { try { const u = new URL(text); return /^https?:$/.test(u.protocol) ? cut(u.origin + '/', 512) : null; } catch { return null; } };
const addressOf = h => cut((h.get('cf-connecting-ip') || (h.get('x-forwarded-for') || '').split(',')[0]).trim().replace(/^::ffff:/i, ''), 64);
const CORS = { 'access-control-allow-origin': SITE, 'access-control-allow-methods': 'GET, OPTIONS', vary: 'Origin', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
/** A browser that asks not to be tracked is never counted, whatever the page did. */
const refuses = h => h.get('dnt') === '1' || h.get('sec-gpc') === '1';
/** The visitor never waits for the database and never hears of its troubles. */
const keep = (env, ctx, row) => ctx.waitUntil(env.DB.prepare(`INSERT INTO visits (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row).map(() => '?').join(', ')})`).bind(...Object.values(row)).run().catch(e => console.error('A visit was not saved:', e?.message)));

function log(req, url, env, ctx) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'GET') return new Response('Method not allowed', { status: 405, headers: { ...CORS, allow: 'GET, OPTIONS' } });
  const h = req.headers, q = url.searchParams;
  if (!refuses(h)) keep(env, ctx, { ts: new Date().toISOString(), ip: addressOf(h), page: pathOf(q.get('page')), referer: siteOf(q.get('referer')), ua: cut(h.get('user-agent'), 512), screen: cut(q.get('screen'), 32), tz: cut(q.get('tz'), 64), lang: cut(q.get('lang'), 32) });
  return new Response('ok', { headers: { ...CORS, 'content-type': 'text/plain; charset=utf-8' } });
}

/* ---------- /collect ---------- */
/** Trunkline was at the second address until it moved. While somebody may still have that page open, its visits count too. */
const FROM = [SITE, 'https://blocksco.moe.page'], POSTS = { ...CORS, 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type' }, MOST = 8192;
/**
 * The only things the page may send (source/trunkline-extra.js), in the order they are kept. A number is the longest
 * text allowed, NUMBER and YESNO are what they say. Everything else is dropped. What a browser did not tell is kept as null.
 */
const NUMBER = 'number', YESNO = 'boolean', FIELDS = {
  page: 256, referer: 512, useragent: 512, browser: 64, language: 32, languages: 256, timezone: 64, offset: 16, screen: 32, colorgamut: 16, pixelratio: NUMBER, platform: 64, vendor: 64, 'CPU Threads': NUMBER, RAM: NUMBER, touchsupport: YESNO,
  cookiesenabled: YESNO, localstorage: YESNO, sessionstorage: YESNO, indexeddb: YESNO, opendatabase: YESNO, darkmode: YESNO, reducedmotion: YESNO, contrast: 32, forcedcolors: YESNO, monochrome: YESNO, hdr: YESNO, datetime: 40, date: 16, bot: YESNO,
  RTT: NUMBER, downlink: NUMBER, ECT: 16, audiodevices: NUMBER, audioinput: NUMBER, videoinput: NUMBER, audiooutput: NUMBER, battery: 32, accelerometer: YESNO, gyroscope: YESNO, adblock: YESNO, applepay: YESNO, googlepay: YESNO, incognito: YESNO, fingerprint: 16,
};
const fit = (value, kind) => typeof kind === 'number' ? (typeof value === 'string' ? cut(value, kind) : null) : typeof value === kind && (kind !== NUMBER || Number.isFinite(value)) ? value : null;
/** The text of a request, or null when it is longer than any real page would send. */
async function small(req) { let text = '', size = 0; const read = new TextDecoder(); for await (const part of req.body ?? []) { size += part.byteLength; if (size > MOST) return null; text += read.decode(part, { stream: true }); } return text + read.decode(); }
/** Where Cloudflare puts the visitor's internet address on the map. It does not say how exact that is, so both of those stay null. */
const placeOf = (cf = {}) => { const at = x => x != null && x !== '' && Number.isFinite(Number(x)) ? Number(x) : null; return { country: cut(cf.country, 8), city: cut(cf.city, 128), state: cut(cf.region, 128), isp: cut(cf.asOrganization, 128), latitude: at(cf.latitude), longitude: at(cf.longitude), accuracy: null, 'accuracy-radius': null }; };

async function collect(req, url, env, ctx) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: POSTS });
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: { ...POSTS, allow: 'POST, OPTIONS' } });
  const ok = new Response('ok', { headers: { ...POSTS, 'content-type': 'text/plain; charset=utf-8' } }), h = req.headers;
  // Browsers always say which site a request like this comes from, so other sites cannot add their visitors to this count.
  if (refuses(h) || !FROM.includes(h.get('origin'))) return ok;
  let sent; try { sent = JSON.parse(await small(req)); } catch { } if (!sent || typeof sent !== 'object' || Array.isArray(sent)) return ok;
  const data = Object.fromEntries(Object.entries(FIELDS).map(([name, kind]) => [name, Object.hasOwn(sent, name) ? fit(sent[name], kind) : null])), ts = new Date().toISOString(), ip = addressOf(h), place = placeOf(req.cf);
  Object.assign(data, { page: pathOf(data.page), referer: siteOf(data.referer), fingerprint: /^[0-9a-z]{7}$/.test(data.fingerprint) ? data.fingerprint : null, datetime: ts, ip, ...place });
  keep(env, ctx, { ts, ip, page: data.page, referer: data.referer, ua: data.useragent, screen: data.screen, tz: data.timezone, lang: data.language, browser: data.browser, platform: data.platform, fingerprint: data.fingerprint, country: place.country, city: place.city, state: place.state, isp: place.isp, lat: place.latitude, lon: place.longitude, event: url.searchParams.get('event') === 'popstate' ? 'popstate' : null, data: JSON.stringify(data) });
  return ok;
}

/* ---------- the dashboard's door ---------- */
const cookie = (name, value, seconds) => `${name}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Lax`;
const cookieOf = (req, name) => { for (const part of (req.headers.get('cookie') || '').split(/;\s*/)) if (part.startsWith(name + '=')) return part.slice(name.length + 1); return ''; };
const goTo = (to, ...set) => { const h = new Headers({ location: to, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' }); for (const c of set) h.append('set-cookie', c); return new Response(null, { status: 303, headers: h }); };
/** A press on one of this Worker's own buttons. A form on another site carries that site's name here. */
const ours = (req, url) => { const from = req.headers.get('sec-fetch-site'); return req.headers.get('origin') === url.origin && (!from || from === 'same-origin'); };
const nameOf = (env, id) => (id && Object.hasOwn(env.PEOPLE, id) ? env.PEOPLE[id] : null);

/** Who is asking, or null. The browser holds only a random key. The account number comes from the vault, and it is looked up in PEOPLE every time. */
async function who(req, env) {
  const key = cookieOf(req, IN); if (!/^[\w-]{43}$/.test(key)) return null;
  return nameOf(env, await vault(env).who(await sha256(key)));
}

/* ---------- signing in ---------- */
const say = (title, text, status = 403, set, icon = 'error') => page(title, { icon, text: `<p>${text}</p>`, foot: '<a class="btn" href="/dashboard">Back to the dashboard</a>' }, { status, set });
const door = () => page('Trunkline visits', { icon: 'lock', text: '<p>This page is private. Sign in with the GitHub account that was given access.</p><p class="small">Trunkline learns your account name from GitHub and nothing else.</p>', foot: '<form method="post" action="/dashboard/in"><button class="btn main">Sign in with GitHub</button></form>' }, { status: 403, forms: `'self' ${WEB}` });

async function start(req, url, env) {
  if (!ours(req, url)) return say('That did not work', 'Open the dashboard and press the button there.');
  const app = await vault(env).app(); if (!app) return say('Not switched on yet', `The owner has to <a href="/dashboard/setup">make the GitHub app</a> first.`, 503);
  const state = random(), verifier = random();
  return goTo(`${WEB}/login/oauth/authorize?${new URLSearchParams({ client_id: app.clientId, redirect_uri: `${url.origin}/dashboard/back`, state, code_challenge: await sha256(verifier), code_challenge_method: 'S256', allow_signup: 'false' })}`, cookie(GOING, `${state}.${verifier}`, 600));
}
async function back(req, url, env, ctx) {
  const q = url.searchParams, [state, verifier] = cookieOf(req, GOING).split('.'), done = cookie(GOING, '', 0), app = await vault(env).app();
  // The state must be the one this same browser was given a moment ago, when somebody pressed the button in it.
  if (!app || !verifier || !(await same(state, q.get('state')))) return say('That sign-in has run out', 'Go back and press the button again.', 403, done);
  if (!/^[\w-]{8,200}$/.test(q.get('code') || '')) return say('Not signed in', 'GitHub did not finish the sign-in. Go back and press the button again.', 403, done);
  const token = await trade(app, q.get('code'), verifier, `${url.origin}/dashboard/back`), id = token && await accountOf(token);
  if (token) ctx.waitUntil(cancel(app, token));   // GitHub's key has done its one job, so it is thrown away
  if (!id) return say('Not signed in', 'GitHub did not finish the sign-in. Go back and press the button again.', 502, done);
  if (!nameOf(env, id)) return say('No access', 'This page is private, and that GitHub account is not on its list.', 403, done, 'lock');
  const key = random(); await vault(env).open(await sha256(key), id);
  return goTo('/dashboard', done, cookie(IN, key, HOURS * 3600));
}
async function leave(req, url, env) {
  if (!ours(req, url)) return say('That did not work', 'Open the dashboard and press Sign out there.');
  const key = cookieOf(req, IN); if (key) await vault(env).close(await sha256(key)); return goTo('/dashboard', cookie(IN, '', 0));
}

/* ---------- what is said to GitHub ---------- */
const ask = (to, init = {}) => fetch(to, { redirect: 'manual', ...init, headers: { 'user-agent': 'Trunkline', accept: 'application/json', ...init.headers } });
async function trade(app, code, verifier, back) {
  const res = await ask(`${WEB}/login/oauth/access_token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: app.clientId, client_secret: app.clientSecret, code, code_verifier: verifier, redirect_uri: back }).toString() }), j = await res.json().catch(() => ({}));
  return res.ok && typeof j.access_token === 'string' ? j.access_token : null;
}
/** The account's number, as text. Names can be changed and taken over by somebody else, numbers cannot. */
async function accountOf(token) { const res = await ask(`${API}/user`, { headers: { accept: 'application/vnd.github+json', authorization: `Bearer ${token}` } }), j = await res.json().catch(() => ({})); return res.ok && Number.isSafeInteger(j.id) && j.id > 0 ? String(j.id) : null; }
async function cancel(app, token) {
  try { const res = await ask(`${API}/applications/${encodeURIComponent(app.clientId)}/token`, { method: 'DELETE', headers: { accept: 'application/vnd.github+json', authorization: 'Basic ' + btoa(`${app.clientId}:${app.clientSecret}`), 'content-type': 'application/json' }, body: JSON.stringify({ access_token: token }) }); await res.body?.cancel(); } catch (e) { console.error('GitHub did not cancel a key:', e?.name); }
}

/* ---------- the owner's page: makes the GitHub App ---------- */
/** The form GitHub shows, filled in. No permissions at all: the app can learn who signed in and nothing more. It has to be public, or GitHub lets only its owner use it. */
const manifest = (me, name) => ({ name, url: `${SITE}/`, description: 'Opens the visit counter of Trunkline for the people who run it. It learns your account name and nothing else.', public: true, redirect_url: `${me}/dashboard/created`, callback_urls: [`${me}/dashboard/back`], hook_attributes: { url: `${me}/none`, active: false }, default_events: [], default_permissions: {} });
async function setup(url, env, { note = '', name = NAME, status = 200 } = {}) {
  const app = await vault(env).app(), state = random(), owner = esc(env.OWNER), form = (text, main = '') => `<form method="post" action="${WEB}/settings/apps/new?state=${state}"><input type="hidden" name="manifest" value="${esc(JSON.stringify(manifest(url.origin, name)))}"><button class="btn${main}">${text}</button></form>`, more = { status, forms: WEB, set: cookie(SETUP, state, 3600) };
  if (app) return page('Dashboard login', { name: 'The dashboard login is switched on', icon: 'tick', text: `${note}<p class="good">You are done here.</p><details class="small"><summary>For the owner: set it up again</summary><p>Only needed if the app was deleted on GitHub. It works for ${owner} alone, and it signs everybody out.</p>${form('Make a new app on GitHub')}</details>`, foot: '<a class="btn main" href="/dashboard">Open the dashboard</a>' }, more);
  return page('Dashboard login', { name: 'Switch on the dashboard login', icon: 'key', text: `${note}<p>This page works for the GitHub account <b>${owner}</b> only.</p><ol><li>Open <a href="${WEB}/settings/profile" target="_blank" rel="noopener noreferrer">your GitHub settings</a>. The name at the top has to be <b>${owner}</b>. If GitHub shows another account or asks you to sign in, do that first.</li><li>Come back here and press the button below. GitHub opens with the name filled in.</li><li>Press <b>Create GitHub App</b> on GitHub. You come back here by yourself.</li></ol><p class="small">GitHub may ask for your password first, on its own page. The app has no permissions. It only tells this page who signed in.</p>`, foot: form('Create the app on GitHub', ' main') }, more);
}
async function created(req, url, env) {
  const bad = (text, name) => setup(url, env, { note: `<p class="warn">${text}</p>`, name, status: 400 }), code = url.searchParams.get('code') || '';
  if (!(await same(cookieOf(req, SETUP), url.searchParams.get('state')))) return bad('That took too long, or it was started in another window. Press the button again.');
  const res = /^[\w-]{8,200}$/.test(code) ? await ask(`${API}/app-manifests/${code}/conversions`, { method: 'POST', headers: { accept: 'application/vnd.github+json' } }) : null, j = await res?.json().catch(() => null);
  if (!res?.ok || !j?.client_id || !j.client_secret) return bad('GitHub did not finish. Wait a minute and press the button again.');
  // Only an app that belongs to the owner's own GitHub account is accepted, so a stranger who finds this page first gets nowhere.
  if (!Number(env.OWNER_ID) || Number(j.owner?.id) !== Number(env.OWNER_ID)) return bad(`GitHub made that app on the account <b>${esc(j.owner?.login)}</b>, so it was not used. Switch GitHub to <b>${esc(env.OWNER)}</b> and press the button again. The spare app does nothing, and you can delete it in that account's GitHub settings.`, SPARE);
  // The private key and webhook secret GitHub also sends are never needed, so they are never kept.
  await vault(env).save({ id: j.id, slug: j.slug, clientId: j.client_id, clientSecret: j.client_secret }); return goTo('/dashboard/setup', cookie(SETUP, '', 0));
}

/* ---------- the visits ---------- */
/** A move back or forward within the page is kept, but it is not another visit. */
const VISIT = 'event IS NULL';
const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'cross-origin-resource-policy': 'same-origin' } });
async function visits(env) {
  const [all, day, pages, recent] = await env.DB.batch([
    env.DB.prepare(`SELECT count(*) AS total, count(DISTINCT ip) AS unique_ips FROM visits WHERE ${VISIT}`),
    env.DB.prepare(`SELECT count(*) AS n FROM visits WHERE ts >= ? AND ${VISIT}`).bind(new Date(Date.now() - 864e5).toISOString()),
    env.DB.prepare(`SELECT page, count(*) AS count FROM visits WHERE ${VISIT} GROUP BY page ORDER BY count DESC, page LIMIT 50`),
    env.DB.prepare(`SELECT ts, page, ip, referer, ua, screen, tz, lang, browser, platform, fingerprint, country, city, state, isp, data FROM visits WHERE ${VISIT} ORDER BY ts DESC, id DESC LIMIT 200`),
  ]);
  return { total: all.results[0].total, last_24h: day.results[0].n, unique_ips: all.results[0].unique_ips, by_page: pages.results, recent: recent.results.map(r => ({ ...r, data: r.data && JSON.parse(r.data) })) };
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url), is = (m, p) => req.method === m && url.pathname === p;
    try {
      if (url.pathname === '/log') return log(req, url, env, ctx); if (url.pathname === '/collect') return await collect(req, url, env, ctx);
      if (url.protocol !== 'https:') return Response.redirect(`https://${url.host}/dashboard`, 308);
      if (is('GET', '/dashboard')) { const name = await who(req, env); return name ? DASHBOARD(name) : door(); }
      if (is('GET', '/dashboard/api')) return (await who(req, env)) ? json(await visits(env)) : json({ error: 'Sign in first.' }, 403);
      if (is('POST', '/dashboard/in')) return await start(req, url, env); if (is('GET', '/dashboard/back')) return await back(req, url, env, ctx); if (is('POST', '/dashboard/out')) return await leave(req, url, env);
      if (is('GET', '/dashboard/setup')) return await setup(url, env); if (is('GET', '/dashboard/created')) return await created(req, url, env);
      return new Response('Nothing here', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
    } catch (e) {
      console.error('Trunkline visits:', e?.name, url.pathname);
      return ['/log', '/collect'].includes(url.pathname) ? new Response('ok', { headers: url.pathname === '/log' ? CORS : POSTS }) : url.pathname === '/dashboard/api' ? json({ error: 'The database did not answer. Try again in a moment.' }, 503) : say('Something went wrong', 'Try again in a moment.', 500);
    }
  },
  async scheduled(event, env) {
    const old = new Date(event.scheduledTime); old.setUTCFullYear(old.getUTCFullYear() - KEEP_YEARS);
    await env.DB.prepare('DELETE FROM visits WHERE ts < ?').bind(old.toISOString()).run(); await vault(env).tidy();
  },
};
