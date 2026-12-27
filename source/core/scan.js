/**
 * Reads one file and reports what it declares and what it points at.
 *
 * Output of scan(): {
 *   syms:  [[name, kind, line]],              declared functions, classes and types
 *   refs:  [{ k, to, names?, line, lax? }],   k: 'code' | 'asset' | 'doc' | 'pkg'; `to` is the raw specifier
 *   urls:  [[hostAndPath, line]],             outbound addresses, matched against other repositories later
 * }
 *
 * The scanner masks comments and strings in one linear pass, then matches declarations on the masked
 * text. That is far cheaper than a full parse and holds up on the unfinished files real accounts contain.
 */
const MAX_NAMES = 12, MAX_SYMS = 400, MAX_REFS = 800, MAX_URLS = 40;

/* ---------- masking ---------- */

/** C-family masking. Returns { code: comments blanked, bare: comments and string bodies blanked }. */
function maskC(src, { line = '//', block = true, quotes = '"\'`', regex = false, hash = false } = {}) {
  const n = src.length, code = src.split(''), bare = src.split('');
  let i = 0, prev = '';
  const blank = (a, from, to) => { for (let j = from; j < to; j++) if (a[j] !== '\n') a[j] = ' '; };
  while (i < n) {
    const c = src[i];
    if ((line && c === line[0] && src.startsWith(line, i)) || (hash && c === '#')) {
      let e = src.indexOf('\n', i); if (e < 0) e = n;
      blank(code, i, e); blank(bare, i, e); i = e; continue;
    }
    if (block && c === '/' && src[i + 1] === '*') {
      let e = src.indexOf('*/', i + 2); e = e < 0 ? n : e + 2;
      blank(code, i, e); blank(bare, i, e); i = e; continue;
    }
    if (quotes.includes(c)) {
      let j = i + 1;
      while (j < n && src[j] !== c) {
        if (src[j] === '\\') j++;
        else if (src[j] === '\n' && c !== '`') break;
        j++;
      }
      blank(bare, i + 1, Math.min(j, n)); i = j + 1; prev = c; continue;
    }
    if (regex && c === '/' && /[=(,:;!&|?{}\[\n]|^$/.test(prev)) {
      let j = i + 1, cls = false;
      while (j < n && src[j] !== '\n') {
        if (src[j] === '\\') j++;
        else if (src[j] === '[') cls = true;
        else if (src[j] === ']') cls = false;
        else if (src[j] === '/' && !cls) break;
        j++;
      }
      if (src[j] === '/') { blank(code, i + 1, j); blank(bare, i + 1, j); i = j + 1; prev = '/'; continue; }
    }
    if (c !== ' ' && c !== '\t' && c !== '\r') prev = c;
    i++;
  }
  return { code: code.join(''), bare: bare.join('') };
}

/** Python and Ruby masking: # comments, triple quotes. */
function maskPy(src) {
  const n = src.length, code = src.split(''), bare = src.split('');
  const blank = (a, from, to) => { for (let j = from; j < to; j++) if (a[j] !== '\n') a[j] = ' '; };
  let i = 0;
  while (i < n) {
    const c = src[i];
    if (c === '#') { let e = src.indexOf('\n', i); if (e < 0) e = n; blank(code, i, e); blank(bare, i, e); i = e; continue; }
    if (c === '"' || c === "'") {
      const tri = c + c + c;
      if (src.startsWith(tri, i)) {
        let e = src.indexOf(tri, i + 3); e = e < 0 ? n : e + 3;
        blank(code, i, e); blank(bare, i, e); i = e; continue;
      }
      let j = i + 1;
      while (j < n && src[j] !== c && src[j] !== '\n') { if (src[j] === '\\') j++; j++; }
      blank(bare, i + 1, Math.min(j, n)); i = j + 1; continue;
    }
    i++;
  }
  return { code: code.join(''), bare: bare.join('') };
}

function maskLua(src) {
  const strip = s => s.replace(/--\[(=*)\[[\s\S]*?\]\1\]|--[^\n]*/g, m => m.replace(/[^\n]/g, ' '));
  const code = strip(src);
  return { code, bare: code.replace(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g, m => m[0] + ' '.repeat(Math.max(0, m.length - 2)) + m[0]) };
}

/* ---------- helpers ---------- */

class Out {
  constructor(src) {
    this.syms = []; this.refs = []; this.urls = []; this.known = new Set();
    this.nl = [0]; let i = -1; while ((i = src.indexOf('\n', i + 1)) >= 0) this.nl.push(i + 1);
    this.base = 0;
  }
  line(at) {
    const nl = this.nl; at += this.base;
    let lo = 0, hi = nl.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (nl[m] <= at) lo = m; else hi = m - 1; }
    return lo + 1;
  }
  sym(name, kind, at) { const k = name + '|' + kind; if (!name || this.known.has(k) || this.syms.length >= MAX_SYMS) return; this.known.add(k); this.syms.push([name, kind, this.line(at)]); } // overloads count once
  ref(k, to, at, names, lax) {
    if (!to || to.length > 300 || this.refs.length >= MAX_REFS) return;
    const r = { k, to, line: this.line(at) };
    if (names && names.length) r.names = names.slice(0, MAX_NAMES);
    if (lax) r.lax = 1;
    this.refs.push(r);
  }
}
const each = (re, s, fn) => { re.lastIndex = 0; let m; while ((m = re.exec(s))) { fn(m); if (m.index === re.lastIndex) re.lastIndex++; } };

function importNames(clause) {
  const names = [];
  const braces = clause.match(/\{([^}]*)\}/);
  const head = clause.replace(/\{[^}]*\}/, '').split(',').map(s => s.trim()).filter(Boolean);
  for (const h of head) if (h.startsWith('*')) names.push('*'); else if (/^[\w$]+$/.test(h)) names.push('default');
  if (braces) for (const p of braces[1].split(',')) { const nm = p.trim().replace(/^type\s+/, '').split(/\s+as\s+/)[0]; if (nm) names.push(nm); }
  return names;
}

