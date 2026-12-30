/**
 * Turns one repository (or gist) into a "shard": its folders, files, links inside it,
 * packages it uses, packages and web addresses it provides, and addresses it points at.
 * Shards are independent of each other; unify.mjs joins them into the account map.
 */
import { TYPES, typeOf, extOf } from './langs.js';
import { scan } from './scan.js';
import { about } from './about.js';

export const SHARD_VERSION = 1;
/** Folders of third-party or generated files: mapped, but not read for links. */
export const VENDOR = /(^|\/)(node_modules|bower_components|vendor|third_party|Pods|\.venv|venv|site-packages|__pycache__|\.next|\.nuxt|DerivedData)(\/|$)/;
const LOCKFILE = /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lock|composer\.lock|Cargo\.lock|poetry\.lock|uv\.lock|Gemfile\.lock|go\.sum|Podfile\.lock)$/;

const NODE_BUILTIN = new Set('assert async_hooks buffer child_process cluster console constants crypto dgram diagnostics_channel dns domain electron events fs http http2 https inspector module net os path perf_hooks process punycode querystring readline repl stream string_decoder sys test timers tls trace_events tty url util v8 vm wasi worker_threads zlib'.split(' '));
const PY_STD = new Set('__future__ abc argparse array ast asyncio atexit base64 binascii bisect builtins bz2 calendar cmath cmd code codecs collections colorsys concurrent configparser contextlib contextvars copy csv ctypes curses dataclasses datetime decimal difflib dis email enum errno faulthandler fcntl filecmp fileinput fnmatch fractions ftplib functools gc getopt getpass gettext glob graphlib gzip hashlib heapq hmac html http imaplib importlib inspect io ipaddress itertools json keyword linecache locale logging lzma mailbox marshal math mimetypes mmap msvcrt multiprocessing numbers operator os pathlib pdb pickle pkgutil platform plistlib poplib posixpath pprint profile pstats pty pwd py_compile queue quopri random re readline reprlib resource runpy sched secrets select selectors shelve shlex shutil signal site smtplib socket socketserver sqlite3 ssl stat statistics string struct subprocess symtable sys sysconfig syslog tarfile tempfile termios textwrap threading time timeit tkinter token tokenize tomllib trace traceback tracemalloc tty turtle types typing unicodedata unittest urllib uuid venv warnings wave weakref webbrowser winreg winsound wsgiref xml xmlrpc zipapp zipfile zipimport zlib zoneinfo _thread'.split(' '));
const PY_ALIAS = { cv2: 'opencv-python', PIL: 'pillow', yaml: 'pyyaml', bs4: 'beautifulsoup4', sklearn: 'scikit-learn', dotenv: 'python-dotenv', discord: 'discord-py', nacl: 'pynacl', dateutil: 'python-dateutil', jwt: 'pyjwt', serial: 'pyserial', telegram: 'python-telegram-bot' };

const dirname = p => { const i = p.lastIndexOf('/'); return i < 0 ? '' : p.slice(0, i); };
const basename = p => p.slice(p.lastIndexOf('/') + 1);
function join(base, rel) {
  const out = base ? base.split('/') : [];
  for (const s of rel.split('/')) { if (!s || s === '.') continue; if (s === '..') { if (!out.length) return null; out.pop(); } else out.push(s); }
  return out.join('/');
}
const pyName = s => s.toLowerCase().replace(/[_.]+/g, '-');
const parseJson = t => { try { return JSON.parse(t); } catch { try { return JSON.parse(t.replace(/^\uFEFF/, '').replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m, s) => s || '').replace(/,(\s*[}\]])/g, '$1')); } catch { return null; } } };

/**
 * @param {{id:string, kind?:'repo'|'gist', meta:object, sha?:string}} head
 * @param {{path:string,size:number,text:string|null,hash:string,big?:boolean,lines?:number}[]} entries `lines` marks a text file that was counted but not kept
 */
