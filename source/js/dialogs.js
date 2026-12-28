/** Dialog boxes. */
import { h, fill, silk, n, plural, bytes, day, VList } from './dom.js';
import { KIND, title, outLinks } from '../core/unify.js';
import { mix } from './panels.js';
import { TYPES } from '../core/langs.js';
import { discover } from './github.js';
import { readAll, small } from './maker.js';

/** Opens a box and returns { el, close, done }: `done` settles with whatever close() was given. */
export function dialog(name, body, { width = 460, buttons = [], icon = '', cls = '', onEscape = true } = {}) {
  let settle; const done = new Promise(r => { settle = r; }), before = document.activeElement;
  const close = v => { if (!shade.isConnected) return; shade.remove(); document.removeEventListener('keydown', keys, true); before?.focus?.({ preventScroll: true }); settle(v); };
  const foot = h('footer', { class: 'dlg-foot' }, buttons.map(b => h('button', { type: 'button', class: 'btn' + (b.main ? ' main' : ''), disabled: b.disabled, onclick: () => (b.run ? b.run(close) : close(b.value)) }, b.text)));
  const box = h('div', { class: `dlg ${cls}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': name, style: `width:${width}px` }, h('header', { class: 'dlg-head' }, icon ? silk(icon) : null, h('h2', null, name), h('button', { type: 'button', class: 'dlg-x', 'aria-label': 'Close', onclick: () => close() })), h('div', { class: 'dlg-body' }, body), buttons.length ? foot : null), shade = h('div', { class: 'modal' }, box);
  const keys = e => { if (document.querySelector('.modal:last-of-type') !== shade) return; if (e.key === 'Escape' && onEscape) { e.preventDefault(); e.stopPropagation(); close(); } else if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'checkbox') { const m = foot.querySelector('.main:not(:disabled)'); if (m && !e.target.dataset.own) { e.preventDefault(); m.click(); } } else if (e.key === 'Tab') { const f = [...box.querySelectorAll('button:not(:disabled),input:not(:disabled),select,a[href],[tabindex="0"]')]; if (!f.length) return; const i = f.indexOf(document.activeElement); if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); } } };
  document.addEventListener('keydown', keys, true); document.getElementById('float').append(shade); (box.querySelector('[data-first]') || foot.querySelector('.main') || box.querySelector('input,button.btn') || box.querySelector('button')).focus({ preventScroll: true });
  return { el: box, foot, close, done };
}
export const tell = (name, text, icon = 'information') => dialog(name, h('div', { class: 'say' }, h('img', { src: `img/silk/${icon}.png`, width: '32', height: '32', alt: '', class: 'big-silk' }), h('div', null, [].concat(text).map(t => (t.nodeType ? t : h('p', null, t))))), { width: 420, icon, buttons: [{ text: 'OK', main: true }] }).done;
export const ask = (name, text, yes, no = 'Cancel', icon = 'help') => dialog(name, h('div', { class: 'say' }, h('img', { src: `img/silk/${icon}.png`, width: '32', height: '32', alt: '', class: 'big-silk' }), h('div', null, [].concat(text).map(t => (t.nodeType ? t : h('p', null, t))))), { width: 440, icon, buttons: [{ text: yes, main: true, value: true }, { text: no, value: false }] }).done;

const group = (name, ...kids) => h('fieldset', null, h('legend', null, name), kids);

/** Choose what goes on the map. Settles with the chosen items, or undefined. */
export function chooseSources(state, { manage }) {
  const pick = state.pick || (state.pick = new Set()), extra = state.extra || (state.extra = []), seen = state.seen || (state.seen = new Set()), gh = state.gh, pub = gh.open;
  let items = [], shown = [], allowed = 0, chosen = -1, busy = false, turn = 0, hint = '', shut = false; const tickBox = (test, on = true) => h('input', { type: 'checkbox', checked: on, onchange: e => { for (const i of items) if (test(i)) e.target.checked ? pick.add(i.id) : pick.delete(i.id); draw(); } });
  const note = h('div', { class: 'grid-note', role: 'status' }), filter = h('input', { type: 'text', placeholder: 'Type to filter the list', 'aria-label': 'Filter the list', oninput: () => draw() }), forks = tickBox(i => i.meta.fork), old = tickBox(i => i.meta.archived), priv = tickBox(i => i.kind === 'repo' && i.meta.private);
  const list = new VList({ label: 'Repositories and gists', height: matchMedia('(pointer: coarse)').matches ? 28 : 19, row: it => h('div', { class: 'grid-row src-grid', role: 'option', onclick: e => { if (e.target.tagName !== 'INPUT') flip(it); } }, h('span', { class: 'cell' }, h('input', { type: 'checkbox', checked: pick.has(it.id), 'aria-label': `Include ${it.kind === 'gist' ? it.meta.title : it.id}`, onchange: () => flip(it) }), silk(it.meta.private ? 'lock' : it.kind === 'gist' ? 'note' : it.meta.fork ? 'arrow_divide' : 'database'), it.kind === 'gist' ? it.meta.title : it.id), h('span', { class: 'cell' }, it.kind === 'gist' ? (it.meta.private ? 'Secret gist' : 'Gist') : [it.meta.private ? 'Private' : 'Public', it.meta.fork ? ', fork' : '', it.meta.archived ? ', archived' : '']), h('span', { class: 'cell' }, it.kind === 'gist' ? plural(it.meta.files, 'file') : it.meta.language), h('span', { class: 'cell num' }, it.kind === 'gist' ? '' : bytes(it.meta.kb * 1024)), h('span', { class: 'cell' }, day(it.meta.pushed))), onKey: (e, at) => { if (e.key === ' ' && shown[at]) { flip(shown[at]); return true; } return false; } });
  const flip = it => { if (pick.has(it.id)) pick.delete(it.id); else pick.add(it.id); draw(); };
  const secret = h('input', { type: 'checkbox', checked: !!state.secretGists, disabled: pub, onchange: () => permit() }), count = h('span', { class: 'n' });
  const more = h('input', { type: 'text', placeholder: 'account, owner/repo or gist link', 'aria-label': 'Another account, repository or gist', 'data-own': '1', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); addMore(); } } }), addMore = () => { const v = more.value.trim(); if (!v) return; if (!extra.includes(v)) extra.push(v); more.value = ''; load(); };
  const all = on => { for (const i of shown) on ? pick.add(i.id) : pick.delete(i.id); draw(); };
  const choose = async () => { if (await manage()) return gh.app ? again() : load(); }, bar = h('div', { class: 'src-bar', role: 'status', hidden: true }, silk('lock'), h('span', null, h('b', null, 'No private repositories here yet.'), ' GitHub shows Trunkline only the ones you choose there.'), h('button', { type: 'button', class: 'btn', onclick: choose }, 'Choose them now'));
  const body = [h('div', { class: 'src-top' }, h('span', { class: 'nowrap' }, silk('user'), ' ', h('b', null, state.session.user.login), pub ? ', public work only' : ', signed in'), filter), bar, h('div', { class: 'src-list' }, h('div', { class: 'grid-head src-grid' }, ['Name', 'Kind', 'Language', 'Size', 'Last push'].map(t => h('span', null, t))), list.el), note,
    h('div', { class: 'src-opts' }, group('Private work', h('label', null, priv, silk('lock'), 'Private repositories', count), h('label', null, secret, silk('lock'), 'Secret gists'), pub ? h('p', null, 'These need you to sign in. The start page shows how.') : h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn', onclick: choose }, silk('key'), gh.app ? 'Choose on GitHub...' : 'Which ones?'))), group('Show', h('label', null, forks, 'Forks'), h('label', null, old, 'Archived'), h('div', { class: 'row' }, h('button', { type: 'button', class: 'link', onclick: () => all(true) }, 'Tick all'), h('button', { type: 'button', class: 'link', onclick: () => all(false) }, 'Tick none'))), group('Add something else', h('div', { class: 'row' }, more, h('button', { type: 'button', class: 'btn', onclick: addMore }, 'Add')), h('p', null, 'Public work of a friend or an organisation, or any gist you have the address of.')))];
  const d = dialog('New map', body, { width: 720, icon: 'map_add', cls: 'sources', buttons: [{ text: 'Make map', main: true, disabled: true, run: c => c(items.filter(i => pick.has(i.id))) }, { text: 'Cancel' }] }), go = d.foot.querySelector('.main');
  function draw() {
    const q = filter.value.trim().toLowerCase(); shown = items.filter(i => !q || (i.id + ' ' + (i.meta.title || '') + ' ' + i.meta.language).toLowerCase().includes(q)); const c = items.filter(i => pick.has(i.id)), kb = c.reduce((s, i) => s + (i.meta.kb || 0), 0); list.set(shown, list.sel); go.disabled = busy || !c.length; priv.disabled = pub || !allowed; fill(count, pub || busy ? '' : allowed ? n(allowed) : 'none'); if (!busy) bar.hidden = !gh.app || chosen !== 0;
    if (!busy) fill(note, state.problem ? h('span', { class: 'bad' }, state.problem) : [`${n(c.length)} of ${n(items.length)} chosen, about ${bytes(kb * 1024)} on GitHub.`, small() && kb > 4e5 ? ' That is a lot for a phone. A computer will manage it better.' : '', pub && gh.rate && c.filter(i => i.kind === 'repo').length > gh.rate.left - 2 ? ` Without signing in GitHub allows about ${n(Math.max(0, gh.rate.left - 2))} more repositories this hour.` : hint ? ` ${hint}` : '']);
  }
  async function load(quiet = false) {
    const mine = ++turn; if (!quiet) { busy = true; go.disabled = true; fill(note, 'Asking GitHub for the list...'); }
    try {
      const r = await discover(gh, state.session.user.login, { extra, secretGists: !!state.secretGists }); if (mine !== turn) return; items = r.items; allowed = r.allowed; chosen = r.chosen; hint = ''; state.problem = r.problems.join(' '); state.gone = false;
      if (state.secretGists && !items.some(i => i.kind === 'gist' && i.meta.private)) hint = 'GitHub did not list any secret gists. Paste the address of one under Add something else to add it.'; else if (!pub && !allowed && chosen) hint = gh.app ? 'None of the repositories you chose on GitHub is private.' : 'This token shows no private repositories. Press Which ones? to change that.';
      for (const i of items) if (!seen.has(i.id)) { seen.add(i.id); if (i.mine && (!i.meta.fork || forks.checked) && (!i.meta.archived || old.checked)) pick.add(i.id); }
    } catch (e) { if (mine !== turn || (quiet && e.status !== 401)) return; state.problem = e.message; if ((state.gone = e.status === 401)) return d.close(); } busy = false; draw(); state.onRate?.(gh.rate);
  }
  const mark = () => chosen + ' ' + items.filter(i => i.meta.private).map(i => i.id).join();
  /** GitHub can need a moment to pass on what somebody has just chosen, so this asks a few times. */
  async function settle(ok) { for (const ms of [1200, 3500]) { if (ok() || shut) return; const at = turn; await new Promise(r => setTimeout(r, ms)); if (shut || at !== turn) return; await load(true); } }
  /** Looks again after a visit to GitHub. True when something about the private repositories has changed. */
  async function again(quiet = false) { const was = mark(); await load(quiet); await settle(() => mark() !== was); return mark() !== was; }
  async function permit() {
    if (secret.checked && !(await ask('Include secret gists?', ['Trunkline will list the secret gists GitHub shows it and read the ones you tick.', 'They are read in this browser and kept nowhere else. A saved map leaves them out unless you say otherwise.'], 'Include them', 'Keep them out', 'lock'))) { secret.checked = false; return; }
    state.secretGists = secret.checked; if (!secret.checked) for (const i of items) if (i.kind === 'gist' && i.meta.private) { pick.delete(i.id); seen.delete(i.id); } load();
  }
  state.look = again; d.done.then(() => { shut = true; state.look = null; }); load().then(() => { if (gh.app) settle(() => chosen !== 0); }); return d.done;
}

let reading = null;
/** Stops a map that is being made, for instance when somebody signs out in another tab. */
export const stopReading = () => reading?.abort();
/** Reads everything and shows how it is going. Settles with { shards, rate } or undefined when cancelled. */
export function makeMap(gh, items, { had, log = () => { }, busy = () => { } } = {}) {
  const nameOf = i => (i.kind === 'gist' ? i.meta.title : i.id), rows = items.map(i => ({ id: i.id, name: nameOf(i), state: 'wait', text: 'Waiting' })), by = new Map(rows.map(r => [r.id, r])), shards = []; let done = 0, problems = 0, ended = false, rate = null; const stop = reading = new AbortController();
  const list = new VList({ label: 'Progress', height: 19, row: r => h('div', { class: 'grid-row prog-grid', role: 'option' }, h('span', { class: 'cell' }, silk({ wait: 'bullet_white', run: 'bullet_go', ok: 'tick', bad: 'exclamation' }[r.state]), r.name), h('span', { class: 'cell' }, r.text)) });
  const blocks = h('div', { class: 'blocks', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100' }, h('i')), line = h('p', { role: 'status' }, 'Starting...');
  const d = dialog('Reading your code', [line, blocks, h('div', { class: 'prog-list' }, list.el)], { width: 520, icon: 'arrow_refresh', cls: 'progress', onEscape: false, buttons: [{ text: 'Cancel', run: c => { stop.abort(); c(); } }] }); list.set(rows);
  const tick = () => { const p = Math.round(done / items.length * 100); blocks.firstChild.style.width = p + '%'; blocks.setAttribute('aria-valuenow', String(p)); fill(line, `${n(done)} of ${plural(items.length, 'item')} read`); busy('Reading from GitHub', `${n(done)} of ${n(items.length)}`); list.paint(); };
  (async () => {
    let fatal = ''; try {
      ({ rate } = await readAll(gh, items, { had, signal: stop.signal, on: m => {
        const r = by.get(m.id); if (m.t === 'begin') { r.state = 'run'; r.text = 'Downloading and reading'; list.reveal(rows.indexOf(r)); } else if (m.t === 'read') { r.text = m.read < 0 ? 'Finding links' : `${n(m.read)} of ${plural(m.of, 'file')} read`; list.paint(); return; } else if (m.t === 'wait') { r.text = m.wait ? 'GitHub asked for a short pause' : 'Reading again'; list.paint(); return; }
        else if (m.t === 'shard') { shards.push(m.shard); done++; r.state = 'ok'; r.text = `${plural(m.shard.files.length, 'file')}${m.cached ? ', unchanged since last time' : ''}${m.unread ? `, ${n(m.unread)} drawn but not read` : ''}`; log(`${r.name}: ${r.text}${m.unread ? (gh.open ? '. Signed in, more of it can be read.' : '. This repository holds more text than this browser can read at once.') : ''}`, 'info'); }
        else if (m.t === 'problem') { done++; problems++; r.state = 'bad'; r.text = m.message; log(`${r.name}: ${m.message}`, 'bad'); } else if (m.t === 'halt') { fatal = m.message; ended ||= m.status === 401; } tick();
      } }));
    } catch (e) { if (!stop.signal.aborted) fatal = e.message; }
    busy(); if (stop.signal.aborted) return; const out = { shards, rate, ended }; if (!problems && !fatal) return d.close(out); blocks.firstChild.style.width = '100%'; fill(line, fatal || `${plural(problems, 'item')} could not be read. The rest can still be mapped.`); fill(d.foot, shards.length ? h('button', { type: 'button', class: 'btn main', onclick: () => d.close(out) }, problems || fatal ? `Show the other ${n(shards.length)}` : 'Show the map') : null, h('button', { type: 'button', class: 'btn', onclick: () => d.close(ended ? { shards: [], rate, ended } : undefined) }, 'Close'));
  })(); return d.done;
}

/** Figures for every repository, sortable. */
export function report(app) {
  const { G } = app, tie = new Map(); for (const r of app.view.roads) { for (const [x, y] of [[r.a, r.b], [r.b, r.a]]) { const t = tie.get(x) || tie.set(x, { links: 0, with: new Set() }).get(x); t.links += r.n; t.with.add(y); } } const pk = new Map(); for (let l = 0; l < G.M; l++) if (G.kind[G.dst[l]] === KIND.PACKAGE) { const r = G.repo[G.src[l]]; (pk.get(r) || pk.set(r, new Set()).get(r)).add(G.dst[l]); }
  let rows = G.repos.map(R => ({ R, name: title(R), files: R.shard.files.length, lines: G.lines[R.root], size: G.size[R.root], main: TYPES[mix(G, R.root)[0]?.[0]]?.name || '', near: tie.get(R.root)?.with.size || 0, links: tie.get(R.root)?.links || 0, packs: pk.get(R.root)?.size || 0, pushed: R.meta.pushed || '' })), key = 'links', down = true;
  const cols = [['name', 'Repository'], ['files', 'Files'], ['lines', 'Lines'], ['size', 'Size'], ['main', 'Mostly'], ['packs', 'Packages'], ['near', 'Neighbours'], ['links', 'Links out'], ['pushed', 'Last push']]; const list = new VList({ label: 'Repositories', row: r => h('div', { class: 'grid-row rep-grid', role: 'option', dbl: () => { d.close(); app.select(r.R.root, { show: true }); } }, h('span', { class: 'cell' }, silk(r.R.meta.private ? 'lock' : r.R.kind === 'gist' ? 'note' : 'database'), r.name), ...[n(r.files), n(r.lines), bytes(r.size)].map(v => h('span', { class: 'cell num' }, v)), h('span', { class: 'cell' }, r.main), ...[r.packs, r.near, r.links].map(v => h('span', { class: 'cell num' }, n(v))), h('span', { class: 'cell' }, day(r.pushed))) });
  const heads = h('div', { class: 'grid-head rep-grid' }); const sort = k => { if (k) { down = key === k ? !down : k !== 'name' && k !== 'main'; key = k; } rows = rows.sort((a, b) => (a[key] < b[key] ? -1 : a[key] > b[key] ? 1 : a.name.localeCompare(b.name)) * (down ? -1 : 1)); list.set(rows); fill(heads, cols.map(([c, t]) => h('button', { type: 'button', class: c === key ? (down ? 'down' : 'up') : '', onclick: () => sort(c) }, t))); }; sort();
  const lonely = rows.filter(r => !r.near).length, big = G.packages.reduce((m, p) => (p.reach > (m?.reach || 1) ? p : m), null); let top = -1, most = 1; for (let i = 0; i < G.N; i++) if (G.kind[i] === KIND.FILE) { const c = G.inAt[i + 1] - G.inAt[i]; if (c > most) { most = c; top = i; } }
  const d = dialog('Account report', [h('ul', { class: 'facts' }, h('li', null, `${plural(rows.length - lonely, 'repository', 'repositories')} connected to at least one other, ${n(lonely)} standing alone.`), big ? h('li', null, `The most shared package is ${G.name[big.id]}, used by ${n(big.reach)} repositories.`) : null, top >= 0 ? h('li', null, `The most used file is ${G.name[top]} in ${title(G.repoAt.get(G.repo[top]))}, used by ${n(most)} others.`) : null), h('div', { class: 'rep-list' }, heads, list.el), h('div', { class: 'grid-note' }, 'Click a heading to sort. Double-click a row to go there.')], { width: 860, icon: 'report', cls: 'report', buttons: [{ text: 'Save as CSV', run: () => app.csv(cols, rows) }, { text: 'Close', main: true }] }); return d.done;
}
export { outLinks };
