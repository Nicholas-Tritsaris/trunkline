/**
 * Trunkline's login: a small Cloudflare Worker behind the "Sign in with GitHub" button.
 *
 * GitHub only finishes a sign-in for somebody who holds the app's secret, and a web page cannot keep one. So this
 * service holds the secret and does that single step. It never sees anybody's code, and it keeps nothing about visitors.
 *
 *   1. /in      a small window opens here, shows the two steps, and the visitor presses Continue to GitHub
 *   2. step 1   GitHub's install page, where people choose their repositories. Somebody who has done it before skips it
 *      step 2   GitHub's approval page. GitHub passes it over by itself for anybody who has approved already, so with the
 *               app's setting "Request user authorization (OAuth) during installation" on, both steps are one press.
 *               Without that setting they are two. Both work, and neither needs a change here
 *   3. /back    GitHub sends the visitor back with a code. The code is sealed into a ticket and handed to Trunkline's own
 *               address, never to any other
 *   4. /token   the Trunkline page swaps the ticket for a read-only key that ends after 8 hours. Only the page that started
 *               the sign-in can do it, because only that page knows the word whose fingerprint is sealed in the ticket
 *   5. /out     signing out cancels the key at GitHub
 *
 * The front page, /, is for the owner: it makes the GitHub App in one press and puts its secret straight into the vault.
 */
import { DurableObject } from 'cloudflare:workers';
import { keyFrom, random, same, seal, sha256, unseal } from './seal.js';

const WEB = 'https://github.com', API = 'https://api.github.com', GOING = '__Host-trunkline-go', CHOSE = '__Host-trunkline-chose', SETUP = '__Host-trunkline-setup';

/* ---------- the vault: the GitHub App's own details, and nothing else ---------- */
export class Vault extends DurableObject {
  async read() { return (await this.ctx.storage.get('app')) || null; }
  async save(app) { await this.ctx.storage.put('app', app); }
}
let held = null, at = 0, key = null, keyOf = '';
const vault = env => env.VAULT.get(env.VAULT.idFromName('app'));
/** Kept in memory for a minute, so most visits do not have to open the vault. */
async function appOf(env, fresh = false) {
  if (!held || fresh || Date.now() - at > 60e3) { held = await vault(env).read(); at = Date.now(); }
  if (held && keyOf !== held.clientSecret) { key = await keyFrom(held.clientSecret); keyOf = held.clientSecret; }
  return held;
}

