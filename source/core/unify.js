/**
 * Joins shards into one account-wide graph.
 *
 * Nodes live in parallel arrays so that a 100,000 node account stays small and quick to scan:
 *   kind[i]   0 repository, 1 gist, 2 folder, 3 file, 4 package
 *   parent[i] containing folder or repository, -1 for repositories, gists and packages
 *   Every repository owns the contiguous range  i .. last[i]  (itself, folders, then files).
 * Links are parallel arrays too: src, dst, type (index into LINKS), names, line.
 */
import { LINK_ID, TYPE_IDS } from './langs.js';

export const KIND = { REPO: 0, GIST: 1, FOLDER: 2, FILE: 3, PACKAGE: 4 };
export const ECO = { npm: 'npm', pypi: 'PyPI', go: 'Go modules', cargo: 'Cargo', gem: 'RubyGems', composer: 'Composer', maven: 'Maven', nuget: 'NuGet', wally: 'Wally', pub: 'pub.dev', action: 'GitHub Actions' };

/** Files that are identical everywhere for boring reasons. */
const COMMON = /^(license|licence|copying|\.gitignore|\.gitattributes|\.npmrc|\.editorconfig|\.prettierrc|\.nojekyll|\.nvmrc|\.eslintrc(\.\w+)?|\.eslintignore|\.gitkeep|\.keep|__init__\.py|cname|robots\.txt|code_of_conduct\.md|tsconfig\.json)/i;