const PATHY = /(["'`])((?:\.{0,2}\/)?(?:[\w@%+~\-. ]+\/)*[\w@%+~\-. ]+\.(?:m?js|cjs|jsx|tsx?|css|scss|json|html?|vue|svelte|png|jpe?g|gif|webp|svg|ico|mp[34]|webm|ogg|wav|woff2?|ttf|py|lua|md|txt|xml|ya?ml|wasm|php))(?:[?#][^"'`\n]*)?\1/g;

/* ---------- scanners ---------- */

function js(src, o, { paths = true } = {}) {
  const { code, bare } = maskC(src, { regex: true });
  const real = m => bare[m.index] !== ' '; // false inside a string, where the masked text is blank
  const seen = new Set();
  const add = (to, at, names) => { seen.add(to); o.ref('code', to, at, names); };
  each(/\b(?:import|export)\s+(?:type\s+)?((?:[\w$]+\s*,\s*)?(?:\{[^{}]{0,6000}\}|\*(?:\s*as\s+[\w$]+)?|[\w$]+))\s*from\s*(["'])([^"'\n]+)\2/g, code, m => real(m) && add(m[3], m.index, importNames(m[1])));
  each(/\bimport\s*(["'])([^"'\n]+)\1/g, code, m => real(m) && add(m[2], m.index));
  each(/(?:(?:const|let|var)\s+(\{[^}=]{0,600}\}|[\w$]+)\s*=\s*(?:await\s+)?)?\b(?:require|import|importScripts)\s*\(\s*(["'`])([^"'`\n$]+)\2/g, code,
    m => real(m) && add(m[3], m.index, m[1] ? (m[1][0] === '{' ? m[1].slice(1, -1).split(',').map(s => s.trim().split(/\s*[:=]\s*/)[0]).filter(s => /^[\w$]+$/.test(s)) : ['default']) : undefined));
  each(/\bnew\s+(?:URL|Worker|SharedWorker)\s*\(\s*(["'`])([^"'`\n$]+)\1/g, code, m => { if (!/^[a-z]+:/i.test(m[2])) { seen.add(m[2]); o.ref('asset', m[2], m.index, null, true); } });
  if (paths) each(PATHY, code, m => { if (!seen.has(m[2])) { seen.add(m[2]); o.ref('asset', m[2], m.index, null, true); } });

  each(/^[ \t]{0,2}(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s*([\w$]+)/gm, bare, m => o.sym(m[1], 'function', m.index + m[0].length - m[1].length));
  each(/^[ \t]{0,2}(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+([\w$]+)/gm, bare, m => o.sym(m[1], 'class', m.index + m[0].length - 1));
  each(/^[ \t]{0,2}(?:export\s+)?(?:const|let|var)\s+([\w$]+)\s*(?::[^=\n]{1,200})?=\s*(?:async\s*)?(?:function\b|(?:<[^>\n]{1,120}>\s*)?\([^()\n]{0,400}\)\s*(?::[^=\n]{1,200})?=>|[\w$]+\s*=>)/gm, bare, m => o.sym(m[1], 'function', m.index + 1));
  each(/^(?:export\s+)?(?:declare\s+)?(interface|type|enum|const\s+enum|namespace)\s+([\w$]+)/gm, bare, m => o.sym(m[2], m[1].includes('enum') ? 'enum' : 'type', m.index + 1));
  each(/^export\s+(?:const|let|var)\s+([\w$]+)/gm, bare, m => { if (!o.syms.some(s => s[0] === m[1])) o.sym(m[1], 'value', m.index + 1); });
}

function css(src, o) {
  const code = src.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' '));
  each(/@(?:import|use|forward)\s+(?:url\(\s*)?(["']?)([^"')\s;]+)\1/g, code, m => { if (!/^(https?:|\/\/|sass:)/.test(m[2])) o.ref('code', m[2], m.index); });
  each(/\burl\(\s*(["']?)([^"')\n]+)\1\s*\)/g, code, m => { if (!/^(data:|https?:|\/\/|#|var\()/.test(m[2])) o.ref('asset', m[2].trim(), m.index); });
}

function html(src, o) {
  const code = src.replace(/<!--[\s\S]*?-->/g, m => m.replace(/[^\n]/g, ' '));
  each(/<(script|link|img|source|video|audio|iframe|embed|object|use|image|a|form|track|input)\b([^>]{0,3000})>/gi, code, m => {
    const tag = m[1].toLowerCase();
    each(/\b(?:src|href|data-src|poster|data|xlink:href|action)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+))/gi, m[2], a => {
      const to = (a[1] ?? a[2] ?? a[3] ?? '').trim();
      if (!to || /^(#|data:|https?:|\/\/|mailto:|tel:|javascript:|blob:|\{|<)/i.test(to)) return;
      o.ref(tag === 'a' || tag === 'form' || tag === 'iframe' ? 'doc' : 'asset', to, m.index);
    });
  });
  each(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, code, m => {
    if (/\bsrc\s*=/.test(m[1]) || /type\s*=\s*["']?(application\/(ld\+)?json|text\/template|importmap|speculationrules)/i.test(m[1]) || !m[2].trim() || m[2].length > 400000) return;
    o.base = m.index + m[0].indexOf('>') + 1; js(m[2], o); o.base = 0;
  });
  each(/<style\b[^>]*>([\s\S]*?)<\/style>/gi, code, m => { o.base = m.index + m[0].indexOf('>') + 1; css(m[1], o); o.base = 0; });
}

function py(src, o) {
  const { code, bare } = maskPy(src);
  each(/^[ \t]*from\s+(\.*[\w.]*)\s+import\s+(\([^)]{0,3000}\)|[^\n]+)/gm, bare, m => {
    const names = m[2].replace(/[()\\\n]/g, ' ').split(',').map(s => s.trim().split(/\s+as\s+/)[0]).filter(s => /^[\w*]+$/.test(s));
    o.ref('code', m[1], m.index, names);
  });
  each(/^[ \t]*import\s+([\w. ,]+)/gm, bare, m => { for (const p of m[1].split(',')) { const s = p.trim().split(/\s+as\s+/)[0]; if (/^[\w.]+$/.test(s)) o.ref('code', s, m.index); } });
  each(/^(?:async\s+)?def\s+(\w+)/gm, bare, m => o.sym(m[1], 'function', m.index));
  each(/^class\s+(\w+)/gm, bare, m => o.sym(m[1], 'class', m.index));
  each(PATHY, code, m => o.ref('asset', m[2], m.index, null, true));
}

function lua(src, o) {
  const { code, bare } = maskLua(src);
  each(/(?:local\s+([\w]+)\s*(?::[^=\n]+)?=\s*)?\brequire\s*\(?\s*(["'])([^"'\n]+)\2/g, code, m => o.ref('code', m[3], m.index, m[1] ? [m[1]] : null));
  each(/(?:local\s+([\w]+)\s*(?::[^=\n]+)?=\s*)?\brequire\s*\(\s*([A-Za-z_][\w.:()"' \[\]]*?)\s*\)\s*(?=[\n;,)}]|$)/gm, code, m => {
    const chain = m[2] + ')'.repeat(Math.max(0, m[2].split('(').length - m[2].split(')').length));
    const parts = chain.replace(/:(?:WaitForChild|FindFirstChild)\(\s*["']([^"']+)["'][^)]*\)/g, '.$1').replace(/\[\s*["']([^"']+)["']\s*\]/g, '.$1').split('.').filter(Boolean);
    if (parts.length > 1) o.ref('code', 'roblox:' + parts.join('/'), m.index, m[1] ? [m[1]] : null);
  });
  each(/^[ \t]*(?:local\s+)?function\s+([\w.:]+)/gm, bare, m => o.sym(m[1], 'function', m.index + m[0].length - 1));
  each(/^[ \t]*(?:export\s+)?type\s+(\w+)\s*(?:<[^>\n]*>)?\s*=/gm, bare, m => o.sym(m[1], 'type', m.index + m[0].length - 1));
}

function java(src, o) {
  const { bare } = maskC(src, { quotes: '"\'' });
  each(/^\s*import\s+(?:static\s+)?([\w.]+(?:\.\*)?)/gm, bare, m => o.ref('code', 'java:' + m[1], m.index + m[0].length - 1));
  each(/\b(class|interface|enum|record|object|trait)\s+(\w+)/g, bare, m => o.sym(m[2], m[1] === 'enum' ? 'enum' : m[1] === 'interface' || m[1] === 'trait' ? 'type' : 'class', m.index));
  each(/^[ \t]*(?:[\w@]+[ \t]+)*(?:fun|def)\s+(?:<[^>\n]+>\s*)?(?:[\w<>]+\.)?(\w+)\s*\(/gm, bare, m => o.sym(m[1], 'function', m.index + m[0].length - 2));
}
function cs(src, o) {
  const { bare } = maskC(src, { quotes: '"\'' });
  each(/\b(class|interface|enum|struct|record)\s+(\w+)/g, bare, m => o.sym(m[2], m[1] === 'enum' ? 'enum' : m[1] === 'interface' ? 'type' : 'class', m.index));
}
function c(src, o) {
  const { code, bare } = maskC(src, { quotes: '"\'' });
  each(/^[ \t]*#[ \t]*(?:include|import)[ \t]*(["<])([^">\n]+)[">]/gm, code, m => o.ref('code', (m[1] === '<' ? 'sys:' : '') + m[2], m.index));
  each(/^(?:typedef\s+)?(class|struct|enum(?:\s+class)?|union)\s+(\w+)[^;{]*\{/gm, bare, m => o.sym(m[2], m[1].startsWith('enum') ? 'enum' : 'class', m.index));
  each(/^[A-Za-z_][\w\s*&:<>,~]{0,160}?\b([A-Za-z_~][\w:~]*)\s*\([^;{}]{0,400}\)\s*(?:const\s*)?\{/gm, bare, m => { if (!/^(if|for|while|switch|return|else)$/.test(m[1])) o.sym(m[1], 'function', m.index); });
}
function go(src, o) {
  const { code, bare } = maskC(src);
  each(/^import\s+(?:[\w.]+\s+)?"([^"\n]+)"/gm, code, m => o.ref('code', 'go:' + m[1], m.index));
  each(/^import\s*\(([\s\S]*?)\)/gm, code, m => each(/"([^"\n]+)"/g, m[1], q => o.ref('code', 'go:' + q[1], m.index + m[0].indexOf(q[0]))));
  each(/^func\s+(?:\([^)]*\)\s*)?(\w+)/gm, bare, m => o.sym(m[1], 'function', m.index));
  each(/^type\s+(\w+)\s+(struct|interface)?/gm, bare, m => o.sym(m[1], m[2] === 'struct' ? 'class' : 'type', m.index));
}
function rust(src, o) {
  const { bare } = maskC(src, { quotes: '"' });
  each(/^\s*(?:pub(?:\([^)]*\))?\s+)?mod\s+(\w+)\s*;/gm, bare, m => o.ref('code', 'mod:' + m[1], m.index + m[0].length - 1));
  each(/^\s*(?:pub(?:\([^)]*\))?\s+)?use\s+([\w:]+)/gm, bare, m => o.ref('code', 'use:' + m[1], m.index + m[0].length - 1));
  each(/^\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+|unsafe\s+|const\s+)*fn\s+(\w+)/gm, bare, m => o.sym(m[1], 'function', m.index + m[0].length - 1));
  each(/^\s*(?:pub(?:\([^)]*\))?\s+)?(struct|enum|trait|union)\s+(\w+)/gm, bare, m => o.sym(m[2], m[1] === 'enum' ? 'enum' : m[1] === 'trait' ? 'type' : 'class', m.index + m[0].length - 1));
}
function ruby(src, o) {
  const { code, bare } = maskPy(src);
  each(/^\s*require_relative\s+(["'])([^"'\n]+)\1/gm, code, m => o.ref('code', './' + m[2], m.index + m[0].length - 1));
  each(/^\s*require\s+(["'])([^"'\n]+)\1/gm, code, m => o.ref('code', 'rb:' + m[2], m.index + m[0].length - 1));
  each(/^\s*(class|module)\s+([\w:]+)/gm, bare, m => o.sym(m[2], 'class', m.index + m[0].length - 1));
  each(/^\s*def\s+([\w.?!=]+)/gm, bare, m => o.sym(m[1], 'function', m.index + m[0].length - 1));
}
function php(src, o) {
  const { code, bare } = maskC(src, { quotes: '"\'', hash: true });
  each(/\b(?:include|require)(?:_once)?\s*\(?\s*(?:__DIR__\s*\.\s*)?(["'])([^"'\n]+)\1/g, code, m => o.ref('code', m[2].replace(/^\//, './'), m.index));
  each(/^use\s+(?:function\s+)?([\w\\]+)/gm, bare, m => o.ref('code', 'php:' + m[1], m.index));
  each(/^\s*(?:abstract\s+|final\s+)*(class|interface|trait|enum)\s+(\w+)/gm, bare, m => o.sym(m[2], m[1] === 'enum' ? 'enum' : m[1] === 'class' ? 'class' : 'type', m.index + m[0].length - 1));
  each(/^\s*(?:(?:public|private|protected|static|abstract|final)\s+)*function\s+&?(\w+)/gm, bare, m => o.sym(m[1], 'function', m.index + m[0].length - 1));
}
function swift(src, o) {
  const { bare } = maskC(src, { quotes: '"' });
  each(/^\s*(?:[\w@()]+\s+)*?(class|struct|enum|protocol|actor|extension)\s+(\w+)/gm, bare, m => o.sym(m[2], m[1] === 'enum' ? 'enum' : m[1] === 'protocol' ? 'type' : 'class', m.index + m[0].length - 1));
  each(/^\s*(?:[\w@]+\s+)*?func\s+(\w+)/gm, bare, m => o.sym(m[1], 'function', m.index + m[0].length - 1));
}
function dart(src, o) {
  const { code, bare } = maskC(src, { quotes: '"\'' });
  each(/^\s*(?:import|export|part)\s+(["'])([^"'\n]+)\1/gm, code, m => o.ref('code', 'dart:' + m[2], m.index + m[0].length - 1));
  each(/^(?:abstract\s+)?(class|enum|mixin|extension)\s+(\w+)/gm, bare, m => o.sym(m[2], m[1] === 'enum' ? 'enum' : 'class', m.index));
}
function sh(src, o) {
  const code = src.replace(/^\s*(?:#|::|rem\b)[^\n]*/gim, m => m.replace(/[^\n]/g, ' '));
  each(/(?:^|[\s;&|"'])((?:\.{1,2}[\\/])?(?:[\w.-]+[\\/])*[\w.-]+\.(?:sh|bash|ps1|psm1|bat|cmd|py|m?js|rb|lua|json|ya?ml|toml|txt|sql|conf))\b/gm, code, m => o.ref('asset', m[1].replace(/\\/g, '/'), m.index + 1, null, true));
  each(/^\s*(?:function\s+([\w:-]+)|([\w-]+)\s*\(\)\s*\{)/gim, code, m => o.sym(m[1] || m[2], 'function', m.index + m[0].length - 1));
}
function json(src, o) {
  if (src.length < 300000) each(PATHY, src, m => o.ref('asset', m[2], m.index, null, true));
}
function yaml(src, o) {
  const code = src.replace(/(^|\s)#[^\n]*/g, m => m.replace(/[^\n]/g, ' '));
  each(/\buses:\s*["']?([\w.-]+\/[\w.-]+)(?:\/[\w./-]*)?@/g, code, m => o.ref('pkg', 'action:' + m[1], m.index));
  each(/\buses:\s*["']?(\.\/[\w./-]+)/g, code, m => o.ref('asset', '/' + m[1].slice(2), m.index, null, true));
  if (src.length < 200000) each(/(?:^|[\s"'=:])((?:\.{0,2}\/)?(?:[\w@.-]+\/)+[\w@.-]+\.(?:m?js|ts|py|sh|ps1|json|ya?ml|lua|html|css|rb|go|sql|md|txt))\b/gm, code, m => o.ref('asset', m[1], m.index + 1, null, true));
}
function md(src, o) {
  each(/\]\(\s*<?([^)\s>]+)>?(?:\s+["'][^)]*)?\)/g, src, m => { if (!/^(#|https?:|mailto:|data:|\/\/)/i.test(m[1])) o.ref('doc', m[1], m.index); });
  each(/<(?:img|a|source)\b[^>]*?\b(?:src|href|srcset)\s*=\s*["']([^"'\s]+)["']/gi, src, m => { if (!/^(#|https?:|mailto:|data:|\/\/)/i.test(m[1])) o.ref('doc', m[1], m.index); });
}
function xml(src, o) {
  each(/<ProjectReference\s+Include\s*=\s*"([^"]+)"/gi, src, m => o.ref('code', m[1].replace(/\\/g, '/'), m.index));
  each(/<PackageReference\s+[^>]*?Include\s*=\s*"([^"]+)"/gi, src, m => o.ref('pkg', 'nuget:' + m[1], m.index));
}
function sfc(src, o) {
  each(/<script\b[^>]*>([\s\S]*?)<\/script>/gi, src, m => { if (m[1].trim()) { o.base = m.index + m[0].indexOf('>') + 1; js(m[1], o); o.base = 0; } });
  each(/^---\r?\n([\s\S]*?)\r?\n---/g, src, m => { o.base = m[0].indexOf('\n') + 1; js(m[1], o); o.base = 0; });
  each(/<style\b[^>]*>([\s\S]*?)<\/style>/gi, src, m => { o.base = m.index + m[0].indexOf('>') + 1; css(m[1], o); o.base = 0; });
  const tpl = src.match(/<template\b[^>]*>([\s\S]*)<\/template>/i);
  if (tpl) each(/\b(?:src|href|poster)\s*=\s*"([^"{]+)"/g, tpl[1], m => { if (!/^(#|data:|https?:|\/\/|mailto:)/.test(m[1])) o.ref('asset', m[1], tpl.index + m.index, null, true); });
}

const SCANNERS = { js, css, html, py, lua, java, cs, c, go, rust, ruby, php, swift, dart, sh, json, yaml, md, xml, sfc };

/* ---------- addresses ---------- */

const URL_RE = /\bhttps?:\/\/([a-z0-9.-]+\.[a-z]{2,})(?::\d+)?((?:\/[\w.~%@+:$,;=&!()*-]*)*)/gi;
const BARE_RE = /\b([a-z0-9-]+\.github\.io)\b((?:\/[\w.~%@+-]*)*)/gi;

/** CDN addresses are really package imports. */
function cdnPackage(host, path) {
  let m;
  if (host === 'cdn.jsdelivr.net' && (m = path.match(/^\/npm\/((?:@[\w.-]+\/)?[\w.-]+)/))) return 'npm:' + m[1];
  if ((host === 'unpkg.com' || host === 'esm.sh' || host === 'cdn.skypack.dev' || host === 'esm.run') && (m = path.match(/^\/((?:@[\w.-]+\/)?[\w.-]+)/))) return 'npm:' + m[1];
  if (host === 'cdnjs.cloudflare.com' && (m = path.match(/^\/ajax\/libs\/([\w.-]+)/))) return 'npm:' + m[1].replace(/\.js$/, '').toLowerCase();
  if (host === 'code.jquery.com') return 'npm:jquery';
  return '';
}

function addresses(src, o) {
  const seen = new Set();
  const hit = (host, path, at) => {
    host = host.toLowerCase().replace(/^www\./, ''); path = path.replace(/[).,;:!'*]+$/, '');
    const key = host + path;
    if (seen.has(key)) return; seen.add(key);
    const pkg = cdnPackage(host, path);
    if (pkg) return o.ref('pkg', pkg.replace(/(.)@.*$/, '$1'), at);
    if (o.urls.length < MAX_URLS) o.urls.push([key.slice(0, 200), o.line(at)]);
  };
  each(URL_RE, src, m => hit(m[1], m[2], m.index));
  each(BARE_RE, src, m => hit(m[1], m[2], m.index));
}

export function looksMinified(src) {
  if (src.length < 20000) return false;
  let nl = 0; for (let i = 0; i < 50000 && i < src.length; i++) if (src.charCodeAt(i) === 10) nl++;
  return Math.min(50000, src.length) / (nl + 1) > 400;
}

export function scan(src, scanner) {
  const o = new Out(src);
  const min = looksMinified(src);
  if (!min && SCANNERS[scanner]) { try { SCANNERS[scanner](src, o); } catch { /* an unreadable file still gets a place on the map */ } }
  if (!min && src.length < 600000) addresses(src, o);
  return { syms: o.syms, refs: o.refs, urls: o.urls, lines: o.nl.length - (src.endsWith('\n') ? 1 : 0), min };
}
