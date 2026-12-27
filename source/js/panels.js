/** The docked panels: contents, legend, details, and the tabs under the map. */
import { h, fill, silk, n, plural, bytes, day, clock, VList } from './dom.js';
import { KIND, ECO, children, pathOf, fullName, title, outLinks, inLinks, linksUnder } from '../core/unify.js';
import { LINKS, LINK_ID, TYPES, TYPE_IDS } from '../core/langs.js';
import { colourLine } from './colour.js';

export const iconOf = (G, i) => { const k = G.kind[i]; if (k === KIND.REPO) { const m = G.repoAt.get(i).meta; return m.private ? 'lock' : m.fork ? 'arrow_divide' : 'database'; } if (k === KIND.GIST) return G.repoAt.get(i).meta.private ? 'lock' : 'note'; return k === KIND.FOLDER ? 'folder' : k === KIND.PACKAGE ? 'package' : TYPES[TYPE_IDS[G.type[i]]].icon; };
export const kindOf = (G, i) => { const k = G.kind[i]; return k === KIND.REPO ? 'Repository' : k === KIND.GIST ? 'Gist' : k === KIND.FOLDER ? 'Folder' : k === KIND.PACKAGE ? `${ECO[G.pkgAt.get(i).eco] || G.pkgAt.get(i).eco} package` : TYPES[TYPE_IDS[G.type[i]]].name; };
export const labelOf = (G, i) => (G.kind[i] === KIND.GIST ? title(G.repoAt.get(i)) : G.kind[i] === KIND.REPO ? G.name[i].split('/')[1] : G.name[i]);
export function webAddress(app, i) {
  const { G } = app; if (G.kind[i] === KIND.PACKAGE) { const { eco } = G.pkgAt.get(i), q = G.name[i]; return { npm: `https://www.npmjs.com/package/${q}`, pypi: `https://pypi.org/project/${q}/`, cargo: `https://crates.io/crates/${q}`, gem: `https://rubygems.org/gems/${q}`, composer: `https://packagist.org/packages/${q}`, nuget: `https://www.nuget.org/packages/${q}`, pub: `https://pub.dev/packages/${q}`, go: `https://pkg.go.dev/${q}`, action: `https://github.com/${q}`, wally: `https://wally.run/package/${q}` }[eco] || ''; }
  const R = G.repoAt.get(G.repo[i]), base = /^https:\/\//.test(R.meta.url || '') ? R.meta.url : R.kind === 'repo' ? `https://github.com/${R.id}` : '';   // a saved map can come from anyone, so its links are checked
  if (!base || R.root === i || R.kind === 'gist') return base; const enc = pathOf(G, i).split('/').map(encodeURIComponent).join('/'); return `${base}/${G.kind[i] === KIND.FOLDER ? 'tree' : 'blob'}/${encodeURIComponent(R.meta.branch || 'HEAD')}/${enc}`;
}

export function panel(name, body, extra) { return h('section', { class: 'panel', 'aria-label': name }, h('header', { class: 'panel-head' }, h('h2', null, name), extra), body); }

