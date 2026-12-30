/** Trunkline's own visit counter, in Cloudflare's own runtime: what it writes down, who may read it, and what strangers get. */
import test, { before, after } from 'node:test'; import assert from 'node:assert/strict';
import { fakeGitHub } from './github.js'; import { COUNTER, settings, startCounter } from './tracker.js';
const OWNER = { id: 236722840, login: 'Nicholas-Tritsaris' }, FRIEND = { id: 33, login: 'friend' }, BOB = { id: 22, login: 'bob' }, SITE = 'https://blocksco.moe.page', HOME = `href="${SITE}/gitthingy.html"`; let gh, counter;
before(async () => { gh = await fakeGitHub({ people: [OWNER, FRIEND, BOB] }); counter = await startCounter(gh, { PEOPLE: { [OWNER.id]: OWNER.login, [FRIEND.id]: 'friend' } }); });
after(async () => { await counter?.stop(); gh?.close(); });

const visit = (q, headers = {}, init = {}) => counter.go('/log?' + new URLSearchParams(q), { headers: { 'cf-connecting-ip': '203.0.113.7', 'user-agent': 'Test browser', ...headers }, ...init });
/** One browser: keeps cookies, and says where a press came from as browsers do. */
function browser() {
  const jar = new Map(), b = { jar, set: [] };
  b.go = async (path, { method = 'GET', headers = {}, body } = {}) => { const r = await counter.go(path, { method, body, headers: { ...(jar.size ? { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } : {}), ...(method === 'POST' ? { origin: COUNTER, 'sec-fetch-site': 'same-origin' } : {}), ...headers } }); b.set = r.headers.getSetCookie(); for (const c of b.set) { const [, k, v] = c.match(/^([^=]+)=([^;]*)/); if (/Max-Age=0/.test(c)) jar.delete(k); else jar.set(k, v); } return { status: r.status, headers: r.headers, to: r.headers.get('location'), text: await r.text() }; };
  return b;
}
const approve = async (address, as) => (await fetch(address.replace('https://github.com', gh.url) + '&as=' + as, { redirect: 'manual' })).headers.get('location');
const un = s => s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n));
async function make(b, as) { const t = (await b.go('/dashboard/setup')).text, action = t.match(/action="([^"]+)"/)[1], manifest = un(t.match(/name="manifest" value="([^"]+)"/)[1]), html = await (await fetch(action.replace('https://github.com', gh.url), { method: 'POST', body: new URLSearchParams({ manifest }) })).text(), link = html.match(new RegExp(`href="(/make/[^"]*as=${as}[^"]*)"`))[1].replace(/&amp;/g, '&'); return { m: JSON.parse(manifest), back: (await fetch(gh.url + link, { redirect: 'manual' })).headers.get('location') }; }
async function signIn(as, b = browser()) { const to = (await b.go('/dashboard/in', { method: 'POST' })).to; b.last = await b.go(await approve(to, as)); return b; }

test('a visit is written down: the path, the site it came from and the device, and nothing after ? or #', async () => {
  const r = await visit({ page: '/gitthingy.html?token=ghp_secret#private/repo', screen: '1920x1080', tz: 'Australia/Sydney', lang: 'en-AU', referer: 'https://news.example/some/private/post?user=ann#x' }, { 'cf-connecting-ip': '::ffff:203.0.113.7' });
  assert.equal(r.status, 200); assert.equal(await r.text(), 'ok'); assert.equal(r.headers.get('access-control-allow-origin'), SITE); assert.equal(r.headers.get('vary'), 'Origin');
  const [v] = await counter.settled(1); assert.ok(Math.abs(Date.now() - Date.parse(v.ts)) < 60e3); delete v.ts; const NONE = Object.fromEntries('browser platform fingerprint country city state isp lat lon event data'.split(' ').map(k => [k, null])); assert.deepEqual(v, { ...NONE, id: 1, ip: '203.0.113.7', page: '/gitthingy.html', referer: 'https://news.example/', ua: 'Test browser', screen: '1920x1080', tz: 'Australia/Sydney', lang: 'en-AU' });
});
test('Do Not Track and Global Privacy Control: the answer is the same and nothing is written', async () => { for (const h of [{ dnt: '1' }, { 'sec-gpc': '1' }]) { const r = await visit({ page: '/no' }, h); assert.equal(r.status, 200); assert.equal(await r.text(), 'ok'); } await new Promise(k => setTimeout(k, 150)); assert.equal((await counter.rows()).length, 1); });
test('long, odd and hostile values are cut or left out, and stay values', async () => {
  const x = 'x'.repeat(5000); await (await visit({ page: '/' + x, screen: x, tz: x, lang: x, referer: 'javascript:alert(1)' }, { 'user-agent': x })).text(); let v = (await counter.settled(2))[1]; assert.deepEqual([v.page, v.screen, v.tz, v.lang, v.ua].map(s => s.length), [256, 32, 64, 32, 512]); assert.equal(v.referer, null);
  await (await visit({ page: "'); DROP TABLE visits; --", lang: "'); DROP TABLE visits; --" }, { 'cf-connecting-ip': '198.51.100.4', 'x-forwarded-for': '10.0.0.1' })).text(); v = (await counter.settled(3))[2]; assert.equal(v.page, null, 'not a path'); assert.equal(v.lang, "'); DROP TABLE visits; --"); assert.equal(v.ip, '198.51.100.4', 'Cloudflare\'s word, not the visitor\'s');
});
test('other methods, and a database in trouble', async () => {
  const o = await counter.go('/log', { method: 'OPTIONS' }); assert.equal(o.status, 204); assert.equal(o.headers.get('access-control-allow-origin'), SITE); assert.equal(o.headers.get('access-control-allow-methods'), 'GET, OPTIONS'); for (const method of ['POST', 'PUT', 'DELETE', 'HEAD']) assert.equal((await counter.go('/log', { method })).status, 405);
  await counter.db.prepare('ALTER TABLE visits RENAME TO away').run(); const r = await visit({ page: '/' }); assert.equal(r.status, 200); assert.equal(await r.text(), 'ok'); await new Promise(k => setTimeout(k, 150)); await counter.db.prepare('ALTER TABLE away RENAME TO visits').run(); assert.equal((await counter.rows()).length, 3);
});

