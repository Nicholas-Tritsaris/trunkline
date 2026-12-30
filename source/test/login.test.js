/** The login service, in Cloudflare's own runtime, with several people and a few who should get nowhere. */
import test, { before, after } from 'node:test'; import assert from 'node:assert/strict'; import { createHash, randomBytes } from 'node:crypto';
import { fakeGitHub } from './github.js'; import { SERVICE, startService } from './service.js';
const OWNER = { id: 236722840, login: 'Nicholas-Tritsaris' }, ANN = { id: 11, login: 'ann', name: 'Ann' }, BOB = { id: 22, login: 'bob' }, HOME = 'https://trunkline.moe.page/app/signed-in.html'; let gh, site;
before(async () => { gh = await fakeGitHub({ people: [OWNER, ANN, BOB], repos: [{ id: 'ann/diary', private: true, files: { 'plan.txt': 'hush' } }], installs: { ann: ['ann/diary'] } }); site = await startService(gh, { OLD_SITE: '' }); });
after(async () => { await site?.stop(); gh?.close(); });

/** One browser: keeps cookies, and says where a press came from as browsers do. */
function browser() {
  const jar = new Map(), b = { jar, set: [] };
  b.go = async (path, { method = 'GET', headers = {}, body } = {}) => { const r = await site.go(path, { method, body, headers: { ...(jar.size ? { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } : {}), ...(method === 'POST' ? { origin: SERVICE, 'sec-fetch-site': 'same-origin' } : {}), ...headers } }); b.set = r.headers.getSetCookie(); for (const c of b.set) { const [, k, v] = c.match(/^([^=]+)=([^;]*)/); if (/Max-Age=0/.test(c)) jar.delete(k); else jar.set(k, v); } const text = await r.text(); return { status: r.status, headers: r.headers, to: r.headers.get('location'), text, json: () => JSON.parse(text) }; };
  /** Presses one of the two buttons: 1 starts at choosing repositories, 2 goes straight to approving. */
  b.press = (c, n, more = {}, step = 2) => b.go('/go', { method: 'POST', body: new URLSearchParams({ c, n, step }).toString(), ...more });
  return b;
}
const pair = () => { const verifier = randomBytes(48).toString('base64url'); return { verifier, c: createHash('sha256').update(verifier).digest('base64url'), n: randomBytes(16).toString('base64url') }; };
/** GitHub's side: somebody approves, and GitHub gives the address to go back to. */
const approve = async (address, as) => (await fetch(address.replace('https://github.com', gh.url) + '&as=' + as, { redirect: 'manual' })).headers.get('location');
const landed = to => { assert.ok(to.startsWith(HOME + '#'), to); return Object.fromEntries(new URLSearchParams(to.split('#')[1])); };
const swap = (b, ticket, verifier) => b.go('/token', { method: 'POST', headers: { origin: 'null', 'sec-fetch-site': 'cross-site' }, body: JSON.stringify({ ticket, verifier }) });
async function signIn(as, b = browser(), p = pair()) { const got = landed((await b.go(await approve((await b.press(p.c, p.n)).to, as))).to); assert.equal(got.n, p.n); return { ...p, ticket: got.t, b }; }

const make = async (b, as) => { const t = (await b.go('/')).text, un = s => s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n)), action = t.match(/action="([^"]+)"/)[1], manifest = un(t.match(/name="manifest" value="([^"]+)"/)[1]); assert.ok(action.startsWith('https://github.com/settings/apps/new?state=')); const html = await (await fetch(action.replace('https://github.com', gh.url), { method: 'POST', body: new URLSearchParams({ manifest }) })).text(), link = html.match(new RegExp(`href="(/make/[^"]*as=${as}[^"]*)"`))[1].replace(/&amp;/g, '&'); return { m: JSON.parse(manifest), back: (await fetch(gh.url + link, { redirect: 'manual' })).headers.get('location') }; };

test('before the app is made: the page is told it is off, and nobody can start', async () => { const b = browser(), s = await b.go('/status', { headers: { origin: 'null' } }); assert.deepEqual(s.json(), { ready: false }); assert.equal(s.headers.get('access-control-allow-origin'), '*'); const p = pair(); assert.equal((await b.go(`/in?c=${p.c}&n=${p.n}`)).status, 503); assert.equal((await b.press(p.c, p.n)).status, 403); assert.equal((await b.go('/back?code=abcdefgh12&state=x')).status, 400); assert.equal((await swap(b, 'x', p.verifier)).status, 400); });