/* ---------- contents ---------- */
export function Contents(app) {
  const open = new Set(), list = new VList({ label: 'Contents', role: 'tree', row, onKey }); let items = [];
  const count = h('span', { class: 'head-note' }), el = panel('Contents', list.el, count);
  function rows() {
    const { G } = app, out = []; if (!G) return out; const owners = new Map(); for (const R of G.repos) { const o = R.kind === 'gist' ? 'gists' : R.id.split('/')[0]; (owners.get(o) || owners.set(o, []).get(o)).push(R); }
    const walk = (i, d) => { const kids = [...children(G, i)].filter(c => app.view.types[G.type[c]] !== false || G.kind[c] !== KIND.FILE).sort((a, b) => G.kind[a] - G.kind[b] || G.name[a].localeCompare(G.name[b], 'en', { numeric: true })); for (const c of kids) { out.push({ i: c, d, kids: G.kidAt[c + 1] > G.kidAt[c] }); if (open.has(c)) walk(c, d + 1); } };
    for (const [o, list] of owners) { const key = 'o:' + o; out.push({ key, d: 0, kids: true, text: o === 'gists' ? 'Gists' : o, icon: o === 'gists' ? 'folder_page' : 'user', count: list.length }); if (open.has(key)) for (const R of list.sort((a, b) => labelOf(G, a.root).localeCompare(labelOf(G, b.root), 'en', { sensitivity: 'base', numeric: true }))) { out.push({ i: R.root, d: 1, kids: R.shard.files.length > 0, R }); if (open.has(R.root)) walk(R.root, 2); } }
    return out;
  }
  function row(it, at, sel) {
    const { G, view } = app, k = it.key ?? it.i, isOpen = open.has(k);
    return h('div', { class: 'tree-row' + (it.R && view.off.has(it.i) ? ' off' : ''), role: 'treeitem', 'aria-level': String(it.d + 1), 'aria-expanded': it.kids ? String(isOpen) : null, onclick: () => pick(at), dbl: () => { if (it.i !== undefined) app.zoomTo(it.i); else toggle(k); } },
      h('span', { class: 'indent', style: `width:${it.d * 14 + 3}px` }), it.kids ? h('span', { class: 'twist' + (isOpen ? ' open' : ''), onclick: e => { e.stopPropagation(); toggle(k); } }) : h('span', { class: 'twist none' }),
      it.R ? h('input', { type: 'checkbox', checked: !view.off.has(it.i), title: 'Show on the map', 'aria-label': `Show ${labelOf(G, it.i)} on the map`, onclick: e => { e.stopPropagation(); app.showRepo(it.i, e.target.checked); } }) : null,
      silk(it.icon || iconOf(G, it.i)), h('span', { class: 'tree-name' }, it.text || labelOf(G, it.i)), it.count !== undefined ? h('span', { class: 'tree-count' }, n(it.count)) : it.R ? h('span', { class: 'tree-count' }, n(it.R.shard.files.length)) : null);
  }
  function toggle(k) { if (open.has(k)) open.delete(k); else open.add(k); refresh(); }
  function pick(at) { const it = items[at]; list.sel = at; list.paint(); if (it.i !== undefined) app.select(it.i, { from: 'tree' }); }
  function onKey(e, at) { const it = items[at]; if (!it) return false; const k = it.key ?? it.i; if (e.key === 'Move') { if (it.i !== undefined) app.select(it.i, { from: 'tree' }); return true; } if (e.key === 'ArrowRight' && it.kids && !open.has(k)) { toggle(k); return true; } if (e.key === 'ArrowLeft') { if (open.has(k)) toggle(k); else { let j = at; while (j > 0 && items[j].d >= it.d) j--; pick(j); list.reveal(j); } return true; } if (e.key === 'Enter' && it.i !== undefined) { app.zoomTo(it.i); return true; } if (e.key === ' ' && it.R) { app.showRepo(it.i, app.view.off.has(it.i)); return true; } return false; }
  function refresh() { items = rows(); list.set(items, items.findIndex(x => x.i === app.sel)); }
  return {
    el, refresh, reset() { open.clear(); const { G } = app; for (const R of G.repos) if (R.kind !== 'gist') open.add('o:' + R.id.split('/')[0]); if (G.repos.every(R => R.kind === 'gist')) open.add('o:gists'); fill(count, plural(G.repos.length, 'item')); refresh(); },
    show(i) { const { G } = app; if (i < 0 || G.kind[i] === KIND.PACKAGE) { list.sel = -1; list.paint(); return; } const R = G.repoAt.get(G.repo[i]); open.add('o:' + (R.kind === 'gist' ? 'gists' : R.id.split('/')[0])); let p = G.parent[i]; while (p >= 0) { open.add(p); p = G.parent[p]; } refresh(); if (list.sel >= 0) list.reveal(list.sel); },
  };
}

