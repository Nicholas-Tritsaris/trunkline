/**
 * A stand-in for GitHub: github.com and api.github.com on one port and raw.githubusercontent.com on another, with several
 * people, tokens of every kind, the pages and checks of a sign-in, and the same answers to pages on other sites that the
 * real ones give.
 */
import { createServer } from 'node:http'; import { gunzipSync } from 'node:zlib'; import { createHash, randomBytes } from 'node:crypto';

export const blobId = t => createHash('sha1').update(`blob ${Buffer.byteLength(t)}\0`).update(t).digest('hex');
export const hash = t => blobId(t).slice(0, 16);
export const files = o => Object.entries(o).map(([path, text]) => ({ path, size: Buffer.byteLength(text), text, hash: hash(text) }));
/** Unpacks a repository archive, so that real repositories can be used in a test. */
export function untar(gz) {
  const b = gunzipSync(gz), out = {}, str = (at, n) => b.subarray(at, at + n).toString().replace(/\0.*$/s, ''); let at = 0, long = '';
  while (at + 512 <= b.length && b[at]) { const size = parseInt(str(at + 124, 12), 8) || 0, type = String.fromCharCode(b[at + 156]), body = b.subarray(at + 512, at + 512 + size), pre = str(at + 257, 5) === 'ustar' ? str(at + 345, 155) : ''; if (type === 'x') long = body.toString().match(/ path=(.*)\n/)?.[1] || ''; else if (type === '0') { out[(long || (pre ? pre + '/' : '') + str(at, 100)).split('/').slice(1).join('/')] = Buffer.from(body); long = ''; } else if (type !== 'g') long = ''; at += 512 + Math.ceil(size / 512) * 512; } return out;
}

/**
 * @param world people: [{ id, login, name }], repos: [{ id, private, fork, parent, files, empty, bans }], gists: [{ id, owner, secret, description, files }]
 *              tokens: { text: { who, repos: 'public' | 'all' | [ids], scopes } }   `scopes` makes it one of the older kind
 *              installs: { login: [ids of the private repositories chosen for the app] }
 * `oauthOnInstall` stands for the app's setting "Request user authorization (OAuth) during installation". It starts as the app was made.
 */