export function unify(shards) {
  // A fixed order, so the map does not depend on which download finished first.
  const rank = s => (s.kind === 'gist' ? '1' : '0') + s.id.toLowerCase(); shards = shards.slice().sort((a, b) => (rank(a) < rank(b) ? -1 : 1));
  const kind = [], parent = [], name = [], size = [], lines = [], type = [], repo = [], last = [];
  const add = (k, p, n, s = 0, l = 0, t = -1, r = -1) => { kind.push(k); parent.push(p); name.push(n); size.push(s); lines.push(l); type.push(t); repo.push(r); last.push(kind.length - 1); return kind.length - 1; };

  const repos = [], syms = new Map(), hash = [], skipped = new Set();
  const byId = new Map(), byDomain = new Map(), byPkg = new Map();
  for (const s of shards) {
    const root = add(s.kind === 'gist' ? KIND.GIST : KIND.REPO, -1, s.id); repo[root] = root;
    const dir = s.dirs.map((d, i) => (i ? add(KIND.FOLDER, -1, d.n, 0, 0, -1, root) : root));
    s.dirs.forEach((d, i) => { if (i) parent[dir[i]] = dir[d.p]; });
    const file0 = kind.length;
    for (const f of s.files) {
      const id = add(KIND.FILE, dir[f.d], f.n, f.s, f.l, TYPE_IDS.indexOf(f.t), root);
      if (f.y) syms.set(id, f.y); if (f.x) skipped.add(id); hash[id] = f.h;
      for (let p = dir[f.d]; p !== -1; p = parent[p]) { size[p] += f.s; lines[p] += f.l; }
    }
    last[root] = kind.length - 1;
    const R = { id: s.id, root, file0, shard: s, meta: s.meta, kind: s.kind };
    repos.push(R); byId.set(s.id.toLowerCase(), R);
    for (const d of s.provides.domains) if (!byDomain.has(d)) byDomain.set(d, R);
    for (const [eco, n, f0, entry] of s.provides.pkgs) {
      const f = entry ?? f0; const k = eco + ':' + n, was = byPkg.get(k);
      // Two repositories can claim one name (a rewrite beside the original): the live, most recently pushed one wins.
      const score = m => (m.fork ? 0 : 2) + (m.archived ? 0 : 1); if (!was || score(s.meta) > score(was.R.meta) || (score(s.meta) === score(was.R.meta) && (s.meta.pushed || '') > (was.R.meta.pushed || ''))) byPkg.set(k, { R, node: file0 + f }); }
  }

  const src = [], dst = [], ltype = [], lnames = [], lline = [], seen = new Map();
  const link = (a, b, t, line = 0, names) => {
    if (a === b || a < 0 || b < 0) return;
    const key = a * 67108864 + b, was = seen.get(key);
    if (was !== undefined) { if (names) lnames[was] = [...new Set([...(lnames[was] || []), ...names])]; return; }
    seen.set(key, src.length); src.push(a); dst.push(b); ltype.push(LINK_ID[t]); lline.push(line); lnames.push(names);
  };

  const pathIndex = R => R.paths || (R.paths = new Map(R.shard.files.map((f, i) => { let p = f.n, d = f.d; while (d > 0) { p = R.shard.dirs[d].n + '/' + p; d = R.shard.dirs[d].p; } return [p.toLowerCase(), R.file0 + i]; })));
  const fileIn = (R, p) => { const m = pathIndex(R); p = p.replace(/^\/+|\/+$/g, '').toLowerCase(); return m.get(p) ?? m.get(p ? p + '/index.html' : 'index.html') ?? m.get(p + '.html') ?? m.get(p + '/readme.md'); };

  /** Which mapped repository or file does a web address belong to? */
  const locate = u => {
    const cut = u.indexOf('/'), host = cut < 0 ? u : u.slice(0, cut), path = cut < 0 ? '' : u.slice(cut + 1), seg = path.split('/');
    if (host === 'github.com' || host === 'raw.githubusercontent.com' || host === 'api.github.com' || host === 'cdn.jsdelivr.net' || host === 'codeload.github.com') {
      let s = seg; if (host === 'api.github.com') { if (s[0] !== 'repos') return -1; s = s.slice(1); } if (host === 'cdn.jsdelivr.net') { if (s[0] !== 'gh') return -1; s = s.slice(1); }
      if (s.length < 2 || !s[1]) return -1;
      const R = byId.get(`${s[0]}/${s[1].replace(/@.*$/, '').replace(/\.git$/, '')}`.toLowerCase()); if (!R) return -1;
      const rest = host === 'github.com' ? (/^(blob|tree|raw)$/.test(s[2]) ? s.slice(4) : []) : host === 'raw.githubusercontent.com' ? s.slice(3) : host === 'cdn.jsdelivr.net' ? s.slice(2) : [];
      return (rest.length && fileIn(R, rest.join('/'))) || R.root;
    }
    if (host === 'gist.github.com' || host === 'gist.githubusercontent.com') { const R = byId.get('gist:' + (seg[1] || seg[0]).replace(/\.(js|git)$/, '')); return R ? R.root : -1; }
    const site = byDomain.get(host + '/' + (seg[0] || '').toLowerCase());
    if (site) return fileIn(site, seg.slice(1).join('/')) ?? site.root;
    const R = byDomain.get(host); return R ? (fileIn(R, path) ?? R.root) : -1;
  };

  const users = new Map();   // package key -> [file nodes]
  for (const R of repos) {
    const s = R.shard, at = f => R.file0 + f;
    for (const l of s.links) link(at(l.f), at(l.to), l.t, l.l, l.n);
    for (const [f, eco, n, line] of s.pkgs) {
      const key = eco + ':' + n;
      if (eco === 'action') { const T = byId.get(n.toLowerCase()); if (T && T !== R) { link(at(f), T.root, 'repodep', line); continue; } }
      const own = byPkg.get(key); if (own && own.R !== R) { link(at(f), own.node, 'repodep', line, [n]); continue; } if (own) continue;
      (users.get(key) || users.set(key, []).get(key)).push([at(f), line]);
    }
    for (const [f, u, line] of s.urls) { const t = locate(u); if (t >= 0 && repo[t] !== R.root) link(at(f), t, 'web', line); }
    if (s.meta.parent) { const P = byId.get(s.meta.parent.toLowerCase()); if (P) link(R.root, P.root, 'fork'); }
    for (const m of s.submodules || []) { const g = m.match(/github\.com[/:]([\w.-]+\/[\w.-]+)$/); const P = g && byId.get(g[1].toLowerCase()); if (P) link(R.root, P.root, 'fork'); }
  }

  /* Identical files: join each copy to the first one, in different repositories only. */
  const same = new Map();
  for (const R of repos) for (let i = R.file0; i <= last[R.root]; i++) if (hash[i] && size[i] >= 256 && !COMMON.test(name[i])) (same.get(hash[i]) || same.set(hash[i], []).get(hash[i])).push(i);
  for (const list of same.values()) { const got = new Set([repo[list[0]]]); for (const i of list) if (!got.has(repo[i])) { got.add(repo[i]); link(i, list[0], 'copy'); } }

  /* Packages become nodes of their own; `reach` is how many repositories use one. */
  const packages = [];
  for (const [key, list] of users) {
    const c = key.indexOf(':'), id = add(KIND.PACKAGE, -1, key.slice(c + 1));
    const reach = new Set(list.map(([f]) => repo[f])); packages.push({ id, eco: key.slice(0, c), reach: reach.size });
    for (const [f, line] of list) link(f, id, 'package', line);
  }

  const N = kind.length, M = src.length;
  const G = {
    N, M, kind: Uint8Array.from(kind), parent: Int32Array.from(parent), name, size: Float64Array.from(size), lines: Uint32Array.from(lines),
    type: Int8Array.from(type), repo: Int32Array.from(repo), last: Int32Array.from(last),
    src: Int32Array.from(src), dst: Int32Array.from(dst), ltype: Uint8Array.from(ltype), lnames, lline,
    repos, packages, syms, skipped, repoAt: new Map(repos.map(R => [R.root, R])), pkgAt: new Map(packages.map(p => [p.id, p])),
  };
  index(G); return G;
}