/* ---------- legend ---------- */
const lineSample = id => { const s = { repodep: ['#a8741a', '#f7c64a', ''], web: ['', '#2f6f96', '7 4'], copy: ['', '#8b4a78', '2 3'], fork: ['', '#a83232', ''] }[id] || ['', LINKS[LINK_ID[id]].color, '']; const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('width', '26'); svg.setAttribute('height', '10'); svg.setAttribute('class', 'sample'); for (const [c, w] of [[s[0], 5.4], [s[1], s[0] ? 3.4 : 2]]) { if (!c) continue; const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', 'M1 7Q13 1 25 5'); p.setAttribute('fill', 'none'); p.setAttribute('stroke', c); p.setAttribute('stroke-width', String(w)); if (s[2]) p.setAttribute('stroke-dasharray', s[2]); svg.append(p); } return svg; };
export function Legend(app) {
  const body = h('div', { class: 'legend' }), tabs = h('div', { class: 'mini-tabs', role: 'tablist' }); let tab = 'links'; const el = panel('Legend', h('div', { class: 'legend-wrap' }, tabs, body));
  function draw() {
    const { G, view } = app; if (!G) return;
    fill(tabs, [['links', 'Links'], ['types', 'File types']].map(([k, t]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(tab === k), class: tab === k ? 'on' : '', onclick: () => { tab = k; draw(); } }, t)));
    if (tab === 'links') {
      const c = LINKS.map(() => 0); for (const t of G.ltype) c[t]++;
      fill(body, LINKS.map((q, t) => h('label', { class: 'leg' + (c[t] ? '' : ' none'), title: q.hint }, h('input', { type: 'checkbox', checked: view.links[t], onchange: e => app.showLinks(t, e.target.checked) }), lineSample(q.id), h('span', { class: 'leg-name' }, q.name), h('span', { class: 'leg-n' }, n(c[t])))),
        h('div', { class: 'leg-row' }, h('label', { for: 'pk-shown' }, 'Packages on the map'), h('select', { id: 'pk-shown', onchange: e => app.showPackages(e.target.value) }, [['shared', 'Shared only'], ['all', 'All'], ['none', 'None']].map(([v, t]) => h('option', { value: v, selected: view.packages === v }, t)))));
    } else {
      const c = TYPE_IDS.map(() => 0); for (let i = 0; i < G.N; i++) if (G.kind[i] === KIND.FILE) c[G.type[i]]++; const list = TYPE_IDS.map((id, t) => ({ id, t, c: c[t] })).filter(x => x.c).sort((a, b) => b.c - a.c);
      fill(body, h('div', { class: 'leg-row' }, h('button', { type: 'button', class: 'link', onclick: () => app.showTypes(null, true) }, 'Show all'), h('button', { type: 'button', class: 'link', onclick: () => app.showTypes(null, false) }, 'Hide all')), list.map(x => h('label', { class: 'leg' }, h('input', { type: 'checkbox', checked: view.types[x.t], onchange: e => app.showTypes(x.t, e.target.checked) }), h('span', { class: 'chip', style: `background-color:${TYPES[x.id].color}` }), h('span', { class: 'leg-name' }, TYPES[x.id].name), h('span', { class: 'leg-n' }, n(x.c)))));
    }
  }
  return { el, draw };
}

/* ---------- details ---------- */
const props = rows => h('table', { class: 'props' }, h('tbody', null, rows.filter(r => r && r[1] !== '' && r[1] !== null && r[1] !== undefined).map(([k, v]) => h('tr', null, h('th', { scope: 'row' }, k), h('td', null, v)))));
const block = (name, count, ...kids) => h('details', { class: 'block', open: true }, h('summary', null, name, count !== null && count !== undefined ? h('span', null, n(count)) : null), ...kids);
export function mix(G, i) { const c = new Map(), stack = [i]; let total = 0; while (stack.length) { const x = stack.pop(); if (G.kind[x] === KIND.FILE) { const t = TYPE_IDS[G.type[x]], w = TYPES[t].text ? G.lines[x] : 0; if (w) { c.set(t, (c.get(t) || 0) + w); total += w; } } else for (const k of children(G, x)) stack.push(k); } return [...c].sort((a, b) => b[1] - a[1]).map(([t, w]) => [t, w / total]); }
function bar(parts) { if (!parts.length) return null; const top = parts.slice(0, 6); return h('div', null, h('div', { class: 'mix', role: 'img', 'aria-label': top.map(([t, w]) => `${TYPES[t].name} ${Math.round(w * 100)}%`).join(', ') }, top.map(([t, w]) => h('i', { style: `width:${Math.max(1, w * 100).toFixed(1)}%;background-color:${TYPES[t].color}`, title: TYPES[t].name }))), h('div', { class: 'mix-key' }, top.slice(0, 4).map(([t, w]) => h('span', null, h('i', { class: 'chip', style: `background-color:${TYPES[t].color}` }), `${TYPES[t].name} ${w < 0.01 ? '<1' : Math.round(w * 100)}%`)))); }

export function Details(app) {
  const body = h('div', { class: 'details' }), el = panel('Details', body);
  const go = (i, sub) => h('button', { type: 'button', class: 'item', title: fullName(app.G, i), onclick: () => app.select(i, { show: true }) }, silk(iconOf(app.G, i)), h('span', { class: 'item-name' }, app.G.kind[i] === KIND.FOLDER && app.G.parent[app.G.parent[i]] >= 0 ? `${app.G.name[app.G.parent[i]]}/${app.G.name[i]}` : labelOf(app.G, i)), sub ? h('span', { class: 'item-sub' }, sub) : null);
  const some = (list, max = 40) => [list.slice(0, max), list.length > max ? h('button', { type: 'button', class: 'link more', onclick: () => app.showTab('links') }, `All ${n(list.length)} in the Links tab`) : null];
  function buttons(i) { const web = webAddress(app, i); return h('div', { class: 'det-actions' }, h('button', { type: 'button', class: 'btn', onclick: () => app.zoomTo(i) }, silk('zoom'), 'Zoom to'), h('button', { type: 'button', class: 'btn', onclick: () => app.trace(i) }, silk('chart_organisation'), 'Trace'), web ? h('a', { class: 'btn', href: web, target: '_blank', rel: 'noopener noreferrer' }, silk('world_go'), app.G.kind[i] === KIND.PACKAGE ? 'Package page' : 'GitHub') : null); }
  function draw() {
    const { G, sel: i } = app; if (!G) return; if (i < 0) { overall(); return; } const k = G.kind[i], head = h('div', { class: 'det-head' }, h('img', { src: `img/silk/${iconOf(G, i)}.png`, width: '32', height: '32', alt: '', class: 'big-silk' }), h('div', null, h('strong', null, labelOf(G, i)), h('span', null, kindOf(G, i)))); const out = [head];
    if (k === KIND.PACKAGE) {
      const by = new Map(); for (const l of inLinks(G, i)) { const r = G.repo[G.src[l]]; (by.get(r) || by.set(r, []).get(r)).push(G.src[l]); }
      out.push(props([['Source', ECO[G.pkgAt.get(i).eco]], ['Used by', plural(by.size, 'repository', 'repositories')], ['Files', n(G.inAt[i + 1] - G.inAt[i])]]), buttons(i), [...by].sort((a, b) => b[1].length - a[1].length).map(([r, f]) => block(labelOf(G, r), f.length, some(f.map(x => go(x)), 12))));
    } else if (k === KIND.FILE) {
      const uses = [...outLinks(G, i)], used = [...inLinks(G, i)], syms = G.syms.get(i) || [], hits = new Map(); for (const l of used) for (const q of G.lnames[l] || []) hits.set(q, (hits.get(q) || 0) + 1); const at = fullName(G, i);
      out.push(props([['In', at.slice(0, at.length - G.name[i].length - 1)], ['Size', bytes(G.size[i])], ['Lines', G.lines[i] ? n(G.lines[i]) : ''], ['Uses', plural(uses.length, 'item')], ['Used by', plural(used.length, 'item')], G.skipped.has(i) ? ['Note', 'Generated, minified or third-party, so it was not read for links'] : null]), buttons(i));
      if (syms.length) out.push(block('Outline', syms.length, h('div', { class: 'outline' }, syms.slice(0, app.outline === i ? 400 : 14).map(([nm, kd, line]) => h('button', { type: 'button', class: 'item', title: `${kd} ${nm}, line ${line}`, onclick: () => app.openSource(i, line) }, silk({ function: 'bullet_blue', class: 'bullet_orange', type: 'bullet_green', enum: 'bullet_purple', value: 'bullet_yellow' }[kd] || 'bullet_white'), h('span', { class: 'item-name' }, nm), hits.get(nm) ? h('span', { role: 'button', tabindex: '0', class: 'item-sub link', title: 'Show the files that import this', onclick: e => { e.stopPropagation(); app.symbolUsers(i, nm); }, onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); app.symbolUsers(i, nm); } } }, plural(hits.get(nm), 'use')) : h('span', { class: 'item-sub' }, String(line)))), syms.length > 14 && app.outline !== i ? h('button', { type: 'button', class: 'link more', onclick: () => { app.outline = i; const y = body.scrollTop; draw(); body.scrollTop = y; } }, `Show all ${n(syms.length)}`) : null)));
      const sort = (ls, end) => ls.map(l => [G[end][l], l]).sort((a, b) => (G.repo[a[0]] !== G.repo[i]) - (G.repo[b[0]] !== G.repo[i]) || G.name[a[0]].localeCompare(G.name[b[0]])).map(([x, l]) => go(x, G.kind[x] === KIND.PACKAGE ? 'package' : G.repo[x] !== G.repo[i] ? labelOf(G, G.repo[x]) : `line ${G.lline[l] || 1}`));
      if (uses.length) out.push(block('Uses', uses.length, some(sort(uses, 'dst')))); if (used.length) out.push(block('Used by', used.length, some(sort(used, 'src'))));
    } else {
      const R = G.repoAt.get(G.repo[i]), m = R.meta, root = R.root === i; let files = 0, folders = 0; const stack = [i]; while (stack.length) for (const c of children(G, stack.pop())) { if (G.kind[c] === KIND.FILE) files++; else { folders++; stack.push(c); } }
      if (root && m.description && R.kind !== 'gist') out.push(h('p', { class: 'det-about' }, m.description));
      out.push(props(root ? [['Owner', R.kind === 'gist' ? m.owner : R.id.split('/')[0]], ['Visibility', m.private ? (R.kind === 'gist' ? 'Secret' : 'Private') : 'Public'], m.fork ? ['Fork of', m.parent || 'another repository'] : null, m.archived ? ['State', 'Archived'] : null, ['Branch', m.branch], ['Last push', day(m.pushed)], ['Licence', m.licence], ['Stars', m.stars ? n(m.stars) : ''], ['Files', n(files)], folders ? ['Folders', n(folders)] : null, ['Lines', n(G.lines[i])], ['Size', bytes(G.size[i])]] : [['In', fullName(G, G.parent[i])], ['Files', n(files)], folders ? ['Folders', n(folders)] : null, ['Lines', n(G.lines[i])], ['Size', bytes(G.size[i])]]), buttons(i), bar(mix(G, i)));
      const cross = linksUnder(G, i), other = new Map(), packs = new Map(); for (const l of cross) { const inside = x => { while (x >= 0) { if (x === i) return true; x = G.parent[x]; } return false; }, y = inside(G.src[l]) ? G.dst[l] : G.src[l]; if (G.kind[y] === KIND.PACKAGE) packs.set(y, (packs.get(y) || 0) + 1); else { const t = root ? G.repo[y] : G.repo[y] === G.repo[i] ? (G.parent[y] >= 0 ? G.parent[y] : y) : G.repo[y]; other.set(t, (other.get(t) || 0) + 1); } }
      const rank = q => [...q].sort((a, b) => b[1] - a[1]).map(([x, c]) => go(x, plural(c, 'link'))); if (other.size) out.push(block(root ? 'Connected repositories' : 'Connected places', other.size, some(rank(other), 14)));
      const hub = []; const st2 = [i]; while (st2.length) for (const c of children(G, st2.pop())) if (G.kind[c] === KIND.FILE) { const u = G.inAt[c + 1] - G.inAt[c]; if (u > 1) hub.push([c, u]); } else st2.push(c); hub.sort((a, b) => b[1] - a[1]); if (hub.length) out.push(block('Most used files', null, hub.slice(0, 8).map(([x, c]) => go(x, `used by ${n(c)}`)))); if (packs.size) out.push(block('Packages', packs.size, some(rank(packs), 14)));
      if (!files) out.push(h('p', { class: 'det-about' }, 'This repository has no files yet.'));
    }
    fill(body, out); body.scrollTop = 0;
  }
  function overall() {
    const { G } = app; let files = 0; for (let i = 0; i < G.N; i++) if (G.kind[i] === KIND.FILE) files++; const repos = G.repos.filter(r => r.kind === 'repo'), gists = G.repos.length - repos.length, tie = new Map(); for (const r of app.view.roads || []) for (const x of [r.a, r.b]) tie.set(x, (tie.get(x) || 0) + 1);
    fill(body, h('div', { class: 'det-head' }, h('img', { src: 'img/logo.svg', width: '32', height: '32', alt: '' }), h('div', null, h('strong', null, app.name), h('span', null, 'Whole map'))),
      props([['Repositories', n(repos.length)], gists ? ['Gists', n(gists)] : null, ['Files', n(files)], ['Lines', n(repos.reduce((s, r) => s + G.lines[r.root], 0))], ['Links', n(G.M)], ['Packages', `${n(G.packages.length)}, ${n(G.packages.filter(p => p.reach > 1).length)} shared`]]),
      h('p', { class: 'det-about' }, 'Click anything on the map to see what it is and what it connects to. Double-click to move in.'),
      block('Best connected repositories', null, [...tie].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([x, c]) => go(x, plural(c, 'neighbour')))),
      block('Most shared packages', null, G.packages.filter(p => p.reach > 1).sort((a, b) => b.reach - a.reach).slice(0, 8).map(p => go(p.id, `${n(p.reach)} repositories`))));
  }
  return { el, draw };
}