test('making the app: only the owner\'s account counts, and the secret never leaves', async () => {
  const other = browser(), bad = await make(other, 'bob'), r = await other.go(bad.back); assert.equal(r.status, 400); assert.match(r.text, /on the account <b>bob<\/b>/); assert.match(r.text, /Trunkline Atlas/, 'another name, since the first is now taken'); assert.equal((await other.go('/status')).json().ready, false); gh.apps.length = 0;
  const b = browser(), { m, back } = await make(b, OWNER.login); assert.deepEqual(m.default_permissions, { contents: 'read', metadata: 'read' }); assert.equal(m.public, true); assert.equal(m.hook_attributes.active, false); assert.equal(m.name, 'Trunkline Map'); assert.deepEqual(m.callback_urls, [SERVICE + '/back']); assert.equal(m.request_oauth_on_install, true); assert.equal(m.setup_url, undefined, 'GitHub leaves the setup address out when both steps are one');
  assert.equal((await browser().go(back)).status, 400, 'the way back, opened in another browser'); const done = await b.go(back); assert.equal(done.to, '/'); const f = await b.go('/'); assert.match(f.text, /switched on/); assert.equal((await b.go('/setup')).to, '/'); assert.ok(!f.text.includes(gh.apps.at(-1).client_secret) && !f.text.includes(gh.apps.at(-1).client_id));
  assert.deepEqual((await browser().go('/status')).json(), { ready: true, choose: 'https://github.com/apps/trunkline-map/installations/new' });
});

test('signing in: a press, GitHub, a ticket, and a key that only the page that started can fetch', async () => {
  const b = browser(), p = pair(), page = await b.go(`/in?c=${p.c}&n=${p.n}`); assert.match(page.text, /Choose your repositories.*Authorize Trunkline.*name="step" value="1"[^>]*>Continue to GitHub.*name="step" value="2"[^>]*>I did step 1 before/); assert.ok(!/installed already/.test(page.text)); assert.match(page.headers.get('content-security-policy'), /default-src 'none'.*frame-ancestors 'none'/); assert.match(page.headers.get('content-security-policy'), /form-action 'self' https:\/\/github\.com https:\/\/trunkline\.moe\.page;/, 'somebody GitHub knows already comes all the way back to Trunkline in one go, and browsers hold every hop of that to this list'); assert.equal(b.jar.size, 0);
  const to = new URL((await b.press(p.c, p.n)).to); assert.equal(to.origin + to.pathname, 'https://github.com/login/oauth/authorize'); assert.equal(to.searchParams.get('code_challenge'), p.c); assert.equal(to.searchParams.get('scope'), 'offline_access'); assert.match(b.set[0], /^__Host-trunkline-go=.+; Path=\/; Max-Age=600; HttpOnly; Secure; SameSite=Lax$/); assert.match(b.set[1], /^__Host-trunkline-chose=1; Path=\/; Max-Age=31536000; HttpOnly; Secure; SameSite=Lax$/);
  const where = await approve(to.href, 'ann'), r = await b.go(where), got = landed(r.to); assert.ok(!r.to.includes(new URL(where).searchParams.get('code')), 'GitHub\'s own code stays inside the ticket'); assert.deepEqual([...b.jar.keys()], ['__Host-trunkline-chose']); assert.ok(!r.to.includes('ghu_'));
  assert.equal((await swap(browser(), got.t, pair().verifier)).status, 400, 'a ticket is no use without the word it was made for'); const k = await swap(browser(), got.t, p.verifier); assert.equal(k.status, 200); assert.deepEqual(Object.keys(k.json()), ['token', 'seconds'], 'the refresh token is not passed on'); assert.equal(k.json().seconds, 28800); assert.equal(gh.tokens[k.json().token].who, 'ann');
  assert.equal((await swap(browser(), got.t, p.verifier)).status, 502, 'the same ticket twice'); assert.equal((await b.go(where)).status, 400, 'the same way back twice');
});