/** Adjacency in compressed rows: outgoing links of i are out[outAt[i] .. outAt[i+1]]. */
function index(G) {
  const row = ends => { const at = new Int32Array(G.N + 1); for (const e of ends) at[e + 1]++; for (let i = 0; i < G.N; i++) at[i + 1] += at[i]; const fill = at.slice(), list = new Int32Array(G.M); ends.forEach((e, l) => { list[fill[e]++] = l; }); return [at, list]; };
  [G.outAt, G.out] = row(G.src); [G.inAt, G.in] = row(G.dst);
  const kids = new Int32Array(G.N + 1); for (let i = 0; i < G.N; i++) if (G.parent[i] >= 0) kids[G.parent[i] + 1]++; for (let i = 0; i < G.N; i++) kids[i + 1] += kids[i];
  const fill = kids.slice(), list = new Int32Array(kids[G.N]); for (let i = 0; i < G.N; i++) if (G.parent[i] >= 0) list[fill[G.parent[i]]++] = i; G.kidAt = kids; G.kids = list;
}

export const outLinks = (G, i) => G.out.subarray(G.outAt[i], G.outAt[i + 1]);
export const inLinks = (G, i) => G.in.subarray(G.inAt[i], G.inAt[i + 1]);
export const children = (G, i) => G.kids.subarray(G.kidAt[i], G.kidAt[i + 1]);
export function pathOf(G, i) { // path inside its repository
  if (G.kind[i] === KIND.PACKAGE || G.parent[i] < 0) return '';
  let p = G.name[i], q = G.parent[i]; while (q >= 0 && G.parent[q] >= 0) { p = G.name[q] + '/' + p; q = G.parent[q]; } return p;
}
export function fullName(G, i) { const p = pathOf(G, i); if (G.kind[i] === KIND.PACKAGE) return `${ECO[G.pkgAt.get(i).eco] || G.pkgAt.get(i).eco}: ${G.name[i]}`; const R = G.repoAt.get(G.repo[i]); const r = title(R); return p ? `${r}/${p}` : r; }
export const title = R => (R.kind === 'gist' ? R.meta.title || R.id : R.id);

/** Every link that starts or ends anywhere inside node i. */
export function linksUnder(G, i, wanted = null) {
  const res = [], inside = new Uint8Array(G.N); const stack = [i];
  while (stack.length) { const x = stack.pop(); inside[x] = 1; for (const c of children(G, x)) stack.push(c); }
  for (let l = 0; l < G.M; l++) if ((inside[G.src[l]] || inside[G.dst[l]]) && !(inside[G.src[l]] && inside[G.dst[l]] && G.kind[i] !== KIND.FILE) && (!wanted || wanted[G.ltype[l]])) res.push(l);
  return res;
}

/** Follows links outward from a node. dir: 'out' what it uses, 'in' what uses it, 'both'. Returns Map(node -> steps). */
export function trace(G, start, { dir = 'out', depth = 3, on = null } = {}) {
  const got = new Map(); let front = [];
  const seed = [start]; while (seed.length) { const x = seed.pop(); if (!got.has(x)) { got.set(x, 0); front.push(x); for (const c of children(G, x)) seed.push(c); } }
  for (let d = 1; d <= depth && front.length; d++) {
    const next = [];
    for (const x of front) {
      if (d > 1 && G.kind[x] === KIND.PACKAGE) continue; // sharing a package does not make two files related
      if (dir !== 'in') for (const l of outLinks(G, x)) if (!on || on[G.ltype[l]]) { const y = G.dst[l]; if (!got.has(y)) { got.set(y, d); next.push(y); } }
      if (dir !== 'out') for (const l of inLinks(G, x)) if (!on || on[G.ltype[l]]) { const y = G.src[l]; if (!got.has(y)) { got.set(y, d); next.push(y); } }
    }
    front = next;
  }
  return got;
}

/** Shortest chain of links between two nodes, ignoring direction. A repository or folder stands for everything in it. */
export function route(G, a, b, on = null) {
  // Prefer a real chain of files; fall back to a shared package only when there is none.
  const off = LINK_ID.package; if (!on || on[off]) { const strict = Array.from({ length: 32 }, (_, t) => t !== off && (!on || on[t])); if (G.kind[a] !== KIND.PACKAGE && G.kind[b] !== KIND.PACKAGE) { const r = route(G, a, b, strict); if (r) return r; } }
  const within = r => { const s = new Set(), q = [r]; while (q.length) { const x = q.pop(); s.add(x); for (const c of children(G, x)) q.push(c); } return s; };
  const goal = within(b), from = new Map(); let front = [...within(a)]; for (const x of front) from.set(x, -1);
  while (front.length) {
    const next = [];
    for (const x of front) {
      if (goal.has(x)) { const links = []; let y = x; while (from.get(y) !== -1) { const l = from.get(y); links.push(l); y = G.src[l] === y ? G.dst[l] : G.src[l]; } return links.reverse(); }
      for (const l of outLinks(G, x)) if (!on || on[G.ltype[l]]) { const y = G.dst[l]; if (!from.has(y)) { from.set(y, l); next.push(y); } }
      for (const l of inLinks(G, x)) if (!on || on[G.ltype[l]]) { const y = G.src[l]; if (!from.has(y)) { from.set(y, l); next.push(y); } }
    }
    front = next;
  }
  return null;
}
