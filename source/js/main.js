/** Start-up, and the jobs that join the start page, GitHub and the working window. */
import { h, $, plural, VERSION } from './dom.js';
import { Desk } from './desk.js';
import { Site, guide, privacy } from './site.js';
import { dialog, tell, ask, chooseSources, makeMap, report, stopReading } from './dialogs.js';
import { GitHub, discover, readToken, tokenPage } from './github.js';
import { cancel, collect, drop, isOurs, openLogin, service } from './login.js';
import sample from '../data/sample.json';
import { unify, fullName, KIND } from '../core/unify.js';
import { layout } from '../core/layout.js';
import { LINKS } from '../core/langs.js';
import { MapView } from './map/view.js';

const FORMAT = 'trunkline-map', fresh = () => ({ pick: null, extra: null, seen: null, problem: '' });
// The token lives in `state.gh` and nowhere else: not in the address, not in storage, not on the page. Closing or reloading the page drops it.
const state = { session: null, rate: null, gh: new GitHub(), ...fresh() }, made = new Map(); let desk = null, site = null, login = null, choosing = null;
const site$ = $('site'), desk$ = $('desk');

// A page that hosts this copy can take over saving, for places where a page may not start a download itself.
function download(blob, name) { if (window.trunklineSave) return window.trunklineSave(blob, name); const a = h('a', { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
function setSession(s) { state.session = s; desk?.session(s && { ...s, rate: state.rate }); site?.session(s); }
state.onRate = r => { if (!r) return; state.rate = r; if (state.session) desk?.session({ ...state.session, rate: r }); };

/** Starts over. Loading the page afresh is the one sure way to leave nothing of the last person in it. */
function leave(note = '') { stopReading(); state.gh = new GitHub(); document.documentElement.style.visibility = 'hidden'; try { location.hash = note; } catch { } location.reload(); return new Promise(() => { }); }
// Browsers can bring a page back as it was when someone presses Back. Nobody's token or code may come back with it.
window.addEventListener('pagehide', () => { state.gh = new GitHub(); document.documentElement.style.visibility = 'hidden'; });
window.addEventListener('pageshow', e => { if (e.persisted) location.reload(); else document.documentElement.style.visibility = ''; });
/** Tells the page outside that something was done, for the visit counter. It knows five words, and no name or number ever goes with them. */
const did = what => window.parent.postMessage({ did: what }, '*');
function show(which) { site$.hidden = which !== 'site'; desk$.hidden = which !== 'desk'; document.body.className = which; if (which === 'desk') { desk.size(); desk.view.fit(false); $('map')?.focus({ preventScroll: true }); } else { site.go('home'); } }

const hooks = {
  canMake: () => !!state.session, signedIn: () => !!state.session && state.session.how !== 'public', download, home: () => show('site'),
  async newMap() {
    if (!state.session) { show('site'); return; }
    const items = await chooseSources(state, { manage: () => hooks.manage() }); if (state.gone) return ended(); if (items?.length) await run(items);
  },
  /** Which private repositories may be read is settled on GitHub's own page, for a sign-in and for tokens of both kinds. */
  async manage() {
    if (state.gh.app) {
      if (!login) return false; const at = Date.now(), page = `${login.choose}?state=choose`, open = window.open(page, '_blank'), text = [open ? 'GitHub has opened in another window. It asks which repositories Trunkline may read.' : 'GitHub asks which repositories Trunkline may read.', 'Pick All repositories, or Only select repositories to choose them one by one. Then press the green button, or Save if you have done this before.', open ? 'Come back here when you are done, and the list fills in by itself.' : link(page, 'Open GitHub')];
      // After a change to an earlier choice GitHub may keep people on its own page, so coming back to this one is what counts.
      let looking = false; const back = async () => { if (document.hidden || looking || Date.now() - at < 1500) return; looking = true; if (await state.look?.(true)) choosing?.close(false); looking = false; };
      choosing = dialog('Choose private repositories', h('div', { class: 'say' }, h('img', { src: 'img/silk/lock.png', width: '32', height: '32', alt: '', class: 'big-silk' }), h('div', null, text.map(t => (t.nodeType ? t : h('p', null, t))))), { width: 440, icon: 'key', buttons: [{ text: 'Look again', main: true, value: true }, { text: 'Close', value: false }] }); document.addEventListener('visibilitychange', back); window.addEventListener('focus', back); const again = await choosing.done; choosing = null; document.removeEventListener('visibilitychange', back); window.removeEventListener('focus', back); return again;
    }
    const { gh } = state, page = gh.fine ? 'https://github.com/settings/personal-access-tokens' : 'https://github.com/settings/tokens';
    return ask('Choose private repositories', gh.fine ? ['GitHub keeps the list of repositories your token may read. To change it, open your tokens, click the Trunkline one, then set Repository access and save.', link(page, 'Open my tokens on GitHub'), 'The token itself stays the same, so you do not have to paste it again. For repositories of an organisation, make a second token and pick the organisation as its Resource owner.']
      : ['This older kind of token reads private repositories only when its repo box is ticked, and that box also lets it change them.', link(tokenPage(), 'Make a read-only token instead'), 'Then sign out here and paste the new one.'], 'I changed it, look again', 'Close', 'key');
  },
  async refresh() {
    if (!desk.shards.length || !state.session) return; const now = new Map(); desk.busy('Refreshing', 'Asking GitHub what changed');
    try { const r = await discover(state.gh, state.session.user.login, { extra: state.extra || [] }); for (const i of r.items) now.set(i.id, i); } catch (e) { desk.busy(); return e.status === 401 ? ended() : tell('Refresh', e.message, 'exclamation'); }
    desk.busy(); await run(desk.shards.map(s => now.get(s.id) || { kind: s.kind, id: s.id, meta: { ...s.meta, pushed: '' } }));
  },
  async signOut() { const { gh, session } = state; if (session?.how !== 'github') return leave(session?.how === 'token' ? 'out' : ''); stopReading(); document.documentElement.style.visibility = 'hidden'; return leave(await cancel(gh.key) ? 'bye' : 'byebye'); },
  /** The GitHub button: opens the small window. What comes back arrives in `hear`, below. */
  login() { if (!openLogin()) throw new Error('Your browser did not open the window. Allow pop-ups for this page, then press the button again.'); },
  /** Signs in with a pasted token. The box is emptied by the page before this runs. */
  async signIn(text) {
    const { token } = readToken(text), gh = new GitHub(token), { user, scopes } = await gh.me(), wide = scopes.filter(s => !['gist', 'read:user', 'user:email', 'read:org'].includes(s)); Object.assign(state, fresh(), { gh, rate: gh.rate }); setSession({ user, how: 'token', fine: gh.fine }); did('token');
    if (wide.length) await tell('This token can do more than read', [`GitHub says it can also change things: ${wide.join(', ')}. Trunkline only ever reads, but a read-only token is the safer one to paste anywhere.`, link(tokenPage(), 'Make a read-only token')], 'error');
    await hooks.newMap();
  },
  /** Public work of any account, straight from GitHub, without signing in. */
  async look(name) {
    const login = String(name).trim().replace(/^@|^https?:\/\/(www\.)?github\.com\//i, '').replace(/[/?#].*$/, ''); if (!/^[a-z\d](?:[a-z\d-]{0,38})$/i.test(login)) throw new Error('Type a GitHub account name, such as octocat.');
    const gh = new GitHub(), u = await gh.json(`/users/${login}`, `The account ${login}`); Object.assign(state, fresh(), { gh, rate: gh.rate }); setSession({ user: { id: u.id, login: u.login, name: u.name || '', avatar: u.avatar_url || '' }, how: 'public' }); did('public'); await hooks.newMap();
  },
  openFile() { const f = h('input', { type: 'file', accept: '.json,.trunkline', onchange: async () => { const file = f.files[0]; if (!file) return; try { const j = JSON.parse(await file.text()); if (j.format !== FORMAT || !Array.isArray(j.shards)) throw new Error('This file is not a Trunkline map.'); open(j.shards, j.name || file.name.replace(/\.(json|trunkline)$/, '')); } catch (e) { tell('Open a saved map', e instanceof SyntaxError ? 'This file is not a Trunkline map.' : e.message, 'exclamation'); } } }); f.click(); },
  async saveFile() {
    const hidden = desk.shards.filter(s => s.meta.private); let keep = true; if (hidden.length) { const a = await dialog('Save this map', h('div', { class: 'say' }, h('img', { src: 'img/silk/lock.png', width: '32', height: '32', alt: '', class: 'big-silk' }), h('div', null, h('p', null, `This map holds ${plural(hidden.length, 'private item')}. A saved map lists file names, function names and links, but no code.`), h('p', null, 'Anyone you give the file to can read those names.'))), { width: 440, icon: 'disk', buttons: [{ text: 'Leave private items out', main: true, value: 'out' }, { text: 'Save everything', value: 'all' }, { text: 'Cancel' }] }).done; if (!a) return; keep = a === 'all'; }
    download(new Blob([JSON.stringify({ format: FORMAT, version: 1, name: desk.name, saved: new Date().toISOString(), shards: desk.shards.filter(s => keep || !s.meta.private).map(({ about, ...s }) => s) })], { type: 'application/json' }), `${desk.name.replace(/[^\w.-]+/g, '-')}.trunkline.json`); desk.say('Map saved');
  },
  graphml() { const { G } = desk, x = s => String(s).replace(/[<>&"']/g, c => `&#${c.charCodeAt(0)};`).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, ''), kinds = ['repository', 'gist', 'folder', 'file', 'package'], o = ['<?xml version="1.0" encoding="UTF-8"?>\n<graphml xmlns="http://graphml.graphdrawing.org/xmlns"><key id="name" for="node" attr.name="name" attr.type="string"/><key id="kind" for="node" attr.name="kind" attr.type="string"/><key id="link" for="edge" attr.name="link" attr.type="string"/><graph edgedefault="directed">']; for (let i = 0; i < G.N; i++) o.push(`<node id="n${i}"><data key="name">${x(fullName(G, i))}</data><data key="kind">${kinds[G.kind[i]]}</data></node>`); for (let i = 0; i < G.N; i++) if (G.parent[i] >= 0) o.push(`<edge source="n${G.parent[i]}" target="n${i}"><data key="link">contains</data></edge>`); for (let l = 0; l < G.M; l++) o.push(`<edge source="n${G.src[l]}" target="n${G.dst[l]}"><data key="link">${LINKS[G.ltype[l]].id}</data></edge>`); o.push('</graph></graphml>'); download(new Blob([o.join('\n')], { type: 'application/xml' }), `${desk.name.replace(/[^\w.-]+/g, '-')}.graphml`); },
  demo: () => drawDemo(), report: () => report(desk), privacy: () => dialog('Privacy', h('div', { class: 'doc' }, privacy()), { width: 640, icon: 'lock', cls: 'tall', buttons: [{ text: 'Close', main: true }] }),
  guide: () => dialog('User guide', h('div', { class: 'doc' }, guide()), { width: 640, icon: 'help', cls: 'tall', buttons: [{ text: 'Close', main: true }] }), keys: () => dialog('Keyboard shortcuts', h('div', { class: 'doc' }, guide().slice(-2)), { width: 420, icon: 'keyboard', buttons: [{ text: 'Close', main: true }] }),
  about: () => dialog('About Trunkline', h('div', { class: 'about' }, h('img', { src: 'img/logo.svg', width: '64', height: '64', alt: '' }), h('strong', null, 'Trunkline'), h('p', null, VERSION), h('p', null, 'A road atlas for everything in your GitHub account.'), h('p', { class: 'small' }, 'Silk icons by Mark James, Creative Commons Attribution 2.5. Not made by or connected with GitHub.')), { width: 340, icon: 'information', buttons: [{ text: 'OK', main: true }] }),
  async source(id, path) { const r = desk.shards.find(q => q.id === id), gh = state.gh; if (r?.meta.private && r.kind !== 'gist' && gh.open) throw new Error('This file is private. Sign in to read it from GitHub.'); const t = await gh.text(r, path); state.onRate(gh.rate); return t; },
};

function open(shards, name) { desk.open(shards, name); show('desk'); }
const ended = () => leave(state.gh.app ? 'over' : 'ended');
async function run(items) {
  const { gh, session } = state; show('desk'); const r = await makeMap(gh, items, { had: made, log: desk.tabs.log, busy: desk.busy }); if (gh !== state.gh) return; if (r?.rate) state.onRate(r.rate);
  if (r?.ended && !r.shards.length) return ended(); if (!r) { if (!desk.shards.length) show('site'); return; }
  made.clear(); for (const s of r.shards) made.set(s.id, s); open(r.shards, session.user.login); did('map');
}

/** The picture on the start page is the real map code drawing the sample. */
function drawDemo() {
  const c = $('demo'); if (!c || site$.hidden) return; try { const j = sample, G = unify(j.shards), L = layout(G), icons = new Map(), v = new MapView(c, { icon: q => { let im = icons.get(q); if (!im) { im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => v.touch(); im.src = `img/silk/${q}.png`; icons.set(q, im); } return im.complete && im.naturalWidth ? im : null; } }); v.resize(c.clientWidth || 598, c.clientHeight || 330, Math.min(2, window.devicePixelRatio || 1)); v.setGraph(G, L); const big = G.repos.reduce((a, r) => (L.r[r.root] > L.r[a.root] ? r : a)); const w = v.fitScale(); v.go(L.x[big.root] * 0.35, L.y[big.root] * 0.35, w * 1.75, false); const shot = c.closest('.shot'); shot.querySelector('.shot-bar span').textContent = `Sample map: ${j.name}`; } catch { c.closest('.shot')?.remove(); }
}

async function start() {
  desk = Desk(desk$, hooks); desk.csv = (cols, rows) => download(new Blob(['\ufeff' + [cols.map(c => c[1]), ...rows.map(r => cols.map(c => r[c[0]]))].map(l => l.map(v => { const s = String(v); return /[",\n]|^[=+@-]/.test(s) ? `"${(/^[=+@-]/.test(s) ? "'" : '') + s.replace(/"/g, '""')}"` : s; }).join(',')).join('\r\n')], { type: 'text/csv' }), `${desk.name}-report.csv`);
  site = Site(site$, { ...hooks, sample: () => { open(sample.shards, sample.name); did('sample'); }, ride: () => { open(sample.shards, sample.name); did('sample'); desk.drive(); }, hasMap: () => !!desk.shards.length, toMap: () => show('desk') });
  const note = location.hash.slice(1); if (note) try { history.replaceState(null, '', location.pathname); } catch { }
  setSession(null); show('site'); if (NOTES[note]) tell(...NOTES[note]);
  // The page outside passes on what the sign-in window says. It may also ask for the privacy page, which its question about visits points to, and hears when that page is closed, so that it can ask again.
  window.addEventListener('message', e => { if (e.source !== window.parent) return; if (e.data?.signIn) hear(e.data.signIn); else if (e.data?.show === 'privacy' && !document.querySelector('.dlg[aria-label="Privacy"]')) hooks.privacy().done.then(() => window.parent.postMessage({ shut: 'privacy' }, '*')); });
  login = await service(); if (login) site.canLogin();
}
/** The small sign-in window has finished. Every open Trunkline page hears it, and only the one that started it answers. */
async function hear({ id, tab, ticket, trouble, chosen }) {
  const got = () => window.parent.postMessage({ heard: id }, '*');
  if (chosen) { if (state.gh.app) { got(); if (choosing) choosing.close(true); else state.look?.(true); } return; }
  if (!isOurs(tab)) return; got(); if (trouble) { drop(tab); return site.say(trouble === 'cancelled' ? 'You pressed Cancel on GitHub, so nothing was shared.' : 'GitHub did not finish the sign-in. Press the button to try again.'); }
  try {
    site.say('Signing in...', false); const gh = new GitHub(await collect(tab, ticket)), { user } = await gh.me(); stopReading(); document.querySelectorAll('.modal').forEach(m => m.remove()); Object.assign(state, fresh(), { gh, rate: gh.rate }); setSession({ user, how: 'github' }); did('github'); await hooks.newMap();
  } catch (e) { site.say(e.message); }
}
const link = (href, text) => h('p', null, h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, text));
const NOTES = {
  out: ['Signed out', ['Trunkline has forgotten your token and your map.', 'The token itself still works until the day you set for it. To end it now, delete it on GitHub.', link('https://github.com/settings/personal-access-tokens', 'Open my tokens on GitHub')]],
  bye: ['Signed out', ['Trunkline has forgotten your sign-in and your map, and GitHub has cancelled the sign-in.']],
  byebye: ['Signed out', ['Trunkline has forgotten your sign-in and your map.', 'GitHub could not be told just now, so the sign-in ends by itself within 8 hours. To end it now, press Revoke beside Trunkline on GitHub.', link('https://github.com/settings/apps/authorizations', 'Open my authorised GitHub Apps')]],
  over: ['Signed out', ['Your sign-in has ended. It lasts 8 hours, or until you take it back on GitHub. Sign in again to carry on.']],
  ended: ['Signed out', ['GitHub no longer accepts that token. It may have run out or been deleted. Make a new one to carry on.']],
};
// The page outside loads visit counters, and scripts there could look into this one, so Trunkline only runs inside the sealed frame that index.html gives it.
if (self.origin !== 'null') location.replace('../');
else start().catch(e => { console.error(e); document.body.prepend(h('p', { class: 'crash' }, 'Trunkline could not start: ' + e.message)); });
/* global __TEST__ */ if (__TEST__) window.trunkline = { get desk() { return desk; }, state };