export async function fakeGitHub({ people, repos = [], gists = [], tokens = {}, orgs = [], installs = {} }) {
  const rnd = n => randomBytes(n).toString('hex'), codes = new Map(), making = new Map(), esc = t => String(t).replace(/[<>&"]/g, c => `&#${c.charCodeAt(0)};`);
  const log = [], state = { apps: [], installs, oauthOnInstall: null, listsSecret: false, approved: new Set(), cancelWorks: true, log, tokens, repos, gists, graph: 'on', spent: false, slow: 0, treeMax: Infinity, odd: () => false }, blobs = new Map();
  const learn = r => { r.files ||= {}; r.ids = {}; for (const [p, t] of Object.entries(r.files)) { const s = blobId(t); r.ids[p] = s; blobs.set(s, Buffer.from(t)); } }; repos.forEach(learn); state.add = r => { learn(r); repos.push(r); };
  const CORS = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'ETag, Link, Location, Retry-After, X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Used, X-RateLimit-Resource, X-RateLimit-Reset, X-OAuth-Scopes, X-Accepted-OAuth-Scopes' };
  /** github.com's own pages, and the three requests an app makes about itself. A person is picked with `as`, or by pressing a link. */
  const web2 = async (q, s, u, p, text, auth, j) => {
    const to = (url, set) => { s.writeHead(302, { location: url, ...(set ? { 'set-cookie': `who=${set}; Path=/` } : {}) }); s.end(); return true; }, html = (body, code = 200) => { s.writeHead(code, { 'content-type': 'text/html; charset=utf-8', 'cross-origin-opener-policy': state.cutsOpener ? 'same-origin' : 'unsafe-none' }); s.end(`<!doctype html><meta name=viewport content="width=device-width"><title>GitHub stand-in</title><body style="font:16px sans-serif;padding:20px"><p>(stand-in for GitHub, used only for testing)</p>${body}`); return true; }; let m; const st = encodeURIComponent(u.searchParams.get('state') || ''), known = (q.headers.cookie || '').match(/who=([\w-]+)/)?.[1]; let as = u.searchParams.get('as');
    if (p === '/login/oauth/authorize') {
      const app = state.apps.find(a => a.client_id === u.searchParams.get('client_id')), back = u.searchParams.get('redirect_uri'); if (!app || !app.callback_urls.includes(back)) return html('<h1>The redirect_uri is not associated with this application.</h1>', 400);
      if (u.searchParams.get('code_challenge_method') !== 'S256' || !/^[\w-]{43}$/.test(u.searchParams.get('code_challenge') || '') || !['', 'offline_access'].includes(u.searchParams.get('scope') || '')) return html('<h1>Bad request</h1>', 400);
      if (!as && state.approved.has(known)) as = known;   // GitHub passes this page over for somebody who has approved the app before
      if (as === 'cancel') return to(`${back}?error=access_denied&state=${st}`); if (as) { state.approved.add(as); const c = rnd(10); codes.set(c, { app, who: as, back, challenge: u.searchParams.get('code_challenge') }); return to(`${back}?code=${c}&state=${st}`); }
      return html(`<h1>Authorize ${esc(app.name)}</h1>${people.map(x => `<p><a href="${esc(u.pathname + u.search)}&as=${x.login}">Authorize as ${x.login}</a></p>`).join('')}<p><a href="${esc(u.pathname + u.search)}&as=cancel">Cancel</a></p>`);
    }
    if (p === '/login/oauth/access_token') { const f = new URLSearchParams(text), c = codes.get(f.get('code')); codes.delete(f.get('code')); if (!c || c.made || c.app.client_id !== f.get('client_id') || c.app.client_secret !== f.get('client_secret') || c.back !== f.get('redirect_uri') || createHash('sha256').update(f.get('code_verifier') || '').digest('base64url') !== c.challenge) { j({ error: 'bad_verification_code' }); return true; } const t = 'ghu_' + rnd(18); tokens[t] = { who: c.who, app: true }; j({ access_token: t, expires_in: 28800, refresh_token: 'ghr_' + rnd(38), refresh_token_expires_in: 15897600, scope: '', token_type: 'bearer' }); return true; }
    if (p === '/settings/apps/new' && q.method === 'POST') { const mf = JSON.parse(new URLSearchParams(text).get('manifest')), k = rnd(8); making.set(k, mf); return html(`<h1>Create GitHub App</h1><p>Name: ${esc(mf.name)}</p>${people.map(x => `<p><a href="/make/${k}?as=${x.login}&state=${st}">Create GitHub App for ${x.login}</a></p>`).join('')}`); }
    if ((m = p.match(/^\/make\/(\w+)$/))) { const mf = making.get(m[1]), who = people.find(x => x.login === as), c = rnd(10); codes.set(c, { made: { id: 77, slug: mf.name.toLowerCase().replace(/\W+/g, '-'), name: mf.name, client_id: 'Iv23' + rnd(8), client_secret: rnd(20), pem: '-----BEGIN RSA PRIVATE KEY-----', webhook_secret: null, callback_urls: mf.callback_urls, setup_url: mf.setup_url, manifest: mf, owner: { login: who.login, id: who.id } } }); return to(`${mf.redirect_url}?code=${c}&state=${st}`); }
    if ((m = p.match(/^\/apps\/([\w-]+)\/installations\/new$/))) { const app = state.apps.find(a => a.slug === m[1]); if (!app) return html('<h1>404</h1>', 404); if (as) {
        const had = !!installs[as], both = state.oauthOnInstall ?? app.manifest.request_oauth_on_install, tail = `installation_id=9&setup_action=${had ? 'update' : 'install'}${st ? `&state=${st}` : ''}`; installs[as] = u.searchParams.getAll('r');
        if (!both) return to(`${app.setup_url || state.setupUrl}?${tail}`, as); if (had) return html('<h1>Saved</h1>'); state.approved.add(as); const c = rnd(10); codes.set(c, { app, who: as, back: app.callback_urls[0], challenge: 'none' }); return to(`${app.callback_urls[0]}?code=${c}&${tail}`, as);
      }
      return html(`<h1>Install ${esc(app.name)}</h1>${people.map(x => `<form><h2>${x.login}</h2><input type=hidden name=as value=${x.login}><input type=hidden name=state value="${esc(u.searchParams.get('state') || '')}">${repos.filter(r => r.private && r.id.startsWith(x.login + '/')).map(r => `<p><label><input type=checkbox name=r value="${r.id}"> ${r.id}</label></p>`).join('')}<button>Install for ${x.login}</button></form>`).join('')}`); }
    if ((m = p.match(/^\/app-manifests\/(\w+)\/conversions$/)) && q.method === 'POST') { const c = codes.get(m[1])?.made; codes.delete(m[1]); if (!c) { j({ message: 'Not Found' }, 404); return true; } state.apps.push(c); j(c, 201); return true; }
    if ((m = p.match(/^\/applications\/([\w.]+)\/token$/)) && q.method === 'DELETE') { const app = state.apps.find(a => a.client_id === m[1]), t = JSON.parse(text).access_token; if (!state.cancelWorks) j({ message: 'oops' }, 500); else if (!app || auth !== 'Basic ' + Buffer.from(`${app.client_id}:${app.client_secret}`).toString('base64')) j({ message: 'Requires authentication' }, 401); else if (tokens[t]) { delete tokens[t]; s.writeHead(204); s.end(); } else j({ message: 'Not Found' }, 404); return true; }
    return false;
  };
  const web = createServer(async (q, s) => {
    const u = new URL(q.url, 'http://x'), p = decodeURIComponent(u.pathname), auth = q.headers.authorization || '', t = tokens[auth.replace(/^Bearer /, '')], me = t && !t.dead ? people.find(x => x.login === t.who) : null; let text = ''; for await (const c of q) text += c; log.push({ method: q.method, path: u.pathname + u.search, auth, text, origin: q.headers.origin }); let m;
    if (q.method === 'OPTIONS') { s.writeHead(204, { ...CORS, 'access-control-allow-headers': 'Authorization, Content-Type, If-Match, If-Modified-Since, If-None-Match, If-Unmodified-Since, X-Requested-With', 'access-control-allow-methods': 'GET, POST, PATCH, PUT, DELETE', 'access-control-max-age': '86400' }); return s.end(); }
    const left = state.spent ? '0' : me ? '4900' : '55', head = { ...CORS, 'content-type': 'application/json; charset=utf-8', 'x-ratelimit-remaining': left, 'x-ratelimit-limit': me ? '5000' : '60', 'x-ratelimit-reset': String(Math.floor(Date.now() / 1000) + 1800), ...(t?.scopes !== undefined ? { 'x-oauth-scopes': t.scopes } : {}) };
    const j = (o, c = 200, h = {}) => { s.writeHead(c, { ...head, ...h }); s.end(JSON.stringify(o)); }, gone = () => j({ message: 'Not Found' }, 404);
    if (await web2(q, s, u, p, text, auth, j)) return;
    if (state.cut) return q.socket.destroy(); if (state.odd(q, u, j)) return; if (state.spent) return j({ message: 'API rate limit exceeded for 1.2.3.4.' }, 403); if (auth && !me) return j({ message: 'Bad credentials' }, 401);
    const may = r => r && (!r.private || (me && (t.app ? (installs[me.login] || []).includes(r.id) : t.repos === 'all' ? r.id.startsWith(me.login + '/') || (r.shared || []).includes(me.login) : (t.repos || []).includes(r.id)))), banned = r => r?.bans && auth;
    const meta = r => ({ full_name: r.id, private: !!r.private, fork: !!r.fork, archived: !!r.archived, size: r.empty ? 0 : r.kb || 1, pushed_at: r.pushed || '2026-01-02T00:00:00Z', default_branch: r.branch || 'main', html_url: 'https://github.com/' + r.id, description: r.description || '', language: r.language || null, homepage: r.homepage || '' });
    const page = l => { const n = +(u.searchParams.get('per_page') || 30), pg = +(u.searchParams.get('page') || 1); return l.slice((pg - 1) * n, pg * n); };
    const g = x => ({ id: x.id, public: !x.secret, description: x.description || '', updated_at: '2026-01-01T00:00:00Z', owner: { login: x.owner }, html_url: 'https://gist.github.com/' + x.id, files: Object.fromEntries(Object.entries(x.files).map(([f, c]) => [f, { filename: f, size: c.length, content: c }])) });
    if (p === '/rate_limit') return j({}); if (p === '/user') return me ? j({ id: me.id, login: me.login, name: me.name || null, avatar_url: '' }) : j({ message: 'Requires authentication' }, 401);
    if (p === '/user/installations') return me && t.app ? j({ total_count: 1, installations: installs[me.login] ? [{ id: me.id, account: { login: me.login }, suspended_at: null }] : [] }) : j({ message: 'You must authenticate with an access token authorized to a GitHub App' }, 403);
    if ((m = p.match(/^\/user\/installations\/(\d+)\/repositories$/))) return me?.id === +m[1] && t.app ? j({ total_count: 1, repositories: page(repos.filter(r => (installs[me.login] || []).includes(r.id)).map(meta)) }) : gone();
    if (p === '/user/repos') return me ? j(page(repos.filter(r => (r.private ? may(r) : r.id.startsWith(me.login + '/') || (r.shared || []).includes(me.login))).map(meta))) : j({ message: 'Requires authentication' }, 401);
    if ((m = p.match(/^\/users\/([\w-]+)$/))) { const x = people.find(y => y.login === m[1]); return x ? j({ id: x.id, login: x.login, name: x.name || null, avatar_url: '' }) : gone(); }
    if ((m = p.match(/^\/users\/([\w-]+)\/repos$/))) return people.some(y => y.login === m[1]) || orgs.includes(m[1]) ? j(page(repos.filter(r => !r.private && r.id.startsWith(m[1] + '/')).map(meta))) : gone();
    if ((m = p.match(/^\/orgs\/([\w-]+)\/repos$/))) return orgs.includes(m[1]) ? j(page(repos.filter(r => r.id.startsWith(m[1] + '/') && may(r)).map(meta))) : gone();
    if ((m = p.match(/^\/users\/([\w-]+)\/gists$/))) return j(page(gists.filter(x => x.owner === m[1] && !x.secret).map(g)));
    if (p === '/gists') return me ? j(page(gists.filter(x => x.owner === me.login && (!x.secret || /gist/.test(t.scopes || '') || (t.app && state.listsSecret))).map(g))) : j([]);
    if ((m = p.match(/^\/gists\/(\w+)$/))) { const x = gists.find(y => y.id === m[1]); return x ? j(g(x)) : gone(); }
    if (p === '/graphql') {
      if (state.graph === 'off') return q.socket.destroy(); if (!me) return j({ message: 'Requires authentication' }, 401); const { query, variables: v } = JSON.parse(text), r = repos.find(x => x.id === `${v.o}/${v.n}`); if (state.graph === 'busy' && (query.match(/object/g) || []).length > 20) return j({ message: 'Something went wrong' }, 502);
      if (!may(r)) return j({ data: { repository: null }, errors: [{ type: 'NOT_FOUND', message: 'Could not resolve' }] }); if (banned(r)) return j({ data: { repository: null }, errors: [{ type: 'FORBIDDEN', message: 'no' }] }); const own = new Set(Object.values(r.ids)), out = {};
      for (const [, k, id] of query.matchAll(/(f\d+):object\(oid:"([0-9a-f]{40})"\)/g)) { const b = own.has(id) ? blobs.get(id) : null, bin = b?.includes(0); out[k] = b ? { text: bin ? null : b.subarray(0, 512000).toString(), isBinary: bin, isTruncated: b.length > 512000 } : null; } return j({ data: { repository: out } });
    }
    if ((m = p.match(/^\/repos\/([\w.-]+\/[\w.-]+)(?:\/(git\/trees|git\/blobs|contents)\/(.+))?$/))) {
      const r = repos.find(x => x.id.toLowerCase() === m[1].toLowerCase()); if (!may(r)) return gone(); if (banned(r)) return j({ message: 'This organization forbids access via this kind of token.' }, 403); if (!m[2]) return j({ ...meta(r), parent: r.parent ? { full_name: r.parent } : undefined }); if (r.empty) return j({ message: 'Git Repository is empty.' }, 409);
      if (m[2] === 'git/trees') {
        const deep = u.searchParams.get('recursive'), base = m[3].startsWith('tree:') ? m[3].slice(5) + '/' : ''; if (!base && ![r.branch || 'main', 'HEAD'].includes(m[3])) return gone(); const all = Object.keys(r.files).filter(f => f.startsWith(base)).map(f => f.slice(base.length)), dirs = new Set(all.filter(f => f.includes('/')).map(f => f.split('/')[0]));
        const blob = f => ({ path: f, mode: '100644', type: 'blob', sha: r.ids[base + f], size: blobs.get(r.ids[base + f]).length }), tree = d => ({ path: d, mode: '040000', type: 'tree', sha: `tree:${base}${d}` }), list = deep ? [...all.map(blob), { path: 'a-link', mode: '120000', type: 'blob', sha: '0'.repeat(40), size: 9 }] : [...all.filter(f => !f.includes('/')).map(blob), ...[...dirs].map(tree)]; return j({ sha: 'x', tree: deep ? list.slice(0, state.treeMax) : list, truncated: !!deep && list.length > state.treeMax });
      }
      const b = m[2] === 'contents' ? r.files[m[3]] : Object.values(r.ids).includes(m[3]) ? blobs.get(m[3]) : undefined; if (b === undefined) return gone(); s.writeHead(200, { ...head, 'content-type': 'application/vnd.github.raw+json; charset=utf-8' }); return s.end(b);
    }
    gone();
  });
  const raw = createServer((q, s) => { const [, o, n, ...rest] = decodeURIComponent(new URL(q.url, 'http://x').pathname).split('/'), r = repos.find(x => x.id === `${o}/${n}`); log.push({ method: q.method === 'GET' ? 'RAW' : q.method, path: q.url, auth: q.headers.authorization || '' }); if (q.method !== 'GET') { s.writeHead(403); return s.end(); } if (state.slow > 0) { state.slow--; s.writeHead(429, { 'access-control-allow-origin': '*', 'retry-after': '1' }); return s.end('429: Too Many Requests'); } const f = rest.slice((r?.branch || 'main').split('/').length).join('/'); if (!r || r.private || r.files[f] === undefined) { s.writeHead(404, { 'access-control-allow-origin': '*' }); return s.end('404: Not Found'); } s.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'access-control-allow-origin': '*' }); s.end(r.files[f]); });
  const listen = x => new Promise(r => x.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${x.address().port}`))); state.url = await listen(web); state.raw = await listen(raw); state.close = () => { for (const x of [web, raw]) { x.close(); x.closeAllConnections(); } }; return state;
}