/* ---------- answers ---------- */
const SAFE = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'same-origin', 'strict-transport-security': 'max-age=31536000', 'x-frame-options': 'DENY' };
const esc = t => String(t).replace(/[<>&"']/g, c => `&#${c.charCodeAt(0)};`);
const cookie = (name, value, seconds) => `${name}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Lax`;
const cookieOf = (req, name) => { for (const part of (req.headers.get('cookie') || '').split(/;\s*/)) if (part.startsWith(name + '=')) return part.slice(name.length + 1); return ''; };
const goTo = (to, ...set) => { const h = new Headers({ ...SAFE, 'referrer-policy': 'no-referrer', location: to }); for (const c of set) if (c) h.append('set-cookie', c); return new Response(null, { status: 303, headers: h }); };
/** For the Trunkline page. It runs in a sealed frame, which has no address of its own to name here, and no cookie is ever read for these. */
const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { ...SAFE, 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*' } });
const LOOK = 'html,body{margin:0}body{min-height:100vh;box-sizing:border-box;padding:28px 14px;font:13px/1.55 Tahoma,Verdana,sans-serif;color:#1c2227;background:#d6dce0}main{max-width:470px;margin:0 auto;border:1px solid #8e979f;background:#fff;box-shadow:0 1px 4px rgba(0,0,0,.25)}header{display:flex;align-items:center;gap:10px;padding:10px 16px;border-bottom:4px solid #e9b93a;background:#1c6e40;color:#fff}header b{font:bold 20px "Trebuchet MS",Tahoma,sans-serif}section{padding:6px 18px 16px}h1{margin:12px 0 6px;font:bold 17px "Trebuchet MS",Tahoma,sans-serif;color:#176b3b}ol{padding-left:22px}li{margin:7px 0}button{width:100%;min-height:36px;margin:8px 0;border:1px solid #1f4c7c;border-radius:4px;color:#fff;font:bold 14px Tahoma,Verdana,sans-serif;text-shadow:0 -1px 0 rgba(0,20,50,.55);background:linear-gradient(#93c0ea,#5a97d3 48%,#3277bd 50%,#5da0dd);cursor:pointer}button:hover{background:linear-gradient(#a8cff2,#6ba6df 48%,#3c84cc 50%,#70b1ea)}a{color:#1f55a0}.small{color:#5b656e;font-size:12px}.bad{padding:7px 10px;border:1px solid #c98a8a;background:#fbecec}.good{padding:7px 10px;border:1px solid #8bb795;background:#eaf5ec}code{display:block;margin:8px 0;padding:8px;border:1px solid #8b959d;background:#f6f8f9;font:13px Consolas,monospace;word-break:break-all;user-select:all}'
  + '.way{counter-reset:s;margin:12px 0 14px;padding:0;border:1px solid #b9c1c8;background:#f6f8f9;list-style:none}.way li{counter-increment:s;position:relative;margin:0;padding:10px 12px 11px 48px}.way li+li{border-top:1px solid #d9dfe3}.way li:before{content:counter(s);position:absolute;top:12px;left:13px;width:22px;height:22px;border:1px solid #a87d12;border-radius:3px;background:#e9b93a;color:#1c2227;font:bold 14px/22px "Trebuchet MS",Tahoma,sans-serif;text-align:center}.way .done:before{content:"\\2713";border-color:#12502d;background:#1c6e40;color:#fff}.way strong{display:block;font-size:14px}button.plain{min-height:32px;margin-top:0;border-color:#8e979f;color:#1c2227;font-weight:normal;font-size:13px;text-shadow:none;background:linear-gradient(#fff,#e6eaed 60%,#d9dfe3)}button.plain:hover{background:linear-gradient(#fff,#f0f3f5 60%,#e3e8eb)}';
function page(env, title, body, { status = 200, forms = "'none'", set = '' } = {}) {
  const site = new URL(env.SITE), h = new Headers({ ...SAFE, 'content-type': 'text/html; charset=utf-8', 'content-security-policy': `default-src 'none'; style-src 'unsafe-inline'; img-src ${site.origin}${site.pathname}/img/; form-action ${forms}; frame-ancestors 'none'; base-uri 'none'` }); if (set) h.append('set-cookie', set);
  return new Response(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title><link rel="icon" href="${esc(env.SITE)}/img/logo.svg" type="image/svg+xml"><style>${LOOK}</style></head><body><main><header><img src="${esc(env.SITE)}/img/logo.svg" width="36" height="36" alt=""><b>Trunkline</b></header><section>${body}</section></main></body></html>`, { status, headers: h });
}
/** Trunkline's front page. SITE is the folder beside it, with signed-in.html and the pictures. */
const startOf = site => new URL('/', site).href;
/** Trunkline has moved. While OLD_SITE is set, a sign-in can finish at either address, and the page says at which one it is. One that says nothing is the old one. No other address is ever used. */
const siteOf = (env, at) => [env.SITE, env.OLD_SITE].find(s => s && new URL(s).host === at) || env.OLD_SITE || env.SITE;
/** The one way out for a finished sign-in: Trunkline's own page. The part after # is not sent to any server. */
const home = (site, values, ...set) => goTo(`${site}/signed-in.html#${new URLSearchParams(values)}`, ...set);
const say = (env, title, text, status = 400) => page(env, title, `<h1>${esc(title)}</h1><p>${esc(text)}</p>`, { status });

/** A press on one of this service's own buttons. A form on another site carries that site's name here. */
const ours = (req, url) => { const from = req.headers.get('sec-fetch-site'); return req.headers.get('origin') === url.origin && (!from || from === 'same-origin'); };

/* ---------- what is said to GitHub ---------- */
const ask = (to, init = {}) => fetch(to, { redirect: 'manual', cache: 'no-store', ...init, headers: { 'user-agent': 'Trunkline', accept: 'application/json', ...init.headers } });
async function trade(app, code, verifier, back) {
  const res = await ask(`${WEB}/login/oauth/access_token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: app.clientId, client_secret: app.clientSecret, code, code_verifier: verifier, redirect_uri: back }).toString() }), j = await res.json().catch(() => ({}));
  return res.ok && typeof j.access_token === 'string' ? { token: j.access_token, seconds: Number(j.expires_in) || 0 } : null;   // the refresh token is dropped here on purpose
}
async function cancel(app, token) {
  const res = await ask(`${API}/applications/${encodeURIComponent(app.clientId)}/token`, { method: 'DELETE', headers: { accept: 'application/vnd.github+json', authorization: 'Basic ' + btoa(`${app.clientId}:${app.clientSecret}`), 'content-type': 'application/json' }, body: JSON.stringify({ access_token: token }) });
  await res.body?.cancel(); return [204, 404, 422].includes(res.status);
}
/** The form GitHub shows when the app is made, filled in: it may read code and nothing else. Secret gists need one more permission, which is switched on by hand afterwards (see ../source/README.md). */
const manifest = (env, me, name) => ({
  name, url: startOf(env.SITE), description: 'Draws every repository and gist you choose as one road map. It reads them and changes nothing.', public: true,
  redirect_url: `${me}/created`, callback_urls: [`${me}/back`], request_oauth_on_install: true,
  hook_attributes: { url: `${me}/none`, active: false }, default_events: [], default_permissions: { contents: 'read', metadata: 'read' },
});
async function claim(code) {
  if (!/^[\w-]{8,200}$/.test(code)) return null; const res = await ask(`${API}/app-manifests/${code}/conversions`, { method: 'POST', headers: { accept: 'application/vnd.github+json' } }), j = await res.json().catch(() => null); if (!res.ok || !j?.client_secret || !j.slug) return null;
  // The private key and webhook secret GitHub also sends are never needed, so they are never kept.
  return { owner: Number(j.owner?.id) || 0, login: String(j.owner?.login || ''), app: { id: j.id, name: j.name, slug: j.slug, clientId: j.client_id, clientSecret: j.client_secret } };
}

/* ---------- the owner's page ---------- */
const NAME = 'Trunkline Map', SPARE = 'Trunkline Atlas';
async function front(url, env, note = '', name = NAME, status = 200) {
  const app = await appOf(env, true), state = random(), owner = esc(env.OWNER);
  const form = text => `<form method="post" action="${WEB}/settings/apps/new?state=${state}"><input type="hidden" name="manifest" value="${esc(JSON.stringify(manifest(env, url.origin, name)))}"><button>${text}</button></form>`, more = { status, forms: WEB, set: cookie(SETUP, state, 3600) };
  if (app) return page(env, 'Trunkline login', `<h1>The GitHub login is switched on</h1>${note}<p class="good">You are done here. Go back to Claude and say it is done, and Claude checks it.</p><p><a href="${esc(startOf(env.SITE))}">Open Trunkline</a></p><details class="small"><summary>For the owner: set it up again</summary><p>Only needed if the app was deleted on GitHub. It works for ${owner} alone. Afterwards open the app's settings on GitHub, then <b>Permissions &amp; events</b>, <b>Account permissions</b>, <b>Gists</b>, and pick <b>Read and write</b>. Without it GitHub lists no secret gists.</p>${form('Make a new app on GitHub')}</details>`, more);
  return page(env, 'Trunkline login', `<h1>Switch on the GitHub login</h1>${note}<p>This page works for the GitHub account <b>${owner}</b> only.</p><ol><li>Open <a href="${WEB}/settings/profile" target="_blank" rel="noopener noreferrer">your GitHub settings</a>. The name at the top has to be <b>${owner}</b>. If GitHub shows another account or asks you to sign in, do that first.</li><li>Come back here and press the button below. GitHub opens with everything filled in.</li><li>Press <b>Create GitHub App</b> on GitHub. You come back here by yourself.</li></ol>${form('Create the app on GitHub')}<p class="small">GitHub may ask for your password first, on its own page. The app may read the repositories people choose, and it cannot change anything.</p>`, more);
}
async function created(req, url, env) {
  const bad = (text, name) => front(url, env, `<p class="bad">${text}</p>`, name, 400);
  if (!(await same(cookieOf(req, SETUP), url.searchParams.get('state')))) return bad('That took too long, or it was started in another window. Press the button again.');
  const got = await claim(url.searchParams.get('code') || ''); if (!got) return bad('GitHub did not finish. Wait a minute and press the button again.');
  // Only an app that belongs to the owner's own GitHub account is accepted, so a stranger who finds this page first gets nowhere.
  if (!Number(env.OWNER_ID) || got.owner !== Number(env.OWNER_ID)) return bad(`GitHub made that app on the account <b>${esc(got.login)}</b>, so it was not used. Switch GitHub to <b>${esc(env.OWNER)}</b> and press the button again. The spare app does nothing, and you can delete it in that account's GitHub settings.`, SPARE);
  await vault(env).save(got.app); await appOf(env, true); return goTo('/', cookie(SETUP, '', 0));
}

/* ---------- signing in ---------- */
const PRINT = /^[\w-]{43}$/, TAB = /^[\w-]{16,64}$/;
async function start(req, url, env) {
  const c = url.searchParams.get('c') || '', n = url.searchParams.get('n') || '', before = cookieOf(req, CHOSE) === '1', site = siteOf(env, url.searchParams.get('at')), at = new URL(site).host; if (!PRINT.test(c) || !TAB.test(n)) return goTo(startOf(env.SITE)); if (!(await appOf(env))) return say(env, 'Not switched on yet', 'The GitHub login is not ready. A pasted token works in the meantime.', 503);
  // Somebody who has the app already sees its settings on GitHub instead of an Install button, and GitHub does not send them on from there.
  const again = !before && (await unseal(key, 'going', cookieOf(req, GOING)))?.step === 1, steps = before ? '<li class="done"><strong>Choose your repositories</strong>Done before in this browser. Trunkline has a button to change them.</li><li><strong>Authorize Trunkline</strong>GitHub lets you straight in if you have approved it before.</li>'
    : '<li><strong>Choose your repositories</strong>GitHub asks which ones Trunkline may read. Pick <b>All repositories</b>, or only some, then press the green button.</li><li><strong>Authorize Trunkline</strong>That signs you in. Trunkline only reads. GitHub has no read-only choice for gists, so its page may mention writing them.</li>';
  return page(env, 'Sign in to Trunkline', `<h1>Sign in to Trunkline</h1><form method="post" action="/go"><input type="hidden" name="c" value="${c}"><input type="hidden" name="n" value="${n}"><input type="hidden" name="at" value="${at}"><ol class="way">${steps}</ol>${again ? '<p class="good">Did GitHub show Trunkline Map as installed already? Then step 1 is done. Press the second button.</p>' : ''}<button name="step" value="${before ? 2 : 1}" autofocus>Continue to GitHub</button>${before ? '' : '<button name="step" value="2" class="plain">I did step 1 before, go to step 2</button>'}</form><p class="small">This signs in the Trunkline page at ${esc(at)}. If you did not press Sign in with GitHub there, close this window.</p>`, { forms: `'self' ${WEB} ${new URL(site).origin}` });
}
async function go(req, url, env) {
  const f = new URLSearchParams((await req.text()).slice(0, 1000)), c = f.get('c') || '', n = f.get('n') || '', at = new URL(siteOf(env, f.get('at'))).host, app = await appOf(env); if (!ours(req, url) || !PRINT.test(c) || !TAB.test(n) || !app) return say(env, 'That did not work', 'Close this window and press Sign in with GitHub again.', 403);
  if (f.get('step') !== '1') return authorize(app, url, { c, n, at }, remember());
  const state = random(); return goTo(`${WEB}/apps/${app.slug}/installations/new?${new URLSearchParams({ state })}`, cookie(GOING, await seal(key, 'going', { state, c, n, at, step: 1 }, 1800), 1800));
}
/** Says only that step 1 has been done in this browser, so that the next sign-in can leave it out. */
const remember = () => cookie(CHOSE, '1', 31536000);
/** Step 2. offline_access makes the key end by itself after 8 hours, however the app is set up. GitHub Apps have no other scopes. */
async function authorize(app, url, { c, n, at }, ...set) {
  const state = random(); return goTo(`${WEB}/login/oauth/authorize?${new URLSearchParams({ client_id: app.clientId, redirect_uri: `${url.origin}/back`, state, code_challenge: c, code_challenge_method: 'S256', scope: 'offline_access' })}`, cookie(GOING, await seal(key, 'going', { state, c, n, at, step: 2 }, 600), 600), ...set);
}
/**
 * The way back from GitHub, for both steps. After step 1 it is /chosen or /back, depending on the app's settings.
 * What GitHub sends after step 1 is never trusted or used: it only leads on to step 2 in the browser that began step 1.
 */
async function back(req, url, env) {
  const app = await appOf(env), q = url.searchParams, state = q.get('state'), going = app && await unseal(key, 'going', cookieOf(req, GOING)), mine = !!going && await same(going.state, state), done = cookie(GOING, '', 0);
  // The state must match the one this same browser was given a moment ago, when somebody pressed Continue in it.
  if (mine && q.get('error')) return home(siteOf(env, going.at), { n: going.n, e: q.get('error') === 'access_denied' ? 'cancelled' : 'failed' }, done);
  if (mine && going.step === 2) return home(siteOf(env, going.at), /^[\w-]{8,200}$/.test(q.get('code') || '') ? { n: going.n, t: await seal(key, 'ticket', { code: q.get('code'), c: going.c }, 300) } : { n: going.n, e: 'failed' }, done);
  if (!mine && url.pathname === '/back' && !q.has('setup_action') && !q.has('installation_id')) return say(env, 'That sign-in has run out', 'Close this window and press Sign in with GitHub again.');
  // An organisation's member can only ask its owner, so then nothing has been chosen yet.
  const asked = q.get('setup_action') === 'request', set = asked ? '' : remember(); if (going?.step === 1 && (mine || !state)) return authorize(app, url, going, set);
  return home(siteOf(env), { chosen: asked ? 'asked' : 'yes' }, set);
}

/* ---------- requests from the Trunkline page ---------- */
async function token(req, url, env) {
  const app = await appOf(env); let f = {}; try { f = JSON.parse((await req.text()).slice(0, 4000)); } catch { } const v = String(f?.verifier || ''), t = app && /^[\w-]{43,128}$/.test(v) && await unseal(key, 'ticket', String(f.ticket || ''));
  if (!t || !(await same(t.c, await sha256(v)))) return json({ error: 'That sign-in has run out. Press Sign in with GitHub again.' }, 400);
  const got = await trade(app, t.code, v, `${url.origin}/back`); return got ? json(got) : json({ error: 'GitHub did not finish the sign-in. Press Sign in with GitHub again.' }, 502);
}
async function out(req, env) { const app = await appOf(env), t = (await req.text()).slice(0, 400); if (!app || !/^ghu_\w{20,300}$/.test(t)) return json({ ended: false }, 400); return json({ ended: await cancel(app, t) }); }
async function status(env) { const app = await appOf(env); return json(app ? { ready: true, choose: `${WEB}/apps/${app.slug}/installations/new` } : { ready: false }); }

export default {
  async fetch(req, env) {
    const url = new URL(req.url), is = (m, p) => req.method === m && url.pathname === p;
    try {
      if (url.protocol !== 'https:') return Response.redirect(`https://${url.host}/`, 308);
      if (is('GET', '/status')) return await status(env); if (is('POST', '/token')) return await token(req, url, env); if (is('POST', '/out')) return await out(req, env);
      if (is('GET', '/in')) return await start(req, url, env); if (is('POST', '/go')) return await go(req, url, env); if (is('GET', '/back') || is('GET', '/chosen')) return await back(req, url, env);
      if (is('GET', '/')) return await front(url, env); if (is('GET', '/setup')) return goTo('/'); if (is('GET', '/created')) return await created(req, url, env);
      return say(env, 'Nothing here', `Trunkline is at ${new URL(env.SITE).host}.`, 404);
    } catch (e) {
      console.error('Trunkline login:', e?.name);   // never the request, which can hold a ticket
      return ['/status', '/token', '/out'].includes(url.pathname) ? json({ error: 'The login service had a problem. Try again in a moment.' }, 500) : say(env, 'Something went wrong', 'Close this window and try again in a moment.', 500);
    }
  },
};