const install = async (address, as, repos = []) => (await fetch(address.replace('https://github.com', gh.url) + `&as=${as}` + repos.map(r => '&r=' + encodeURIComponent(r)).join(''), { redirect: 'manual' })).headers.get('location'), GOING = '__Host-trunkline-go';
for (const both of [true, false]) test(`choosing first, with GitHub's setting for doing both at once ${both ? 'on' : 'off'}`, async () => {
  gh.oauthOnInstall = both; gh.setupUrl = SERVICE + '/chosen'; delete gh.installs.ann; const b = browser(), p = pair(), to = new URL((await b.press(p.c, p.n, {}, 1)).to); assert.equal(to.origin + to.pathname, 'https://github.com/apps/trunkline-map/installations/new'); assert.deepEqual([...to.searchParams.keys()], ['state']); assert.match(b.set[0], /Max-Age=1800/); assert.equal(b.jar.size, 1); assert.match((await b.go(`/in?c=${p.c}&n=${p.n}`)).text, /installed already\?/, 'opened again with step 1 unfinished');
  const where = await install(to.href, 'ann', ['ann/diary']), first = new URL(where); assert.equal(first.pathname, both ? '/back' : '/chosen'); assert.equal(first.searchParams.has('code'), both); assert.deepEqual(gh.installs.ann, ['ann/diary']);
  const on = new URL((await b.go(where)).to); assert.equal(on.pathname, '/login/oauth/authorize', 'on to step 2'); assert.equal(on.searchParams.get('code_challenge'), p.c); assert.equal(on.searchParams.get('scope'), 'offline_access'); assert.notEqual(on.searchParams.get('state'), to.searchParams.get('state')); assert.equal(b.jar.get('__Host-trunkline-chose'), '1');
  const got = landed((await b.go(await approve(on.href, 'ann'))).to); assert.equal(got.n, p.n); const k = (await swap(b, got.t, p.verifier)).json(); assert.equal(gh.tokens[k.token].who, 'ann'); assert.equal(k.seconds, 28800); assert.equal(b.jar.has(GOING), false);
  const again = await b.go(`/in?c=${p.c}&n=${p.n}`); assert.match(again.text, /class="done".*name="step" value="2"[^>]*>Continue to GitHub/); assert.ok(!/value="1"/.test(again.text), 'the next time in this browser starts at step 2'); gh.oauthOnInstall = null;
});

test('what comes back after choosing leads only the browser that began on to step 2', async () => {
  const p = pair(), b = browser(), to = (await b.press(p.c, p.n, {}, 1)).to, state = new URL(to).searchParams.get('state'), q = `code=abcdefgh12&installation_id=9&setup_action=install`;
  for (const path of ['/back', '/chosen']) { assert.deepEqual(landed((await browser().go(`${path}?${q}&state=${state}`)).to), { chosen: 'yes' }, 'another browser'); assert.deepEqual(landed((await browser().go(`${path}?${q}`)).to), { chosen: 'yes' }, 'installed from GitHub\'s own pages'); }
  const side = browser(); side.jar.set(GOING, b.jar.get(GOING)); assert.deepEqual(landed((await side.go(`/back?${q}&state=choose`)).to), { chosen: 'yes' }, 'the button for changing the choice, while a sign-in is lying about'); assert.match((await side.go(`/chosen?${q}`)).to, /oauth\/authorize/, 'GitHub left the state out');
  assert.equal((await b.go('/back?code=abcdefgh12&state=nope')).status, 400); assert.equal((await b.go('/back?code=abcdefgh12')).status, 400); assert.match((await b.go(`/back?code=abcdefgh12&state=${state}`)).to, /oauth\/authorize/, 'a code from step 1 is never put in a ticket');
  const c = browser(), r = pair(), s2 = new URL((await c.press(r.c, r.n, {}, 1)).to).searchParams.get('state'); assert.deepEqual(landed((await c.go(`/back?error=access_denied&state=${s2}`)).to), { n: r.n, e: 'cancelled' });
  const d = browser(), t = pair(); await d.press(t.c, t.n, {}, 1); const asked = await d.go('/chosen?setup_action=request'); assert.match(asked.to, /oauth\/authorize/); assert.equal(d.jar.has('__Host-trunkline-chose'), false, 'only asked for, so step 1 is not done');
});

