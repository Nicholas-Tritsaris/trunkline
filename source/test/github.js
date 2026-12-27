/**
 * A stand-in for GitHub: api.github.com on one port and raw.githubusercontent.com on another, with several people,
 * tokens of both kinds, and the same answers to pages on other sites that the real ones give.
 */
import { createServer } from 'node:http'; import { gunzipSync } from 'node:zlib'; import { createHash } from 'node:crypto';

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
 */
export async function fakeGitHub({ people, repos = [], gists = [], tokens = {}, orgs = [] }) {
  const log = [], state = { log, tokens, repos, gists, graph: 'on', spent: false, slow: 0, treeMax: Infinity, odd: () => false }, blobs = new Map();
  const learn = r => { r.files ||= {}; r.ids = {}; for (const [p, t] of Object.entries(r.files)) { const s = blobId(t); r.ids[p] = s; blobs.set(s, Buffer.from(t)); } }; repos.forEach(learn); state.add = r => { learn(r); repos.push(r); };
  const CORS = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'ETag, Link, Location, Retry-After, X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Used, X-RateLimit-Resource, X-RateLimit-Reset, X-OAuth-Scopes, X-Accepted-OAuth-Scopes' };
  const web = createServer(async (q, s) => {
    const u = new URL(q.url, 'http://x'), p = decodeURIComponent(u.pathname), auth = q.headers.authorization || '', t = tokens[auth.replace(/^Bearer /, '')], me = t && !t.dead ? people.find(x => x.login === t.who) : null; let text = ''; for await (const c of q) text += c; log.push({ method: q.method, path: u.pathname + u.search, auth, text, origin: q.headers.origin }); let m;
    if (q.method === 'OPTIONS') { s.writeHead(204, { ...CORS, 'access-control-allow-headers': 'Authorization, Content-Type, If-Match, If-Modified-Since, If-None-Match, If-Unmodified-Since, X-Requested-With', 'access-control-allow-methods': 'GET, POST, PATCH, PUT, DELETE', 'access-control-max-age': '86400' }); return s.end(); }
    const left = state.spent ? '0' : me ? '4900' : '55', head = { ...CORS, 'content-type': 'application/json; charset=utf-8', 'x-ratelimit-remaining': left, 'x-ratelimit-limit': me ? '5000' : '60', 'x-ratelimit-reset': String(Math.floor(Date.now() / 1000) + 1800), ...(t?.scopes !== undefined ? { 'x-oauth-scopes': t.scopes } : {}) };
    const j = (o, c = 200, h = {}) => { s.writeHead(c, { ...head, ...h }); s.end(JSON.stringify(o)); }, gone = () => j({ message: 'Not Found' }, 404);
    if (state.cut) return q.socket.destroy(); if (state.odd(q, u, j)) return; if (state.spent) return j({ message: 'API rate limit exceeded for 1.2.3.4.' }, 403); if (auth && !me) return j({ message: 'Bad credentials' }, 401);
    const may = r => r && (!r.private || (me && (t.repos === 'all' ? r.id.startsWith(me.login + '/') || (r.shared || []).includes(me.login) : (t.repos || []).includes(r.id)))), banned = r => r?.bans && auth;
    const meta = r => ({ full_name: r.id, private: !!r.private, fork: !!r.fork, archived: !!r.archived, size: r.empty ? 0 : r.kb || 1, pushed_at: r.pushed || '2026-01-02T00:00:00Z', default_branch: r.branch || 'main', html_url: 'https://github.com/' + r.id, description: r.description || '', language: r.language || null, homepage: r.homepage || '' });
    const page = l => { const n = +(u.searchParams.get('per_page') || 30), pg = +(u.searchParams.get('page') || 1); return l.slice((pg - 1) * n, pg * n); };
    const g = x => ({ id: x.id, public: !x.secret, description: x.description || '', updated_at: '2026-01-01T00:00:00Z', owner: { login: x.owner }, html_url: 'https://gist.github.com/' + x.id, files: Object.fromEntries(Object.entries(x.files).map(([f, c]) => [f, { filename: f, size: c.length, content: c }])) });
    if (p === '/rate_limit') return j({}); if (p === '/user') return me ? j({ id: me.id, login: me.login, name: me.name || null, avatar_url: '' }) : j({ message: 'Requires authentication' }, 401);
    if (p === '/user/repos') return me ? j(page(repos.filter(r => (r.private ? may(r) : r.id.startsWith(me.login + '/') || (r.shared || []).includes(me.login))).map(meta))) : j({ message: 'Requires authentication' }, 401);
    if ((m = p.match(/^\/users\/([\w-]+)$/))) { const x = people.find(y => y.login === m[1]); return x ? j({ id: x.id, login: x.login, name: x.name || null, avatar_url: '' }) : gone(); }
    if ((m = p.match(/^\/users\/([\w-]+)\/repos$/))) return people.some(y => y.login === m[1]) || orgs.includes(m[1]) ? j(page(repos.filter(r => !r.private && r.id.startsWith(m[1] + '/')).map(meta))) : gone();
    if ((m = p.match(/^\/orgs\/([\w-]+)\/repos$/))) return orgs.includes(m[1]) ? j(page(repos.filter(r => r.id.startsWith(m[1] + '/') && may(r)).map(meta))) : gone();
    if ((m = p.match(/^\/users\/([\w-]+)\/gists$/))) return j(page(gists.filter(x => x.owner === m[1] && !x.secret).map(g)));
    if (p === '/gists') return me ? j(page(gists.filter(x => x.owner === me.login && (!x.secret || /gist/.test(t.scopes || ''))).map(g))) : j([]);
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