/* ---------- tabs under the map ---------- */
export function Tabs(app) {
  const bodies = {}, heads = {}, names = [['source', 'Source'], ['links', 'Links'], ['find', 'Find results'], ['log', 'Event log']]; let on = 'links';
  const strip = h('div', { class: 'tabs', role: 'tablist' }), area = h('div', { class: 'tab-area' }), el = h('section', { class: 'bottom', 'aria-label': 'Information' }, strip, area);
  for (const [k, t] of names) { heads[k] = h('button', { type: 'button', role: 'tab', class: 'tab', onclick: () => show(k) }, h('span', null, t)); strip.append(heads[k]); bodies[k] = h('div', { class: 'tab-body', role: 'tabpanel', 'aria-label': t, hidden: true }); area.append(bodies[k]); }
  strip.append(h('button', { type: 'button', class: 'tab-close', title: 'Hide this area', 'aria-label': 'Hide this area', onclick: () => app.togglePanel('bottom', false) }));
  function show(k) { on = k; for (const [q] of names) { heads[q].classList.toggle('on', q === k); heads[q].setAttribute('aria-selected', String(q === k)); bodies[q].hidden = q !== k; } if (k === 'source') loadSource(); if (k === 'links') { linkList.paint(); } if (k === 'find') findList.paint(); if (k === 'log') logList.paint(); }

  /* Links */
  const cols = (cls, ...c) => h('div', { class: 'grid-head ' + cls }, c.map(([t, k]) => h('button', { type: 'button', onclick: () => k && sortLinks(k) }, t)));
  let linkRows = [], sortKey = 'kind'; const linkNote = h('div', { class: 'grid-note' });
  const linkList = new VList({ label: 'Links', row: l => { const { G } = app, t = LINKS[G.ltype[l]]; const end = x => h('span', { class: 'cell', title: fullName(G, x) }, silk(iconOf(G, x)), G.kind[x] === KIND.PACKAGE ? G.name[x] : fullName(G, x)); return h('div', { class: 'grid-row links-grid', role: 'option', dbl: () => app.select(otherEnd(l), { show: true }), onclick: () => app.markLink(l) }, end(G.src[l]), h('span', { class: 'cell' }, h('i', { class: 'chip', style: `background-color:${t.color}` }), t.name), end(G.dst[l]), h('span', { class: 'cell num' }, G.lline[l] ? n(G.lline[l]) : ''), h('span', { class: 'cell soft' }, (G.lnames[l] || []).join(', '))); }, onKey: (e, at) => { if (e.key === 'Enter' && linkRows[at] !== undefined) { app.select(otherEnd(linkRows[at]), { show: true }); return true; } if (e.key === 'Move') app.markLink(linkRows[at]); return false; } });
  const otherEnd = l => { const { G, sel } = app; let x = G.src[l]; while (x >= 0) { if (x === sel) return G.dst[l]; x = G.parent[x]; } return G.src[l]; };
  bodies.links.append(cols('links-grid', ['From', 'src'], ['Link', 'kind'], ['To', 'dst'], ['Line', 'line'], ['Names brought in', '']), linkList.el, linkNote);
  function sortLinks(k) { sortKey = k; const { G } = app, f = { src: l => fullName(G, G.src[l]), dst: l => fullName(G, G.dst[l]), kind: l => G.ltype[l], line: l => G.lline[l] || 0 }[k], key = new Map(linkRows.map(l => [l, f(l)])); linkRows = linkRows.slice().sort((a, b) => { const x = key.get(a), y = key.get(b); return x < y ? -1 : x > y ? 1 : a - b; }); linkList.set(linkRows); }
  function setLinks(rows, note) { linkRows = rows.length > 40000 ? rows.slice(0, 40000) : rows; if (linkRows.length < 8000) sortLinks(sortKey); else linkList.set(linkRows); linkList.el.scrollTop = 0; fill(linkNote, note); fill(heads.links.firstChild, 'Links', rows.length ? h('em', null, n(rows.length)) : null); }

  /* Find results */
  let found = []; const findNote = h('div', { class: 'grid-note' }, 'Type in the Find box above. Try a name, sym:login for a function or class, repo:site or type:css.');
  const findList = new VList({ label: 'Find results', row: f => { const { G } = app; return h('div', { class: 'grid-row find-grid', role: 'option', onclick: () => app.select(f.i, { show: true, keep: true, line: f.line }), dbl: () => f.line && app.openSource(f.i, f.line) }, h('span', { class: 'cell' }, silk(f.sym ? 'bullet_blue' : iconOf(G, f.i)), h('b', null, f.sym || labelOf(G, f.i))), h('span', { class: 'cell' }, f.sym ? `${f.kind}, line ${f.line}` : kindOf(G, f.i)), h('span', { class: 'cell soft' }, fullName(G, f.i))); }, onKey: (e, at) => { if ((e.key === 'Move' || e.key === 'Enter') && found[at]) { app.select(found[at].i, { show: true, keep: true, line: found[at].line }); return e.key === 'Enter'; } return false; } });
  bodies.find.append(cols('find-grid', ['Name', ''], ['Kind', ''], ['Where', '']), findList.el, findNote);

  /* Event log */
  const events = [], logList = new VList({ label: 'Event log', row: e => h('div', { class: 'grid-row log-grid', role: 'option', title: e.text }, h('span', { class: 'cell' }, silk({ info: 'information', ok: 'tick', warn: 'error', bad: 'exclamation' }[e.level])), h('span', { class: 'cell num' }, e.at), h('span', { class: 'cell' }, e.text)) }); bodies.log.append(logList.el);

  /* Source */
  const srcHead = h('div', { class: 'src-head' }), code = new VList({ label: 'Source code', height: 15, row: (toks, i) => h('div', { class: 'code-row' + (i + 1 === mark ? ' mark' : '') }, h('span', { class: 'gutter' }, String(i + 1)), h('code', null, toks.map(([c, s]) => (c ? h('span', { class: 't' + c }, s) : s)))) }); let srcFor = -1, mark = 0; bodies.source.append(srcHead, code.el); code.el.classList.add('code');
  const note = t => { code.set([]); fill(srcHead, t); };
  async function loadSource(line = 0) {
    const { G, sel: i } = app; if (on !== 'source') return; if (!G || i < 0 || G.kind[i] !== KIND.FILE) { srcFor = -1; note('Pick a file on the map or in Contents to read it here.'); return; } if (srcFor === i) { if (line) jump(line); return; }
    const t = TYPE_IDS[G.type[i]], R = G.repoAt.get(G.repo[i]), path = pathOf(G, i); srcFor = i; mark = line; if (!TYPES[t].text && !/\.svg$/i.test(G.name[i])) { note(`${G.name[i]} is ${/^[aeiou]/i.test(TYPES[t].name) ? 'an' : 'a'} ${TYPES[t].name.toLowerCase()}, so there is no text to show. Use the GitHub button in Details to see it.`); return; }
    note(`Fetching ${path} from GitHub...`); try { const text = await app.readSource(R.id, path); if (srcFor !== i) return; const lines = text.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n'), st = { block: '' }, rows = lines.map((s, j) => (j < 8000 && s.length < 2000 ? colourLine(s.replace(/\t/g, '    '), t, st) : [['', s.slice(0, 2000)]])); fill(srcHead, silk(iconOf(G, i)), h('b', null, fullName(G, i)), h('span', null, `${plural(lines.length, 'line')}, ${bytes(G.size[i])}`)); code.set(rows); if (line) jump(line); else code.el.scrollTop = 0; } catch (e) { srcFor = -1; note(e.message); }
  }
  function jump(line) { mark = line; code.paint(); code.el.scrollTop = Math.max(0, (line - 5) * 15); }
  show(on);
  return { el, show, setLinks, loadSource, get on() { return on; }, forget() { srcFor = -1; }, setFind(list, text) { found = list; findList.set(list); findList.el.scrollTop = 0; fill(findNote, text); fill(heads.find.firstChild, 'Find results', list.length ? h('em', null, n(list.length)) : null); }, log(text, level = 'info') { events.push({ text, level, at: clock() }); if (events.length > 2000) events.shift(); logList.set(events.slice().reverse()); } };
}