test('nobody can be signed in, or have a ticket made, without a press in their own browser', async () => {
  const p = pair(); for (const headers of [{ origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' }, { origin: 'null' }, { origin: 'https://trunkline.moe.page', 'sec-fetch-site': 'cross-site' }, { origin: SERVICE, 'sec-fetch-site': 'same-site' }]) assert.equal((await browser().press(p.c, p.n, { headers })).status, 403, JSON.stringify(headers)); assert.equal((await browser().go(`/go?c=${p.c}&n=${p.n}`)).status, 404);
  const thief = browser(), theirs = await approve((await thief.press(p.c, p.n)).to, 'ann'); assert.equal((await browser().go(theirs)).status, 400, 'a way back that was started in another browser'); const v = browser(), q = pair(); await v.press(q.c, q.n); assert.equal((await v.go(theirs)).status, 400, 'even while this one is signing in');
  const s = await signIn('bob'); for (const bad of ['', 'x', s.ticket.slice(0, -3) + 'AAA', s.ticket.slice(5), '../..']) assert.equal((await swap(s.b, bad, s.verifier)).status, 400); await s.b.press(q.c, q.n); assert.equal((await swap(s.b, s.b.jar.get('__Host-trunkline-go'), q.verifier)).status, 400, 'a note made for another job');
});

test('odd addresses go nowhere else, and pressing Cancel on GitHub is passed on', async () => {
  for (const q of ['', '?c=x&n=y', `?c=${pair().c}`, `?c=${pair().c}&n="><script>alert(1)</script>`]) assert.equal((await browser().go('/in' + q)).to, 'https://trunkline.moe.page/'); const b = browser(), p = pair(); assert.deepEqual(landed((await b.go(await approve((await b.press(p.c, p.n)).to, 'cancel'))).to), { n: p.n, e: 'cancelled' });
  assert.deepEqual(landed((await browser().go('/chosen?installation_id=9&setup_action=install')).to), { chosen: 'yes' }); assert.deepEqual(landed((await browser().go('/chosen?setup_action=request&next=https://evil.example')).to), { chosen: 'asked' }); assert.equal((await browser().go('/nope')).status, 404); assert.equal((await browser().go('http://blocksco.somebody.workers.dev/in')).to, SERVICE + '/');
});

test('two people at once each get their own key, and signing out ends one of them', async () => {
  const [a, b] = await Promise.all([signIn('ann'), signIn('bob')]), [ka, kb] = await Promise.all([swap(a.b, a.ticket, a.verifier), swap(b.b, b.ticket, b.verifier)]); assert.equal(gh.tokens[ka.json().token].who, 'ann'); assert.equal(gh.tokens[kb.json().token].who, 'bob');
  const out = t => browser().go('/out', { method: 'POST', headers: { origin: 'null' }, body: t }); assert.equal((await out('nonsense')).status, 400); assert.equal((await out(ka.json().token)).json().ended, true); assert.ok(!gh.tokens[ka.json().token] && gh.tokens[kb.json().token]); gh.cancelWorks = false; assert.equal((await out(kb.json().token)).json().ended, false); gh.cancelWorks = true;
});

test('the service writes nothing about visitors to its log', () => assert.ok(!/ghu_|ann|bob|code=/.test(site.said()), site.said().slice(0, 500)));

test('while Trunkline moves, a sign-in ends at the address where it began, and at no third one', async () => {
  const first = site, OLD = 'https://old.example/gitthingy', NEW = 'https://trunkline.moe.page/app'; gh.apps.length = 0; gh.oauthOnInstall = false; gh.setupUrl = SERVICE + '/chosen'; site = await startService(gh, { OLD_SITE: OLD });
  try {
    const owner = browser(); assert.equal((await owner.go((await make(owner, OWNER.login)).back)).to, '/');
    for (const [at, home] of [['trunkline.moe.page', NEW], ['old.example', OLD], ['', OLD], ['evil.example', OLD], ['trunkline.moe.page.evil.example', OLD], ['"><script>', OLD]]) for (const step of [1, 2]) {
      const b = browser(), p = pair(), page = await b.go('/in?' + new URLSearchParams({ c: p.c, n: p.n, at })); assert.ok(page.text.includes(`name="at" value="${new URL(home).host}"`) && !page.text.includes('evil.example'), at); assert.ok(page.headers.get('content-security-policy').includes(`https://github.com ${new URL(home).origin};`));
      let to = (await b.go('/go', { method: 'POST', body: new URLSearchParams({ c: p.c, n: p.n, at, step }).toString() })).to; if (step === 1) delete gh.installs.ann, to = (await b.go(await install(to, 'ann', ['ann/diary']))).to;
      const end = (await b.go(await approve(to, 'ann'))).to; assert.ok(end.startsWith(home + '/signed-in.html#'), `${at} ended at ${end}`); const t = Object.fromEntries(new URLSearchParams(end.split('#')[1])); assert.equal(t.n, p.n); assert.equal((await swap(b, t.t, p.verifier)).status, 200);
    }
  } finally { await site.stop(); site = first; }
});