const secret = async r => { assert.ok(!/203\.0\.113|198\.51\.100|gitthingy\.html|Recent visits|Test browser/.test(r.text.replaceAll(HOME, '')), 'no visit is shown'); };
test('before the app is made the dashboard is shut', async () => { const b = browser(); let r = await b.go('/dashboard'); assert.equal(r.status, 403); await secret(r); r = await b.go('/dashboard/api'); assert.equal(r.status, 403); assert.equal(r.text, '{"error":"Sign in first."}'); assert.equal((await b.go('/dashboard/in', { method: 'POST' })).status, 503); assert.equal((await b.go('/dashboard/back?code=abcdefgh12&state=x')).status, 403); });
test('making the app: no permissions, only the owner\'s account counts, and the secret never leaves', async () => {
  const other = browser(), r = await other.go((await make(other, 'bob')).back); assert.equal(r.status, 400); assert.match(r.text, /on the account <b>bob<\/b>/); assert.equal((await other.go('/dashboard/in', { method: 'POST' })).status, 503); gh.apps.length = 0;
  const b = browser(), { m, back } = await make(b, OWNER.login); assert.deepEqual(m.default_permissions, {}); assert.deepEqual(m.default_events, []); assert.equal(m.hook_attributes.active, false); assert.equal(m.public, true, 'or GitHub would let nobody but the owner sign in'); assert.deepEqual(m.callback_urls, [COUNTER + '/dashboard/back']);
  assert.equal((await browser().go(back)).status, 400, 'the way back, opened in another browser'); assert.equal((await b.go(back)).to, '/dashboard/setup'); const f = await b.go('/dashboard/setup'); assert.match(f.text, /switched on/); assert.ok(!f.text.includes(gh.apps.at(-1).client_secret));
});
test('a made-up header, cookie or address opens nothing', async () => {
  const tries = [{ 'cf-access-authenticated-user-email': 'owner@example.com' }, { 'cf-access-jwt-assertion': 'eyJhbGciOiJub25lIn0.e30.' }, { cookie: '__Host-visits=' + 'A'.repeat(43) }, { cookie: '__Host-visits=236722840' }, { cookie: 'who=Nicholas-Tritsaris' }, { authorization: 'Bearer x' }, { 'x-forwarded-user': 'Nicholas-Tritsaris' }];
  for (const headers of tries) for (const p of ['/dashboard', '/dashboard/api', '/dashboard/', '/dashboard/api/', '//dashboard/api', '/Dashboard/api', '/dashboard%2Fapi', '/dashboard/api?who=236722840']) { const r = await browser().go(p, { headers }); assert.ok([403, 404].includes(r.status), `${p} ${r.status}`); await secret(r); }
  assert.equal((await browser().go('/dashboard/in', { method: 'POST', headers: { origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' } })).status, 403);
});
test('somebody who is not on the list is turned away by number, whatever the name', async () => {
  const b = await signIn('bob'); assert.equal(b.last.status, 403); assert.match(b.last.text, /not on its list/); assert.ok(!b.jar.has('__Host-visits')); await secret(b.last); assert.equal((await b.go('/dashboard/api')).status, 403);
  const real = OWNER.id; OWNER.id = 999; const c = await signIn(OWNER.login); OWNER.id = real; assert.equal(c.last.status, 403, 'the owner\'s name on another account');
});
test('the owner gets in, sees the visits, and GitHub\'s key is thrown away', async () => {
  const b = await signIn(OWNER.login); assert.equal(b.last.to, '/dashboard'); const set = b.set.find(c => c.startsWith('__Host-visits=')); for (const x of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/', 'Max-Age=28800']) assert.ok(set.includes(x), x);
  const p = await b.go('/dashboard'); assert.equal(p.status, 200); assert.match(p.text, /Trunkline — Visits/); assert.ok(!/ style=| on[a-z]+=|https?:\/\//.test(p.text.replaceAll(HOME, '')), 'nothing inline, nothing from elsewhere but the way back to Trunkline'); assert.ok(p.text.includes('Tahoma') && p.text.includes('class="lcd'), 'it wears Trunkline\'s own look'); const csp = p.headers.get('content-security-policy'); assert.ok(!csp.includes('unsafe')); assert.match(csp, /^default-src 'none'; style-src 'sha256-[^;]+'; img-src data:; script-src 'sha256-[^;]+'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'/); assert.equal(p.headers.get('cache-control'), 'no-store');
  const r = await b.go('/dashboard/api'), v = JSON.parse(r.text); assert.equal(r.status, 200); assert.equal(r.headers.get('access-control-allow-origin'), null, 'no other site may read it'); assert.equal(v.total, 3); assert.equal(v.last_24h, 3); assert.equal(v.unique_ips, 2); assert.equal(v.by_page.length, 3); assert.deepEqual(Object.keys(v.recent[0]), ['ts', 'page', 'ip', 'referer', 'ua', 'screen', 'tz', 'lang', 'browser', 'platform', 'fingerprint', 'country', 'city', 'state', 'isp', 'data']); assert.equal(v.recent[2].page, '/gitthingy.html', 'newest first');
  for (let i = 0; i < 50 && Object.keys(gh.tokens).length; i++) await new Promise(k => setTimeout(k, 20)); assert.deepEqual(Object.keys(gh.tokens), []);
});
test('signing out is real: the old key is dead even if somebody kept it, and others stay in', async () => {
  const a = await signIn(OWNER.login), f = await signIn('friend'), kept = a.jar.get('__Host-visits'); assert.equal((await f.go('/dashboard/api')).status, 200); assert.equal((await a.go('/dashboard/out', { method: 'POST', headers: { origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' } })).status, 403); assert.equal((await a.go('/dashboard/api')).status, 200);
  assert.equal((await a.go('/dashboard/out', { method: 'POST' })).to, '/dashboard'); assert.equal((await browser().go('/dashboard/api', { headers: { cookie: '__Host-visits=' + kept } })).status, 403); assert.equal((await f.go('/dashboard/api')).status, 200);
});
test('a code from one browser cannot be used in another, and cancelling is harmless', async () => { const a = browser(), to = (await a.go('/dashboard/in', { method: 'POST' })).to, back = await approve(to, OWNER.login); assert.equal((await browser().go(back)).status, 403); const c = browser(); await c.go('/dashboard/in', { method: 'POST' }); assert.equal((await c.go(back)).status, 403, 'somebody else\'s way back'); assert.equal((await signIn('cancel')).last.status, 403); });
test('every night: visits older than 12 months go, newer ones stay', async () => {
  const now = Date.now(), at = d => new Date(now - d * 864e5).toISOString(); for (const [ip, d] of [['old', 367], ['edge', 364]]) await counter.db.prepare('INSERT INTO visits (ts, ip) VALUES (?, ?)').bind(at(d), ip).run(); await counter.night(new Date(now)); const left = (await counter.rows()).map(r => r.ip); assert.ok(!left.includes('old')); assert.ok(left.includes('edge')); assert.equal(left.length, 4);
});
test('the settings Cloudflare reads: no logs, no second address, one clean-up, and only account numbers on the list', () => { const c = settings(); assert.equal(c.name, 'blocksco-tracker'); assert.equal(c.observability.enabled, false); assert.equal(c.preview_urls, false); assert.equal(c.triggers.crons.length, 1); assert.deepEqual(c.vars.PEOPLE, { 236722840: 'Nicholas-Tritsaris', 291579793: 'vloxsins' }); assert.ok(!/@|secret/i.test(JSON.stringify(c))); });