export function analyse(head, entries) {
  entries = entries.filter(e => e.path).sort((a, b) => (a.path < b.path ? -1 : 1));
  const dirs = [{ n: '', p: -1 }], dirIdx = new Map([['', 0]]);
  const dirFor = path => {
    let id = dirIdx.get(path); if (id !== undefined) return id;
    const p = dirFor(dirname(path)); id = dirs.length; dirs.push({ n: basename(path), p }); dirIdx.set(path, id); return id;
  };
  const files = [], byPath = new Map(), byLower = new Map(), byBase = new Map(), text = [];
  for (const e of entries) {
    const n = basename(e.path), i = files.length, t = typeOf(n);
    files.push({ n, d: dirFor(dirname(e.path)), s: e.size, l: 0, t: e.text === null && TYPES[t].text && e.size > 0 ? 'binary' : t, h: e.hash || '' });
    if (e.big) files[i].t = t;
    byPath.set(e.path, i); if (!byLower.has(e.path.toLowerCase())) byLower.set(e.path.toLowerCase(), i);
    const stem = n.replace(/\.(server|client|plugin)?\.?(luau?)$/i, '').toLowerCase();
    if (/\.luau?$/i.test(n)) { const key = stem === 'init' ? basename(dirname(e.path)).toLowerCase() : stem; (byBase.get(key) || byBase.set(key, []).get(key)).push(i); }
    text.push(e.text);
  }
  const paths = entries.map(e => e.path);
  const file = p => (p === null || p === undefined ? undefined : byPath.get(p) ?? byLower.get(p.toLowerCase()));

  /* ---------- manifests ---------- */
  const provides = { pkgs: [], domains: [] }, pkgs = [], links = [], declared = new Map(), aliases = [], submodules = [];
  const workspace = new Map();          // package name -> { dir, entry }
  let goMod = '', pyDeclared = new Map(), composerNs = [];
  const usePkg = (f, eco, name, line, how) => { if (name) pkgs.push([f, eco, name, line || 1, how || '']); };
  const lineOf = (t, needle) => { const i = t.indexOf(needle); return i < 0 ? 1 : t.slice(0, i).split('\n').length; };

  entries.forEach((e, f) => {
    const t = e.text; if (t === null || VENDOR.test(e.path)) return;
    const n = files[f].n, dir = dirname(e.path);
    if (n === 'package.json') {
      const j = parseJson(t); if (!j || typeof j !== 'object') return;
      if (typeof j.name === 'string' && j.name) {
        if (!workspace.has(j.name)) workspace.set(j.name, { dir, f, entry: [j.source, 'src/index.ts', 'src/index.tsx', 'src/index.js', j.module, j.main, 'index.ts', 'index.js', 'src/main.ts'].filter(x => typeof x === 'string') });
        if (!/(^|\/)(test|tests|fixtures?|__tests__|e2e|examples?|playground|templates?)(\/|$)/.test(dir)) provides.pkgs.push(['npm', j.name, f]);
      }
      for (const k of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) for (const d of Object.keys(j[k] && typeof j[k] === 'object' ? j[k] : {})) usePkg(f, 'npm', d, lineOf(t, `"${d}"`), k === 'dependencies' ? '' : k === 'devDependencies' ? 'dev' : 'peer');
    } else if (/^(ts|js)config(\.[\w.-]+)?\.json$/.test(n)) {
      const c = parseJson(t)?.compilerOptions;
      if (c && typeof c === 'object') {
        const base = join(dir, c.baseUrl || '.') ?? '';
        for (const [k, v] of Object.entries(c.paths || {})) if (Array.isArray(v)) for (const target of v) if (typeof target === 'string') aliases.push({ scope: dir, pre: k.replace(/\*$/, ''), star: k.endsWith('*'), to: join(base, target.replace(/\*$/, '')) });
        if (c.baseUrl) aliases.push({ scope: dir, pre: '', star: true, to: base });
      }
    } else if (/^requirements[\w.-]*\.txt$/.test(n)) {
      t.split('\n').forEach((ln, i) => { const m = ln.match(/^\s*([A-Za-z0-9][\w.-]*)/); if (m && !/^\s*(-|#|https?:)/.test(ln)) { const p = pyName(m[1]); pyDeclared.set(p, 1); usePkg(f, 'pypi', p, i + 1); } });
    } else if (n === 'pyproject.toml') {
      const nm = t.match(/^\s*name\s*=\s*["']([^"']+)["']/m); if (nm) provides.pkgs.push(['pypi', pyName(nm[1]), f]);
      const block = t.match(/^\s*dependencies\s*=\s*\[([\s\S]*?)^\s*\]/m) || t.match(/^\s*dependencies\s*=\s*\[([^\]]*)\]/m);
      if (block) for (const m of block[1].matchAll(/["']([A-Za-z0-9][\w.-]*)/g)) { const p = pyName(m[1]); pyDeclared.set(p, 1); usePkg(f, 'pypi', p, lineOf(t, m[1])); }
      const poetry = t.match(/^\[tool\.poetry\.dependencies\]([\s\S]*?)(^\[|$(?![\s\S]))/m);
      if (poetry) for (const m of poetry[1].matchAll(/^([A-Za-z][\w.-]*)\s*=/gm)) if (m[1] !== 'python') { const p = pyName(m[1]); pyDeclared.set(p, 1); usePkg(f, 'pypi', p, lineOf(t, m[1])); }
    } else if (n === 'go.mod') {
      const m = t.match(/^module\s+(\S+)/m); if (m) { goMod = goMod || m[1]; provides.pkgs.push(['go', m[1], f]); }
      for (const r of t.matchAll(/^\s*(?:require\s+)?([\w.-]+\.[\w.-]+\/\S+)\s+v\S+/gm)) usePkg(f, 'go', r[1], lineOf(t, r[1]));
    } else if (n === 'Cargo.toml') {
      const m = t.match(/^\[package\][\s\S]*?^\s*name\s*=\s*"([^"]+)"/m); if (m) provides.pkgs.push(['cargo', m[1], f]);
      for (const sec of t.matchAll(/^\[(?:workspace\.)?(?:dev-|build-)?dependencies\]([\s\S]*?)(?=^\[|$(?![\s\S]))/gm)) for (const d of sec[1].matchAll(/^([\w-]+)\s*[=.]/gm)) usePkg(f, 'cargo', d[1], lineOf(t, d[1]));
    } else if (n === 'Gemfile' || n.endsWith('.gemspec')) {
      for (const m of t.matchAll(/^\s*(?:gem|\w+\.add_(?:runtime_|development_)?dependency)\s*\(?\s*["']([\w-]+)["']/gm)) usePkg(f, 'gem', m[1], lineOf(t, m[1]));
      const nm = t.match(/\.name\s*=\s*["']([\w-]+)["']/); if (nm) provides.pkgs.push(['gem', nm[1], f]);
    } else if (n === 'composer.json') {
      const j = parseJson(t); if (!j) return; if (typeof j.name === 'string') provides.pkgs.push(['composer', j.name, f]);
      for (const k of ['require', 'require-dev']) for (const d of Object.keys(j[k] || {})) if (d.includes('/')) usePkg(f, 'composer', d, lineOf(t, d));
      for (const [ns, d] of Object.entries(j.autoload?.['psr-4'] || {})) composerNs.push([ns, join(dir, String(Array.isArray(d) ? d[0] : d))]);
    } else if (n === 'pom.xml') {
      for (const m of t.matchAll(/<dependency>[\s\S]*?<groupId>([^<]+)<\/groupId>\s*<artifactId>([^<]+)<\/artifactId>/g)) usePkg(f, 'maven', `${m[1].trim()}:${m[2].trim()}`, lineOf(t, m[0]));
    } else if (/^build\.gradle(\.kts)?$/.test(n)) {
      for (const m of t.matchAll(/\b(?:implementation|api|compileOnly|runtimeOnly|testImplementation|kapt|classpath)\s*\(?\s*["']([\w.-]+:[\w.-]+)/g)) usePkg(f, 'maven', m[1], lineOf(t, m[1]));
    } else if (n === 'wally.toml') {
      const nm = t.match(/^name\s*=\s*"([^"]+)"/m); if (nm) provides.pkgs.push(['wally', nm[1], f]);
      for (const m of t.matchAll(/^\w+\s*=\s*"([\w-]+\/[\w-]+)@/gm)) usePkg(f, 'wally', m[1], lineOf(t, m[1]));
    } else if (n === 'pubspec.yaml') {
      const nm = t.match(/^name:\s*(\S+)/m); if (nm) provides.pkgs.push(['pub', nm[1], f]);
      for (const sec of t.matchAll(/^(?:dev_)?dependencies:\s*\n((?:[ \t]+.*\n|\s*\n)*)/gm)) for (const d of sec[1].matchAll(/^ {2}(\w+):/gm)) if (d[1] !== 'flutter') usePkg(f, 'pub', d[1], lineOf(t, d[1] + ':'));
    } else if (n === 'CNAME' && t.trim() && t.length < 200) {
      for (const d of t.trim().split(/\s+/)) provides.domains.push(d.toLowerCase());
    } else if (n === '.gitmodules') {
      for (const m of t.matchAll(/url\s*=\s*(\S+)/g)) submodules.push(m[1].replace(/\.git$/, ''));
    }
  });
  if (head.kind !== 'gist') {
    const [owner, repo] = head.id.split('/');
    provides.domains.push(repo.toLowerCase() === `${owner}.github.io`.toLowerCase() ? repo.toLowerCase() : `${owner}.github.io/${repo}`.toLowerCase());
    const home = String(head.meta?.homepage || '').match(/^https?:\/\/(?:www\.)?([^/?#]+)\/?$/i);
    if (home && !/github\.com$/i.test(home[1]) && !provides.domains.includes(home[1].toLowerCase())) provides.domains.push(home[1].toLowerCase());
  }

  /* ---------- resolution ---------- */
  const JS_EXT = ['', '.ts', '.tsx', '.d.ts', '.js', '.jsx', '.mjs', '.cjs', '.vue', '.svelte', '.json', '.css', '.scss', '/index.ts', '/index.tsx', '/index.js', '/index.jsx', '/index.mjs', '/index.vue', '/index.d.ts'];
  const tryJs = p => {
    if (p === null) return undefined;
    for (const x of JS_EXT) { const i = byPath.get(p + x); if (i !== undefined) return i; }
    const m = p.match(/^(.*)\.(m|c)?jsx?$/);
    if (m) for (const x of ['.ts', '.tsx', '.mts', '.cts', '.vue']) { const i = byPath.get(m[1] + x); if (i !== undefined) return i; }
    return undefined;
  };
  const clean = s => { s = s.replace(/[?#].*$/, ''); try { return decodeURIComponent(s); } catch { return s; } };
  /** A path in a page or script: relative to the file, then the site root, then likely public folders. */
  const tryPath = (dir, raw, lax) => {
    const s = clean(raw); if (!s) return undefined;
    const roots = s.startsWith('/') ? [] : [dir];
    if (s.startsWith('/') || lax) { let d = dir; for (;;) { if (!roots.includes(d)) roots.push(d); if (!d) break; d = dirname(d); } }
    if (!s.startsWith('.') && (s.startsWith('/') || lax)) roots.push('public', 'static', 'src', 'docs', 'src/assets', 'assets');
    for (const r of roots) {
      const p = join(r, s); if (p === null) continue;
      const i = file(p) ?? (s.endsWith('/') || !/\.\w+$/.test(s) ? file(p ? p + '/index.html' : 'index.html') ?? file(p + '.html') ?? file(p + '.md') ?? file(p + '/README.md') : undefined);
      if (i !== undefined) return i;
    }
    return undefined;
  };
  const suffix = new Map();
  const bySuffix = p => { // finds a/b/C.java wherever the source root is
    if (!suffix.size) paths.forEach((q, i) => { const b = basename(q); (suffix.get(b) || suffix.set(b, []).get(b)).push(i); });
    return (suffix.get(basename(p)) || []).find(i => paths[i] === p || paths[i].endsWith('/' + p));
  };
  const nearest = (cands, dir) => {
    if (!cands || !cands.length) return undefined; if (cands.length === 1) return cands[0];
    let best = -1, bi; for (const i of cands) { const a = dirname(paths[i]).split('/'), b = dir.split('/'); let k = 0; while (k < a.length && k < b.length && a[k] === b[k]) k++; if (k > best) { best = k; bi = i; } } return bi;
  };
  const npmName = s => (s[0] === '@' ? s.split('/').slice(0, 2) : s.split('/').slice(0, 1)).join('/');

  const resolvers = {
    js(f, dir, r) {
      const s = r.to.replace(/[?#].*$/, '').replace(/^[\w-]+!/, '');
      if (/^(https?:|data:|\/\/|virtual:|node:|bun:|chrome:|\0)/.test(s)) return null;
      if (s[0] === '.') { const i = tryJs(join(dir, s)); return i === undefined ? null : { i }; }
      if (s[0] === '/') { const i = tryJs(s.slice(1)) ?? tryPath(dir, s); return i === undefined ? null : { i }; }
      let best;
      for (const a of aliases) if ((a.star ? s.startsWith(a.pre) : s === a.pre) && (!a.scope || dir === a.scope || dir.startsWith(a.scope + '/'))) {
        const i = tryJs(join(a.to ?? '', a.star ? s.slice(a.pre.length) : '')); if (i !== undefined && (best === undefined || a.scope.length > best.len)) best = { i, len: a.scope.length };
      }
      if (best) return { i: best.i };
      if (/^[@~]\//.test(s)) { let d = dir; for (;;) { const i = tryJs(join(d, 'src/' + s.slice(2))) ?? tryJs(join(d, s.slice(2))); if (i !== undefined) return { i }; if (!d) return null; d = dirname(d); } }
      const name = npmName(s), ws = workspace.get(name);
      if (ws) {
        const rest = s.slice(name.length + 1);
        const cand = rest ? [rest, 'src/' + rest] : ws.entry;
        for (const c of cand) { const i = tryJs(join(ws.dir, c)); if (i !== undefined && i !== f) return { i }; }
        return { i: ws.f };
      }
      if (NODE_BUILTIN.has(name) || !/^(@[\w.-]+\/)?[\w][\w.-]*$/.test(name)) return null;
      return { pkg: ['npm', name] };
    },
    css(f, dir, r) {
      const s = clean(r.to).replace(/^~/, ''), p = join(dir, s); if (p === null) return null;
      for (const c of [p, p + '.scss', p + '.css', p + '.sass', p + '.less', join(dirname(p), '_' + basename(p) + '.scss')]) { const i = file(c); if (i !== undefined) return { i }; }
      return s[0] !== '.' && /^[@\w]/.test(s) && !/\.(css|scss|less)$/.test(s.split('/')[0]) && (s.includes('/') || workspace.size) ? { pkg: ['npm', npmName(s)] } : null;
    },
    py(f, dir, r) {
      const m = r.to.match(/^(\.*)(.*)$/), dots = m[1].length, mod = m[2].replace(/\./g, '/');
      const at = p => file(p + '.py') ?? file(p + '/__init__.py');
      if (dots) {
        let base = dir; for (let k = 1; k < dots; k++) base = dirname(base);
        const p = join(base, mod) ?? ''; const out = [];
        const whole = mod ? at(p) : undefined; if (whole !== undefined) out.push(whole);
        if (!mod || (whole !== undefined && paths[whole].endsWith('__init__.py')) || whole === undefined) for (const nm of r.names || []) { const i = at(join(p, nm)); if (i !== undefined && !out.includes(i)) out.push(i); }
        return out.length ? { many: out } : null;
      }
      let d = dir; for (;;) { const p = join(d, mod), subs = (r.names || []).map(nm => at(join(p, nm))).filter(x => x !== undefined && x !== f); if (subs.length) return { many: subs }; const i = at(p); if (i !== undefined && i !== f) return { i }; if (!d) break; d = dirname(d); }
      const i = bySuffix(mod + '.py') ?? bySuffix(mod + '/__init__.py'); if (i !== undefined && mod.includes('/')) return { i };
      const top = r.to.split('.')[0]; if (!top || PY_STD.has(top)) return null;
      return { pkg: ['pypi', PY_ALIAS[top] || pyName(top)] };
    },
    lua(f, dir, r) {
      if (r.to.startsWith('roblox:')) {
        const parts = r.to.slice(7).split('/'); if (parts[0] === 'script') {
          let d = /^init\./i.test(files[f].n) ? join(dir, '') : dir, i = 1;
          if (/^init\./i.test(files[f].n) && parts[1] === 'Parent') { d = dirname(d); i = 2; } else if (parts[1] === 'Parent') i = 2;
          while (parts[i] === 'Parent') { d = dirname(d); i++; }
          const p = join(d, parts.slice(i).join('/')); for (const x of ['.luau', '.lua', '.server.luau', '.client.luau', '/init.luau', '/init.lua']) { const j = file(p + x); if (j !== undefined) return { i: j }; }
        }
        const j = nearest(byBase.get(parts[parts.length - 1].toLowerCase()), dir); return j === undefined || j === f ? null : { i: j };
      }
      const s = r.to; if (s[0] === '.') { const p = join(dir, s); for (const x of ['', '.luau', '.lua', '/init.luau', '/init.lua']) { const i = file(p + x); if (i !== undefined) return { i }; } return null; }
      const p = s.replace(/^@[\w-]+\//, '').replace(/\./g, '/'); for (const x of ['.lua', '.luau', '/init.lua', '/init.luau']) { const i = file(join(dir, p + x)) ?? bySuffix(p + x); if (i !== undefined) return { i }; } return null;
    },
    java(f, dir, r) {
      const s = r.to.slice(5).replace(/\.\*$/, '').split('.'); for (let k = s.length; k > 1; k--) { const p = s.slice(0, k).join('/'); for (const x of ['.java', '.kt', '.scala', '.groovy']) { const i = bySuffix(p + x); if (i !== undefined && i !== f) return { i }; } } return null;
    },
    c(f, dir, r) {
      const sys = r.to.startsWith('sys:'), s = sys ? r.to.slice(4) : r.to;
      const i = file(join(dir, s)) ?? file(join('include', s)) ?? file(join('src', s)) ?? (sys && !s.includes('/') ? undefined : bySuffix(s)); return i === undefined || i === f ? null : { i };
    },
    go(f, dir, r) {
      const s = r.to.slice(3); if (goMod && (s === goMod || s.startsWith(goMod + '/'))) {
        const d = s.slice(goMod.length + 1), di = dirIdx.get(d); if (di === undefined) return null;
        const i = files.findIndex(x => x.d === di && x.n.endsWith('.go') && !x.n.endsWith('_test.go')); return i < 0 ? null : { i };
      }
      const seg = s.split('/'); if (!seg[0].includes('.')) return null;
      return { pkg: ['go', seg.slice(0, /^(github|gitlab|bitbucket)\./.test(seg[0]) ? 3 : 2).join('/')] };
    },
    rust(f, dir, r) {
      const self = files[f].n, here = /^(mod|lib|main)\.rs$/.test(self) ? dir : join(dir, self.replace(/\.rs$/, ''));
      if (r.to.startsWith('mod:')) { const p = join(here, r.to.slice(4)); const i = file(p + '.rs') ?? file(p + '/mod.rs'); return i === undefined ? null : { i }; }
      const s = r.to.slice(4).split('::').filter(Boolean); let base;
      if (s[0] === 'crate') { const at = ('/' + dir + '/').indexOf('/src/'); base = at < 0 ? dir : (dir + '/').slice(0, at + 3).replace(/\/$/, ''); s.shift(); }
      else if (s[0] === 'super') { base = here; while (s[0] === 'super') { base = dirname(base); s.shift(); } }
      else if (s[0] === 'self') { base = here; s.shift(); } else return null;
      for (let k = s.length; k > 0; k--) { const p = join(base, s.slice(0, k).join('/')); const i = file(p + '.rs') ?? file(p + '/mod.rs'); if (i !== undefined && i !== f) return { i }; } return null;
    },
    ruby(f, dir, r) {
      const s = r.to.replace(/^rb:/, ''), ext = s.endsWith('.rb') ? '' : '.rb'; if (r.to[0] === '.') { const i = file(join(dir, s) + ext); return i === undefined ? null : { i }; }
      const i = file('lib/' + s + ext) ?? file('app/' + s + ext); return i === undefined ? null : { i };
    },
    php(f, dir, r) {
      if (r.to.startsWith('php:')) { const c = r.to.slice(4); for (const [ns, d] of composerNs) if (c.startsWith(ns)) { const i = file(join(d, c.slice(ns.length).replace(/\\/g, '/') + '.php')); if (i !== undefined) return { i }; } const i = bySuffix(c.replace(/\\/g, '/').split('/').slice(-2).join('/') + '.php'); return i === undefined || i === f ? null : { i }; }
      const i = file(join(dir, r.to)) ?? file(join('', r.to)); return i === undefined ? null : { i };
    },
    dart(f, dir, r) {
      const s = r.to.slice(5); if (s.startsWith('dart:')) return null; const m = s.match(/^package:([\w]+)\/(.*)$/);
      if (m) { const own = provides.pkgs.find(p => p[0] === 'pub' && p[1] === m[1]); if (own) { const i = file(join(dirname(paths[own[2]]), 'lib/' + m[2])); return i === undefined ? null : { i }; } return m[1] === 'flutter' ? null : { pkg: ['pub', m[1]] }; }
      const i = file(join(dir, s)); return i === undefined ? null : { i };
    },
    xml(f, dir, r) { const i = file(join(dir, r.to)); return i === undefined ? null : { i }; },
  };
  resolvers.sfc = resolvers.html = resolvers.js;

  const LINK_KIND = { code: 'code', asset: 'asset', doc: 'doc' };
  const seenLink = new Map();
  const addLink = (f, to, k, r) => {
    if (to === f) return; const key = f * 1048576 + to; const old = seenLink.get(key);
    if (old) { if (r.names) old.n = [...new Set([...(old.n || []), ...r.names])].slice(0, 16); if (k === 'code') old.t = 'code'; return; }
    const l = { f, to, t: LINK_KIND[k], l: r.line }; if (r.names) l.n = r.names; seenLink.set(key, l); links.push(l);
  };

  // Point users of a published package at its entry file, where the code is, rather than at package.json.
  for (const p of provides.pkgs) if (p[0] === 'npm') { const ws = workspace.get(p[1]); if (!ws || ws.f !== p[2]) continue; for (const c of ws.entry) { const i = tryJs(join(ws.dir, c)); if (i !== undefined && i !== ws.f) { p[3] = i; break; } } }

  const urls = [];
  entries.forEach((e, f) => {
    const t = e.text, F = files[f]; if (t === null) { if (e.lines) { F.l = e.lines; F.x = 1; } return; }
    const S = TYPES[F.t].scan;
    if (VENDOR.test(e.path) || LOCKFILE.test(e.path) || extOf(F.n) === 'map' || /\.min\.(js|css)$/.test(F.n)) { F.l = t.split('\n').length; F.x = 1; return; }
    const r = scan(t, S); F.l = r.lines; if (r.min) F.x = 1; if (r.syms.length) F.y = r.syms;
    for (const [u, line] of r.urls) if (urls.length < 40000) urls.push([f, u, line]);
    const dir = dirname(e.path);
    for (const ref of r.refs) {
      if (ref.k === 'pkg') { const c = ref.to.indexOf(':'); usePkg(f, ref.to.slice(0, c), ref.to.slice(c + 1), ref.line); continue; }
      if (ref.k === 'code' && resolvers[S]) {
        // A stylesheet imported by a script is still an asset load, not a code import.
        const hit = resolvers[S](f, dir, ref);
        if (!hit) continue;
        if (hit.pkg) usePkg(f, hit.pkg[0], hit.pkg[1], ref.line); else for (const i of hit.many || [hit.i]) addLink(f, i, ['css', 'image', 'json', 'font', 'media'].includes(files[i].t) && F.t !== 'css' ? 'asset' : 'code', ref);
        continue;
      }
      const i = tryPath(dir, ref.to, ref.lax); if (i !== undefined) addLink(f, i, ref.k === 'code' ? 'code' : ref.k, ref);
    }
  });

  // Python imports of names nobody declares are usually local modules or typos; keep them only when declared, if anything is.
  const uniq = new Map();
  for (const p of pkgs) {
    if (p[1] === 'pypi' && pyDeclared.size && !pyDeclared.has(p[2])) { const near = [...pyDeclared.keys()].find(d => d.startsWith(p[2] + '-') || d.endsWith('-' + p[2])); if (near) p[2] = near; }
    const key = p[0] + '|' + p[1] + '|' + p[2]; if (!uniq.has(key)) uniq.set(key, p);
  }
  // Packages this repository publishes to itself are inside links already.
  const own = new Set(provides.pkgs.map(p => p[0] + '|' + p[1])), says = head.kind === 'gist' ? null : about(entries); // what the project says it is, for the signs in the test drive
  return {
    v: SHARD_VERSION, id: head.id, kind: head.kind || 'repo', sha: head.sha || '', meta: head.meta || {},
    dirs, files, links, pkgs: [...uniq.values()].filter(p => !own.has(p[1] + '|' + p[2])), urls, provides, submodules: [...new Set(submodules)], ...(says ? { about: says } : {}),
  };
}
