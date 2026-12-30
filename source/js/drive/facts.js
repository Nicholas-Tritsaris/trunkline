/** What the signs say. Every word comes from GitHub, from the project's own files or from the map. If a project says nothing about itself, the sign says so. */
import { KIND } from '../../core/unify.js';
import { plain, shorten } from '../../core/about.js';
import { TYPES, TYPE_IDS } from '../../core/langs.js';
import { mix as written } from '../panels.js';

const num = v => Number(v || 0).toLocaleString('en-AU'), many = (c, one, more = one + 's') => `${num(c)} ${c === 1 ? one : more}`;
/** File types that count as the language a project is written in. */
const CODE = new Set('js ts vue svelte html css py lua java kt cs c go rust ruby php swift dart shell sql'.split(' ')), SAY = { html: 'HTML', css: 'CSS', vue: 'Vue', svelte: 'Svelte', lua: 'Lua', c: 'C or C++', shell: 'shell script' };

/** Words that only say the name again tell nobody what the project does. */
const bare = s => plain(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''), named = (s, name) => bare(s) === bare(name);

export function factsOf(roads, q) {
  if (q.facts) return q.facts; const { G } = roads, R = q.R, m = R.meta || {}, files = R.shard.files.length, lines = G.lines[q.root], mix = written(G, q.root), code = mix.filter(([t, w], k) => CODE.has(t) && (w > 0.04 || !k)), gist = R.kind === 'gist';
  const said = named(m.description || '', q.name) ? '' : plain(m.description || ''), own = R.shard.about, words = Array.isArray(own) && typeof own[0] === 'string' && !named(own[0], q.name) ? plain(own[0]) : '', from = Array.isArray(own) ? plain(own[1] || '') : '';
  let what = '', source = ''; if (said) { what = shorten(said, 240); source = 'GitHub'; } else if (words) { what = shorten(words, 240); source = from || 'its README'; }
  const langs = (code.length ? code : mix).slice(0, 3).map(([t]) => SAY[t] || TYPES[t].name), same = (a, b) => bare(a).startsWith(bare(b).slice(0, 40)), more = what && words && source === 'GitHub' && !same(words, what) && !same(what, words) ? { text: shorten(words, 240), from: from || 'its README' } : null;
  let hub = -1, used = 1; for (let i = R.file0; i <= G.last[q.root]; i++) { const u = G.inAt[i + 1] - G.inAt[i]; if (u > used) { used = u; hub = i; } }
  const packs = new Set(); for (let i = R.file0; i <= G.last[q.root]; i++) for (let k = G.outAt[i]; k < G.outAt[i + 1]; k++) if (G.kind[G.dst[G.out[k]]] === KIND.PACKAGE) packs.add(G.dst[G.out[k]]);
  const topics = (Array.isArray(m.topics) ? m.topics : []).map(t => plain(t)).filter(Boolean).slice(0, 6);
  const made = !files ? 'There are no files in it yet.' : langs.length ? `It is written in ${list(langs)}.` : `It holds ${list(kinds(G, q))}.`;
  q.facts = {
    name: plain(q.name) || 'Untitled', owner: plain(gist ? m.owner || '' : R.id.split('/')[0]), kind: gist ? 'Gist' : 'Repository', secret: !!m.private, fork: m.fork ? plain(m.parent || 'another repository') : '', archived: !!m.archived,
    what, source, more, made, blank: files ? 'No description yet.' : '', topics, files, lines, mix: mix.slice(0, 6), langs, stars: +m.stars || 0, pushed: m.pushed || '', friends: q.friends.slice(0, 6).map(([o, n]) => ({ isl: o, name: plain(o.name), n })), packs: packs.size,
    pack: plain(G.name[[...packs].sort((a, b) => (G.pkgAt.get(a).eco === 'action') - (G.pkgAt.get(b).eco === 'action'))[0]] || ''), hub: hub >= 0 ? { name: plain(G.name[hub]), n: used, i: hub } : null,
  };
  return q.facts;
}
const list = a => (a.length < 2 ? a[0] || '' : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
const kinds = (G, q) => { const c = new Map(); for (let i = q.R.file0; i <= G.last[q.root]; i++) c.set(G.type[i], (c.get(G.type[i]) || 0) + 1); return [...c].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([t, n]) => many(n, TYPES[TYPE_IDS[t]].name.toLowerCase(), TYPES[TYPE_IDS[t]].name.toLowerCase() + 's')); };
/** The sentence for the big sign: what it does, or what is known about it. */
export const sentence = f => f.what || [f.blank, f.made].filter(Boolean).join(' ');
export const size = f => (f.files ? `${many(f.files, 'file')}${f.lines ? `, ${many(f.lines, 'line')}` : ''}` : 'Empty so far');
/** Short lines for the radio's display, one at a time. */
export function ticker(f) {
  const out = [`Now passing ${f.name}`, size(f)]; if (f.langs.length) out.push(`Written in ${list(f.langs)}`); if (f.friends.length) out.push(`Linked to ${list(f.friends.slice(0, 3).map(x => x.name))}`); if (f.hub) out.push(`Busiest corner: ${f.hub.name}, used ${num(f.hub.n)} times`); if (f.packs) out.push(`Uses ${many(f.packs, 'package')}, ${f.pack} for one`);
  if (f.stars) out.push(many(f.stars, 'star') + ' on GitHub'); if (f.fork) out.push(`Fork of ${f.fork}`); if (f.archived) out.push('Archived: nobody works on it now'); if (f.pushed && !Number.isNaN(+new Date(f.pushed))) out.push(`Last change ${new Date(f.pushed).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' })}`); if (f.topics.length) out.push(`Topics: ${f.topics.join(', ')}`); return out;
}
export { list, many, num };
