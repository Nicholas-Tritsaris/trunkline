/** The working window: menus, toolbar, display, map and docked panels, and everything they do. */
import { h, fill, silk, tool, n, plural, bytes, store, debounce, VERSION } from './dom.js';
import { KIND, ECO, unify, children, pathOf, fullName, title, linksUnder, trace, route, inLinks } from '../core/unify.js';
import { layout } from '../core/layout.js';
import { LINKS, TYPES, TYPE_IDS } from '../core/langs.js';
import { MapView, focusOf } from './map/view.js';
import { PAPERS } from './map/papers.js';
import { Contents, Legend, Details, Tabs, iconOf, kindOf, labelOf, webAddress } from './panels.js';
import { canDrive, testDrive } from './drive/sim.js';

export function Desk(root, hooks) {
  const app = { G: null, L: null, sel: -1, name: 'Untitled map', shards: [], hist: [], at: -1, texts: null };
  const set = Object.assign({ paper: 'atlas', left: 236, right: 262, bottom: 196, show: { left: true, right: true, bottom: true }, labels: true }, store('desk') || {}); const keep = () => store('desk', set);
  const icons = new Map(); const icon = nm => { let im = icons.get(nm); if (!im) { im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => app.view.touch(); im.src = `img/silk/${nm}.png`; icons.set(nm, im); } return im.complete && im.naturalWidth ? im : null; };

  /* ---------- parts ---------- */
  const canvas = h('canvas', { id: 'map', tabindex: '0', role: 'application', 'aria-label': 'Map. Drag to move, scroll to zoom, arrow keys to pan, plus and minus to zoom.' });
  const view = app.view = new MapView(canvas, { icon, onView: moved });
  const tip = h('div', { class: 'tip', hidden: true }), balloon = h('div', { class: 'balloon', hidden: true, role: 'status' });
  const mapBox = h('div', { class: 'map-box' }, canvas, balloon, tip);
  const contents = app.contents = Contents(app), legend = Legend(app), details = Details(app), tabs = app.tabs = Tabs(app);
  const lcd1 = h('div', { class: 'lcd-1' }), lcd2 = h('div', { class: 'lcd-2' }), lcd = h('div', { class: 'lcd', role: 'status' }, lcd1, lcd2);
  const cells = { msg: h('span', { class: 'cell-msg' }), scale: h('span', null), nodes: h('span', null), rate: h('span', null), lamp: h('span', { class: 'lamp-cell' }), ver: h('span', { class: 'ver-cell' }, VERSION) };

  /* ---------- menus ---------- */
  const mark = (on, radio) => (on ? (radio ? 'bullet_black' : 'tick') : '');
  const has = () => app.sel >= 0;
  const MENUS = {
    File: () => [['New map...', 'map_add', 'Ctrl+M', () => hooks.newMap(), hooks.canMake()], ['Refresh from GitHub', 'arrow_refresh', '', () => hooks.refresh(), hooks.canMake() && !!app.G], null, ['Open a saved map...', 'folder_page_white', 'Ctrl+O', () => hooks.openFile()], ['Save this map...', 'disk', 'Ctrl+S', () => hooks.saveFile(), !!app.G], null, ['Save a picture of the map', 'picture_save', '', () => app.picture(), !!app.G], ['Export links as GraphML', 'table_go', '', () => hooks.graphml(), !!app.G], null, ['Start page', 'house', '', () => hooks.home()], ['Sign out', 'door_out', '', () => hooks.signOut(), hooks.signedIn()]],
    Edit: () => [['Find...', 'find', 'Ctrl+F', () => find.focus()], ['Copy path', 'page_copy', 'Ctrl+C', () => copyPath(), has()], null, ['Clear selection', '', 'Esc', () => app.clear(), has() || !!view.focus]],
    View: () => [['Zoom in', 'zoom_in', '+', () => view.zoomBy(1.6, undefined, undefined, true)], ['Zoom out', 'zoom_out', '-', () => view.zoomBy(1 / 1.6, undefined, undefined, true)], ['Whole map', 'arrow_out', 'Home', () => view.fit()], ['Zoom to selection', 'zoom', 'Enter', () => app.zoomTo(app.sel), has()], null, ...Object.values(PAPERS).map(p => [p.name, mark(set.paper === p.id, true), '', () => app.paper(p.id)]), null, ['Labels', mark(view.labels), 'L', () => app.labels()], null, ['Contents and legend', mark(set.show.left), '', () => app.togglePanel('left')], ['Details and locator', mark(set.show.right), '', () => app.togglePanel('right')], ['Source, links and log', mark(set.show.bottom), '', () => app.togglePanel('bottom')]],
    Map: () => [['Back', 'arrow_left', 'Alt+Left', () => app.step(-1), app.at > 0], ['Forward', 'arrow_right', 'Alt+Right', () => app.step(1), app.at < app.hist.length - 1], null, ['Show all repositories', 'database', '', () => app.showAll(true), view.off.size > 0], ['Show only this repository', 'database_lightning', '', () => app.showOnly(), has() && app.G.kind[app.sel] !== KIND.PACKAGE], null, ['Open on GitHub', 'world_go', '', () => openWeb(), has() && !!webAddress(app, app.sel)]],
    Tools: () => [['Trace what this uses', 'chart_organisation', 'T', () => app.trace(app.sel, 'out'), has()], ['Trace what uses this', 'chart_organisation', 'Shift+T', () => app.trace(app.sel, 'in'), has()], ['Find a route from here...', 'connect', 'R', () => app.startRoute(), has()], ['Take it for a test drive', 'map', 'D', () => app.drive(), !!app.G], null, ['Account report...', 'report', '', () => hooks.report(), !!app.G], ['Choose private repositories...', 'key', '', () => hooks.manage(), hooks.signedIn()]],
    Help: () => [['User guide', 'help', 'F1', () => hooks.guide()], ['Keyboard shortcuts', 'keyboard', '', () => hooks.keys()], ['Privacy', 'lock', '', () => hooks.privacy()], null, ['About Trunkline', 'information', '', () => hooks.about()]],
  };
  let openMenu = null; const heads = {};
  const menubar = h('nav', { class: 'menubar', 'aria-label': 'Menus' }, h('img', { src: 'img/logo.svg', width: '16', height: '16', alt: '' }), Object.keys(MENUS).map(m => heads[m] = h('button', { type: 'button', class: 'menu-head', 'aria-haspopup': 'true', onclick: e => { e.stopPropagation(); if (openMenu === m) closeMenu(); else drop(m); }, onmouseenter: () => { if (openMenu && openMenu !== m) drop(m); } }, m)), h('span', { class: 'who' }));
  function closeMenu() { if (!openMenu) return; heads[openMenu].classList.remove('open'); document.querySelector('.menu')?.remove(); openMenu = null; }
  function drop(m) {
    closeMenu(); openMenu = m; heads[m].classList.add('open'); const r = heads[m].getBoundingClientRect();
    const list = h('div', { class: 'menu', role: 'menu', style: `left:${Math.round(r.left)}px;top:${Math.round(r.bottom)}px` }, MENUS[m]().map(it => (it ? h('button', { type: 'button', role: 'menuitem', disabled: it[4] === false, onclick: () => { closeMenu(); it[3](); } }, h('span', { class: 'gutter-ic' }, it[1] ? silk(it[1]) : null), h('span', { class: 'mi' }, it[0]), h('kbd', null, it[2])) : h('hr'))));
    list.addEventListener('keydown', e => { const b = [...list.querySelectorAll('button:not(:disabled)')], i = b.indexOf(document.activeElement); if (e.key === 'ArrowDown') { e.preventDefault(); b[(i + 1) % b.length].focus(); } else if (e.key === 'ArrowUp') { e.preventDefault(); b[(i - 1 + b.length) % b.length].focus(); } else if (e.key === 'Escape') { e.stopPropagation(); closeMenu(); heads[m].focus(); } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const k = Object.keys(MENUS), q = k[(k.indexOf(m) + (e.key === 'ArrowRight' ? 1 : k.length - 1)) % k.length]; drop(q); } });
    document.getElementById('float').append(list); list.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
  }
  document.addEventListener('mousedown', e => { if (openMenu && !e.target.closest('.menu,.menu-head')) closeMenu(); });

  /* ---------- toolbar ---------- */
  const tb = (ic, text, fn, tipText) => h('button', { type: 'button', class: 'tb', title: tipText || text, onclick: fn }, tool(ic), h('span', null, text));
  const back = tb('back', 'Back', () => app.step(-1), 'Back to the last selection'), fwd = tb('forward', 'Forward', () => app.step(1), 'Forward');
  const make = tb('newmap', 'New map', () => hooks.newMap(), 'Choose repositories and make a new map'), again = tb('refresh', 'Refresh', () => hooks.refresh(), 'Fetch the latest code from GitHub');
  const trBtn = tb('trace', 'Trace', () => (has() ? app.trace(app.sel) : say('Select something first, then press Trace.')), 'Follow links out from the selection'), rtBtn = tb('route', 'Route', () => (has() ? app.startRoute() : say('Select the starting point first, then press Route.')), 'Find how two things are connected'), driveBtn = tb('drive', 'Test drive', () => app.drive(), 'Get in the car and drive past your projects');
  const find = h('input', { type: 'search', id: 'find', placeholder: 'Find files, symbols, packages', 'aria-label': 'Find', autocomplete: 'off', spellcheck: 'false' });
  const toolbar = h('div', { class: 'toolbar', role: 'toolbar', 'aria-label': 'Tools' }, h('div', { class: 'tb-set' }, back, fwd), h('div', { class: 'tb-set' }, make, again), h('div', { class: 'tb-set' }, tb('fit', 'Whole map', () => view.fit()), trBtn, rtBtn, driveBtn), lcd, h('div', { class: 'tb-set' }, tb('report', 'Report', () => app.G && hooks.report(), 'Figures for every repository'), tb('picture', 'Picture', () => app.G && app.picture(), 'Save a picture of the map')), h('div', { class: 'find-box' }, h('div', { class: 'find-field' }, h('img', { src: 'img/silk/magnifier.png', width: '16', height: '16', alt: '' }), find), h('span', null, 'Find')));

  /* ---------- map controls ---------- */
  const thumb = h('i', { class: 'z-thumb' }), track = h('div', { class: 'z-track', role: 'slider', tabindex: '0', 'aria-label': 'Zoom', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0' }, thumb);
  const arrow = (d, dx, dy) => h('button', { type: 'button', class: 'pan-' + d, title: `Move ${d}`, 'aria-label': `Move ${d}`, onclick: () => view.panBy(dx * 160, dy * 160, true) });
  const controls = h('div', { class: 'map-ctl' }, h('div', { class: 'pad' }, arrow('up', 0, 1), arrow('left', 1, 0), h('button', { type: 'button', class: 'pan-home', title: 'Whole map', 'aria-label': 'Whole map', onclick: () => view.fit() }), arrow('right', -1, 0), arrow('down', 0, -1)), h('button', { type: 'button', class: 'z-in', title: 'Zoom in', 'aria-label': 'Zoom in', onclick: () => view.zoomBy(1.6, undefined, undefined, true) }, '+'), track, h('button', { type: 'button', class: 'z-out', title: 'Zoom out', 'aria-label': 'Zoom out', onclick: () => view.zoomBy(1 / 1.6, undefined, undefined, true) }, '\u2013'));
  const TRACK = 108; const zoomAt = y => { const [lo, hi] = view.limits(), t = 1 - Math.max(0, Math.min(1, y / TRACK)); view.go(view.cam.x, view.cam.y, lo * (hi / lo) ** t, false); };
  track.addEventListener('pointerdown', e => { if (!app.G) return; track.setPointerCapture(e.pointerId); const top = track.getBoundingClientRect().top, mv = q => zoomAt(q.clientY - top - 4); mv(e); track.addEventListener('pointermove', mv); track.addEventListener('pointerup', () => track.removeEventListener('pointermove', mv), { once: true }); });
  track.addEventListener('keydown', e => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); e.stopPropagation(); view.zoomBy(e.key === 'ArrowUp' ? 1.3 : 1 / 1.3); } });
  mapBox.append(controls);

  /* ---------- locator ---------- */
  const mini = h('canvas', { class: 'mini', 'aria-label': 'Locator' }), frame = h('i', { class: 'mini-frame' }), miniBox = h('div', { class: 'mini-box' }, mini, frame); let mm = null;
  const seek = e => { if (!mm) return; const r = miniBox.getBoundingClientRect(); view.go((e.clientX - r.left - mm.ox) / mm.k, (e.clientY - r.top - mm.oy) / mm.k, view.cam.k, false); };
  miniBox.addEventListener('pointerdown', e => { miniBox.setPointerCapture(e.pointerId); seek(e); miniBox.addEventListener('pointermove', seek); miniBox.addEventListener('pointerup', () => miniBox.removeEventListener('pointermove', seek), { once: true }); });
  const locator = h('section', { class: 'panel locator', 'aria-label': 'Locator' }, h('header', { class: 'panel-head' }, h('h2', null, 'Locator')), miniBox);
  function drawMini() { if (!app.G || !set.show.right) return; const w = Math.max(60, (miniBox.clientWidth || set.right - 14)), q = miniBox.clientHeight || 132; mm = view.overview(mini, w, q); frameMini(); }
  function frameMini() { if (!mm) return; const { cam, w, h: q } = view, W = w / cam.k * mm.k, H = q / cam.k * mm.k, bw = miniBox.clientWidth || set.right - 14, bh = miniBox.clientHeight || 132; const x0 = Math.max(0, cam.x * mm.k + mm.ox - W / 2), y0 = Math.max(0, cam.y * mm.k + mm.oy - H / 2), x1 = Math.min(bw, cam.x * mm.k + mm.ox + W / 2), y1 = Math.min(bh, cam.y * mm.k + mm.oy + H / 2); frame.setAttribute('style', `left:${x0.toFixed(1)}px;top:${y0.toFixed(1)}px;width:${Math.max(3, x1 - x0 - 2).toFixed(1)}px;height:${Math.max(3, y1 - y0 - 2).toFixed(1)}px`); }

  /* ---------- assembly ---------- */
  const left = h('div', { class: 'dock left' }, contents.el, legend.el), right = h('div', { class: 'dock right' }, details.el, locator), bottom = tabs.el;
  const grip = (side) => { const g = h('div', { class: `grip ${side}`, role: 'separator', 'aria-orientation': side === 'bottom' ? 'horizontal' : 'vertical' }); g.addEventListener('pointerdown', e => { g.setPointerCapture(e.pointerId); const s0 = set[side], p0 = side === 'bottom' ? e.clientY : e.clientX; const mv = q => { const d = (side === 'bottom' ? p0 - q.clientY : side === 'left' ? q.clientX - p0 : p0 - q.clientX); set[side] = Math.max(120, Math.min(side === 'bottom' ? innerHeight - 320 : innerWidth / 2 - 160, s0 + d)); size(); }; g.addEventListener('pointermove', mv); g.addEventListener('pointerup', () => { g.removeEventListener('pointermove', mv); keep(); }, { once: true }); }); return g; };
  const main = h('main', { class: 'centre' }, mapBox, grip('bottom'), bottom);
  const status = h('footer', { class: 'status' }, cells.msg, cells.nodes, cells.scale, cells.rate, cells.lamp, cells.ver);
  fill(root, menubar, toolbar, h('div', { class: 'work' }, left, grip('left'), main, grip('right'), right), status);

  function size() {
    root.style.setProperty('--left', set.left + 'px'); root.style.setProperty('--right', set.right + 'px'); root.style.setProperty('--bottom', set.bottom + 'px');
    for (const s of ['left', 'right', 'bottom']) root.classList.toggle('no-' + s, !set.show[s]);
    const w = mapBox.clientWidth, q = mapBox.clientHeight; if (w && q) { view.resize(w, q, Math.min(3, window.devicePixelRatio || 1)); drawMini(); }
  }
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => size()).observe(mapBox); window.addEventListener('resize', size);

  /* ---------- display and status ---------- */
  function say(t) { fill(cells.msg, t); }
  function display(a, b) { fill(lcd1, a); fill(lcd2, b || ''); }
  function idle() {
    const { G } = app; if (!G) { display('No map open', 'Choose New map to begin'); return; } let files = 0; for (const R of G.repos) files += R.shard.files.length; const repos = G.repos.filter(r => r.kind === 'repo').length, gists = G.repos.length - repos;
    if (app.sel >= 0) { const i = app.sel, out = G.outAt[i + 1] - G.outAt[i], inn = G.inAt[i + 1] - G.inAt[i]; display([silk(iconOf(G, i)), labelOf(G, i)], G.kind[i] === KIND.FILE ? `Uses ${n(out)}, used by ${n(inn)}` : G.kind[i] === KIND.PACKAGE ? `Used by ${plural(G.pkgAt.get(i).reach, 'repository', 'repositories')}` : `${plural(linksUnder(G, i).length, 'link')} to other places`); return; }
    display(app.name, [plural(repos, 'repository', 'repositories'), gists ? `, ${plural(gists, 'gist')}` : '', `, ${plural(files, 'file')}, ${plural(G.M, 'link')}`]);
  }
  app.busy = (a, b) => { if (a) display(a, b); else idle(); };
  app.session = s => { fill(root.querySelector('.who'), s?.user ? [silk('user'), s.user.login] : [silk('user_gray'), 'Not signed in']); fill(cells.rate, s?.rate ? `GitHub requests left: ${n(s.rate.left)}` : 'GitHub: not used yet'); fill(cells.lamp, h('i', { class: 'lamp ' + (s?.user ? 'green' : 'amber') }), !s?.user ? 'Signed out' : s.how === 'public' ? 'Public view' : 'Signed in'); make.disabled = again.disabled = !hooks.canMake(); };
  function moved() {
    if (!app.G) return; const [lo, hi] = view.limits(), t = Math.log(view.cam.k / lo) / Math.log(hi / lo); thumb.style.top = `${Math.round((1 - t) * TRACK)}px`; track.setAttribute('aria-valuenow', String(Math.round(t * 100))); fill(cells.scale, `Zoom ${view.cam.k < 0.1 ? (view.cam.k * 100).toFixed(1) : Math.round(view.cam.k * 100)}%`); frameMini(); placeBalloon();
  }

  /* ---------- the test drive ---------- */
  let ride = null; app.drive = () => {
    if (ride) return; if (!canDrive(app)) { say(app.G?.repos.length ? 'Everything on this map is hidden, so there is nowhere to drive.' : 'Open a map first, then take it for a drive.'); return; } closeMenu(); tip.hidden = true; root.inert = true;
    try { ride = testDrive(app, (i, was) => { ride = null; root.inert = false; (was?.isConnected && was !== document.body ? was : canvas).focus({ preventScroll: true }); if (i >= 0) app.select(i, { show: true }); else say('Back on the map'); }); } catch (e) { root.inert = false; document.querySelector('.drive')?.remove(); say(`The test drive could not start: ${e.message}`); }
  };

  /* ---------- opening a map ---------- */
  app.open = (shards, name) => {
    ride?.end(); const t0 = performance.now(); app.shards = shards; app.name = name; app.sel = -1; app.hist = []; app.at = -1; app.path = null;
    app.G = unify(shards); const t1 = performance.now(); app.L = layout(app.G); const t2 = performance.now(); view.paper = PAPERS[set.paper] || PAPERS.atlas; view.labels = set.labels; view.links = LINKS.map(() => true); view.types = TYPE_IDS.map(() => true); size(); view.setGraph(app.G, app.L);
    contents.reset(); legend.draw(); details.draw(); tabs.forget(); tabs.setLinks(crossLinks(), 'Links between repositories. Select something to see its own links.'); tabs.setFind([], 'Type in the Find box above. Try a name, sym:login for a function or class, repo:site or type:css.'); find.value = ''; hideBalloon(); drawMini(); idle(); buttons(); document.title = `${name} - Trunkline`;
    let files = 0; for (const R of app.G.repos) files += R.shard.files.length; fill(cells.nodes, `${n(files)} files, ${n(app.G.M)} links`); say('Ready'); tabs.log(`Opened ${name}: ${plural(app.G.repos.length, 'item')}, ${plural(files, 'file')}, ${plural(app.G.M, 'link')}. Joined in ${Math.round(t1 - t0)} ms, laid out in ${Math.round(t2 - t1)} ms.`, 'ok');
  };
  const crossLinks = () => { const { G } = app, r = []; for (let l = 0; l < G.M; l++) if (G.repo[G.dst[l]] >= 0 && G.repo[G.src[l]] !== G.repo[G.dst[l]]) r.push(l); return r; };
  function buttons() { back.disabled = app.at <= 0; fwd.disabled = app.at >= app.hist.length - 1; }

  /* ---------- selecting ---------- */
  app.select = (i, { from = '', show = false, keep: hold = false, quiet = false, line = 0 } = {}) => {
    const { G } = app; if (!G) return; if (i === undefined || i < 0) return app.clear(); if (app.path) { finishRoute(i); return; }
    if (view.off.has(G.repo[i])) app.showRepo(G.repo[i], true); app.sel = i; view.pick = i; const links = linksUnder(G, i); if (!hold || !view.focus) view.focus = focusOf(G, [i, ...(G.kind[i] === KIND.FILE || G.kind[i] === KIND.PACKAGE ? [] : under(i))], links);
    if (!quiet) { app.hist = app.hist.slice(0, app.at + 1); if (app.hist[app.at] !== i) { app.hist.push(i); app.at = app.hist.length - 1; } }
    if (from !== 'tree') contents.show(i); details.draw(); tabs.setLinks(links, linkNote(i, links.length)); if (tabs.on === 'source') tabs.loadSource(line); idle(); buttons(); if (show || from === 'tree') bring(i); showBalloon(i); say(fullName(G, i)); view.touch();
  };
  const under = i => { const r = [], s = [i]; while (s.length) for (const c of children(app.G, s.pop())) { r.push(c); s.push(c); } return r; };
  const linkNote = (i, c) => (c ? `${plural(c, 'link')} ${app.G.kind[i] === KIND.FILE || app.G.kind[i] === KIND.PACKAGE ? 'to and from' : 'in or out of'} ${labelOf(app.G, i)}. Double-click one to follow it.` : `${labelOf(app.G, i)} has no links to anything else on this map.`);
  /** Move only if the thing is off screen or too small to see. */
  function bring(i) { const { L, G } = app, x = view.sx(L.x[i]), y = view.sy(L.y[i]), r = L.r[i] * view.cam.k, lost = x < 40 || y < 40 || x > view.w - 40 || y > view.h - 40, tiny = G.kind[i] === KIND.FILE ? r < 2.6 : r < 10, huge = r > Math.max(view.w, view.h); if (tiny) { const k = G.kind[i] === KIND.FILE ? Math.min(3, 5 / L.r[i]) : Math.min(3, 60 / L.r[i]); view.go(L.x[i], L.y[i], Math.max(view.cam.k, k)); } else if (huge) view.zoomTo(i); else if (lost) view.go(L.x[i], L.y[i], view.cam.k); }
  app.zoomTo = i => { if (i >= 0) { if (app.sel !== i) app.select(i); view.zoomTo(i); } };
  app.clear = () => { app.sel = -1; app.path = null; view.pick = -1; view.focus = null; hideBalloon(); contents.show(-1); details.draw(); if (app.G) tabs.setLinks(crossLinks(), 'Links between repositories. Select something to see its own links.'); idle(); say('Ready'); mapBox.classList.remove('routing'); view.touch(); };
  app.step = d => { const at = app.at + d; if (at < 0 || at >= app.hist.length) return; app.at = at; app.select(app.hist[at], { show: true, quiet: true }); };
  app.markLink = l => { if (l === undefined) return; const { G } = app; view.focus = focusOf(G, [], [l], { force: true, mark: [G.src[l], G.dst[l]] }); say(`${fullName(G, G.src[l])} to ${fullName(G, G.dst[l])}: ${LINKS[G.ltype[l]].hint}`); view.touch(); };

  /* ---------- balloon and tooltip ---------- */
  function showBalloon(i) {
    const { G } = app, k = G.kind[i], b = [h('button', { type: 'button', class: 'b-close', 'aria-label': 'Close', onclick: hideBalloon }), h('strong', null, silk(iconOf(G, i)), labelOf(G, i))]; const p = fullName(G, i);
    if (k === KIND.FILE) b.push(h('p', null, p.slice(0, p.length - G.name[i].length - 1)), h('p', null, `${kindOf(G, i)}, ${G.lines[i] ? plural(G.lines[i], 'line') : bytes(G.size[i])}. Uses ${n(G.outAt[i + 1] - G.outAt[i])}, used by ${n(G.inAt[i + 1] - G.inAt[i])}.`)); else if (k === KIND.PACKAGE) b.push(h('p', null, `${ECO[G.pkgAt.get(i).eco]} package used by ${plural(G.pkgAt.get(i).reach, 'repository', 'repositories')} and ${plural(G.inAt[i + 1] - G.inAt[i], 'file')}.`)); else { const R = G.repoAt.get(G.repo[i]); if (R.root === i && R.meta.description && R.meta.description !== labelOf(G, i)) b.push(h('p', { class: 'clip' }, R.meta.description)); b.push(h('p', null, `${plural(G.lines[i], 'line')}, ${bytes(G.size[i])}`)); }
    const act = (t, fn) => h('button', { type: 'button', class: 'link', onclick: fn }, t); b.push(h('div', { class: 'b-acts' }, act('Zoom here', () => app.zoomTo(i)), act('Trace', () => app.trace(i)), act('Route from here', () => app.startRoute()), k === KIND.FILE ? act('Read', () => app.openSource(i)) : null), h('i', { class: 'b-tail' })); fill(balloon, b); balloon.hidden = false; placeBalloon();
  }
  function placeBalloon() { if (balloon.hidden || app.sel < 0) return; const { L, G } = app, i = app.sel, x = view.sx(L.x[i]), y = view.sy(L.y[i]) - (G.kind[i] >= KIND.FILE ? Math.max(4, L.r[i] * view.cam.k) + 3 : Math.min(26, L.r[i] * view.cam.k * 0.4)); const out = x < 0 || y < 0 || x > view.w || y > view.h; balloon.style.visibility = out ? 'hidden' : 'visible'; const bw = balloon.offsetWidth || 252, box = Math.round(Math.max(6, Math.min(view.w - bw - 6, x - 40))); balloon.style.left = `${box + 40}px`; balloon.querySelector('.b-tail').style.left = `${Math.round(Math.max(8, Math.min(bw - 28, x - 10 - box)))}px`; balloon.style.top = `${Math.round(y)}px`; const bh = balloon.offsetHeight || 96; balloon.classList.toggle('below', y - bh - 16 < 0); }
  function hideBalloon() { balloon.hidden = true; }
  function hover(e) { const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, i = view.at(x, y); if (i !== view.hover) { view.hover = i; canvas.style.cursor = app.path ? 'crosshair' : i >= 0 ? 'pointer' : ''; if (i < 0) tip.hidden = true; else { const { G } = app; fill(tip, h('b', null, labelOf(G, i)), G.kind[i] === KIND.FILE ? h('span', null, pathOf(G, i)) : null, h('span', null, G.kind[i] === KIND.FILE ? `${kindOf(G, i)}, ${G.lines[i] ? plural(G.lines[i], 'line') : bytes(G.size[i])}` : kindOf(G, i))); tip.hidden = i === app.sel; } if (view.cost < 30) view.touch(); } if (i >= 0) { const flip = x > view.w - 210; tip.style.left = `${flip ? x - 12 : x + 14}px`; tip.style.top = `${Math.min(y + 18, view.h - 50)}px`; tip.classList.toggle('flip', flip); } }

  /* ---------- pointer ---------- */
  const pts = new Map(); let start = null, moved2 = false, last = 0, pinch = 0;
  canvas.addEventListener('pointerdown', e => { if (!app.G || e.button > 1) return; canvas.focus({ preventScroll: true }); canvas.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); start = [e.clientX, e.clientY]; moved2 = false; view.fly = null; });
  canvas.addEventListener('pointermove', e => {
    if (!app.G) return; if (!pts.has(e.pointerId)) { if (e.pointerType === 'mouse') hover(e); return; } const [px, py] = pts.get(e.pointerId), dx = e.clientX - px, dy = e.clientY - py; pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), r = canvas.getBoundingClientRect(); if (pinch) view.zoomBy(d / pinch, (a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top); pinch = d; moved2 = true; return; }
    if (!moved2 && Math.hypot(e.clientX - start[0], e.clientY - start[1]) < 4) return; moved2 = true; canvas.classList.add('dragging'); tip.hidden = true; view.cam.x -= dx / view.cam.k; view.cam.y -= dy / view.cam.k; view.touch(true);
  });
  const up = e => { if (!pts.delete(e.pointerId)) return; pinch = 0; canvas.classList.remove('dragging'); if (moved2) { view.moving = false; view.touch(); return; } if (e.type === 'pointercancel') return; const r = canvas.getBoundingClientRect(), i = view.at(e.clientX - r.left, e.clientY - r.top), now = performance.now(); tip.hidden = true; if (now - last < 320 && i >= 0) { last = 0; view.zoomTo(i); return; } last = now; if (i >= 0) app.select(i); else if (!app.path) app.clear(); };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up); canvas.addEventListener('pointerleave', () => { tip.hidden = true; if (view.hover >= 0) { view.hover = -1; view.touch(); } });
  canvas.addEventListener('wheel', e => { if (!app.G) return; e.preventDefault(); const r = canvas.getBoundingClientRect(), d = e.deltaMode === 1 ? e.deltaY * 18 : e.deltaY; view.fly = null; view.moving = true; view.zoomBy(Math.exp(-Math.max(-240, Math.min(240, d)) * (e.ctrlKey ? 0.008 : 0.0022)), e.clientX - r.left, e.clientY - r.top); view.moving = true; }, { passive: false });
  canvas.addEventListener('contextmenu', e => { e.preventDefault(); const r = canvas.getBoundingClientRect(), i = view.at(e.clientX - r.left, e.clientY - r.top); if (i >= 0) app.select(i); });

  /* ---------- keys ---------- */
  document.addEventListener('keydown', e => {
    if (root.hidden || document.querySelector('.modal, .drive')) return; const typing = /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== 'checkbox', mod = e.ctrlKey || e.metaKey, K = e.key.toLowerCase();
    if (mod && K === 'f') { e.preventDefault(); find.focus(); find.select(); } else if (mod && K === 'm' && hooks.canMake()) { e.preventDefault(); hooks.newMap(); } else if (mod && K === 'o') { e.preventDefault(); hooks.openFile(); } else if (mod && K === 's') { e.preventDefault(); if (app.G) hooks.saveFile(); } else if (e.key === 'F1') { e.preventDefault(); hooks.guide(); }
    else if (e.key === 'Escape') { if (openMenu) closeMenu(); else app.clear(); } else if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); app.step(e.key === 'ArrowLeft' ? -1 : 1); }
    else if (typing || mod || e.altKey || !app.G) { if (mod && K === 'c' && !typing && !String(getSelection?.() || '') && has()) copyPath(); return; }
    else if (e.key === '/') { e.preventDefault(); find.focus(); } else if (e.key === '+' || e.key === '=') view.zoomBy(1.6, undefined, undefined, true); else if (e.key === '-') view.zoomBy(1 / 1.6, undefined, undefined, true); else if (e.key === 'Home') { e.preventDefault(); view.fit(); } else if (K === 'l') app.labels(); else if (K === 't' && has()) app.trace(app.sel, e.shiftKey ? 'in' : 'out'); else if (K === 'r' && has()) app.startRoute(); else if (K === 'd') app.drive();
    else if (e.target === canvas) { const p = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (p) { e.preventDefault(); view.panBy(p[0] * 110, p[1] * 110, true); } else if (e.key === 'Enter' && has()) app.zoomTo(app.sel); }
  });

  /* ---------- find ---------- */
  const runFind = debounce(() => {
    const { G } = app, q = find.value.trim(); if (!G) return; if (!q) { tabs.setFind([], 'Type in the Find box above. Try a name, sym:login for a function or class, repo:site or type:css.'); if (view.focus?.search) { view.focus = null; view.touch(); idle(); } return; }
    const r = search(app, q); tabs.setFind(r.list, r.list.length ? `${plural(r.total, 'match', 'matches')} for "${q}"${r.total > r.list.length ? `, showing the best ${n(r.list.length)}` : ''}. Click one to see it on the map.` : `Nothing matches "${q}".`); if (!set.show.bottom) app.togglePanel('bottom', true); tabs.show('find');
    const set1 = new Set(r.list.map(f => f.i)); app.sel = -1; view.pick = -1; hideBalloon(); view.focus = r.list.length ? focusOf(G, set1, [], { search: true, mark: [...set1].slice(0, 400) }) : null; display(`${plural(r.total, 'match', 'matches')}`, `for "${q}"`); view.touch();
  }, 140);
  find.addEventListener('input', runFind); find.addEventListener('keydown', e => { if (e.key === 'Escape') { if (find.value) { find.value = ''; runFind(); } else canvas.focus(); e.stopPropagation(); } });
  app.search = q => { find.value = q; runFind(); };

  /* ---------- trace and route ---------- */
  app.trace = (i, dir = 'both', depth = 2) => {
    const { G } = app; if (app.sel !== i) app.select(i); const got = trace(G, i, { dir, depth, on: view.links }), links = []; for (let l = 0; l < G.M; l++) if (view.links[G.ltype[l]] && got.has(G.src[l]) && got.has(G.dst[l]) && Math.abs(got.get(G.src[l]) - got.get(G.dst[l])) === 1 && (dir === 'both' || (dir === 'out' ? got.get(G.dst[l]) > got.get(G.src[l]) : got.get(G.src[l]) > got.get(G.dst[l])))) links.push(l);
    view.focus = focusOf(G, got.keys(), links); const reached = [...got.values()].filter(d => d > 0).length; tabs.setLinks(links, [`Trace of ${labelOf(G, i)}: ${plural(reached, 'place')} within ${plural(depth, 'step')}. Follow `, ...[['both', 'both ways'], ['out', 'what it uses'], ['in', 'what uses it']].map(([d, t]) => [h('button', { type: 'button', class: 'link' + (d === dir ? ' on' : ''), onclick: () => app.trace(i, d, depth) }, t), ' ']), ' Steps ', ...[1, 2, 3, 5].map(d => [h('button', { type: 'button', class: 'link' + (d === depth ? ' on' : ''), onclick: () => app.trace(i, dir, d) }, String(d)), ' '])]); tabs.show('links'); if (!set.show.bottom) app.togglePanel('bottom', true); hideBalloon(); display([silk('chart_organisation'), `Trace of ${labelOf(G, i)}`], `${plural(reached, 'place')} within ${plural(depth, 'step')}`); say(`Traced ${plural(reached, 'place')} from ${fullName(G, i)}`); gather(got.size > 1 ? got.keys() : [i]); view.touch();
  };
  app.startRoute = () => { app.path = { from: app.sel }; mapBox.classList.add('routing'); hideBalloon(); display([silk('connect'), `Route from ${labelOf(app.G, app.sel)}`], 'Now pick the destination'); say('Pick the destination on the map, in Contents or from Find results. Esc cancels.'); };
  function finishRoute(b) {
    const { G } = app, a = app.path.from; app.path = null; mapBox.classList.remove('routing'); if (a === b) return idle(); const r = route(G, a, b, view.links); app.sel = b; view.pick = -1;
    if (!r) { view.focus = focusOf(G, [a, b], [], { mark: [a, b] }); display('No route', `${labelOf(G, a)} and ${labelOf(G, b)} are not connected`); say('No chain of links joins those two. Links hidden in the legend are not followed.'); tabs.setLinks([], 'No chain of links joins those two.'); } else { view.focus = focusOf(G, [a, b], r, { force: true, mark: [a, b] }); tabs.setLinks(r, `Route from ${labelOf(G, a)} to ${labelOf(G, b)}: ${plural(r.length, 'link')}.`); tabs.show('links'); display([silk('connect'), `${labelOf(G, a)} to ${labelOf(G, b)}`], `Connected through ${plural(r.length, 'link')}`); say(`Route found with ${plural(r.length, 'link')}`); }
    gather(view.focus.nodes); contents.show(b); details.draw(); view.touch();
  }
  /** Bring a set of things into view, clear of the zoom slider. */
  function gather(nodes) {
    const { L } = app; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const i of nodes) { x0 = Math.min(x0, L.x[i]); x1 = Math.max(x1, L.x[i]); y0 = Math.min(y0, L.y[i]); y1 = Math.max(y1, L.y[i]); } if (x1 < x0) return;
    const k = Math.min(3, (view.w - 220) / Math.max(1, x1 - x0), (view.h - 130) / Math.max(1, y1 - y0)); view.go((x0 + x1) / 2 - 36 / k, (y0 + y1) / 2, k);
  }
  app.symbolUsers = (i, nm) => { const { G } = app, ls = [...inLinks(G, i)].filter(l => (G.lnames[l] || []).includes(nm)); view.focus = focusOf(G, [i], ls); tabs.setLinks(ls, `${plural(ls.length, 'file')} import${ls.length === 1 ? 's' : ''} ${nm} from ${G.name[i]}.`); tabs.show('links'); hideBalloon(); view.touch(); };

  /* ---------- showing and hiding ---------- */
  const relink = () => { view.buildRoads(); drawMini(); view.touch(); };
  app.showRepo = (r, on) => { if (on) view.off.delete(r); else view.off.add(r); if (!on && app.sel >= 0 && app.G.repo[app.sel] === r) app.clear(); relink(); contents.refresh(); };
  app.showAll = () => { view.off.clear(); relink(); contents.refresh(); }; app.showOnly = () => { const keepR = app.G.repo[app.sel]; view.off = new Set(app.G.repos.map(R => R.root).filter(r => r !== keepR)); relink(); contents.refresh(); view.zoomTo(keepR); };
  app.showLinks = (t, on) => { view.links[t] = on; relink(); }; app.showPackages = v => { view.packages = v; view.touch(); };
  app.showTypes = (t, on) => { if (t === null) view.types.fill(on); else view.types[t] = on; legend.draw(); contents.refresh(); view.touch(); };
  app.paper = id => { set.paper = id; keep(); view.paper = PAPERS[id]; view.sprites.clear(); view.snap = null; drawMini(); view.touch(); };
  app.labels = () => { set.labels = view.labels = !view.labels; keep(); view.touch(); };
  app.togglePanel = (s, on = !set.show[s]) => { set.show[s] = on; keep(); size(); };
  app.showTab = t => { if (!set.show.bottom) app.togglePanel('bottom', true); tabs.show(t); };
  app.openSource = (i, line = 0) => { if (app.sel !== i) app.select(i, { show: true, line }); app.showTab('source'); tabs.loadSource(line); };
  app.readSource = (id, path) => hooks.source(id, path);

  /* ---------- small jobs ---------- */
  async function copyPath() { const p = fullName(app.G, app.sel); try { await navigator.clipboard.writeText(p); say(`Copied ${p}`); } catch { const t = h('textarea', { style: 'position:fixed;opacity:0' }); t.value = p; document.body.append(t); t.select(); const ok = document.execCommand('copy'); t.remove(); say(ok ? `Copied ${p}` : 'The browser did not allow copying.'); } }
  function openWeb() { const a = webAddress(app, app.sel); if (a) h('a', { href: a, target: '_blank', rel: 'noopener noreferrer' }).click(); }
  app.picture = () => { const c = document.createElement('canvas'), v = new MapView(c, { icon }); v.paper = view.paper; Object.assign(v, { links: view.links, types: view.types, packages: view.packages, labels: view.labels }); v.resize(view.w, view.h, 2); v.setGraph(app.G, app.L); Object.assign(v, { off: view.off, focus: view.focus, pick: view.pick, cam: { ...view.cam }, fly: null }); v.buildRoads(); v.draw(); c.toBlob(b => { hooks.download(b, `${app.name.replace(/[^\w.-]+/g, '-')}-map.png`); say('Picture saved'); }, 'image/png'); };
  app.say = say; app.size = size; app.closeMenu = closeMenu; app.dropMenu = drop; idle(); buttons(); app.session(null); return app;
}

/** Plain words match names and paths; sym:, repo:, type: and path: narrow the search. */
export function search(app, text) {
  const { G } = app, want = { sym: [], repo: [], type: [], path: [], word: [] }; for (const m of text.toLowerCase().matchAll(/(?:(sym|repo|type|path):)?("[^"]*"|\S+)/g)) want[m[1] || 'word'].push(m[2].replace(/"/g, '')); const hits = []; let total = 0; const lim = 1500;
  const push = (i, score, extra) => { total++; hits.push({ i, score, ...extra }); };
  for (let i = 0; i < G.N; i++) {
    const nm = labelOf(G, i).toLowerCase(), k = G.kind[i]; if (want.repo.length) { const r = G.repo[i] >= 0 ? title(G.repoAt.get(G.repo[i])).toLowerCase() : ''; if (!want.repo.every(w => r.includes(w))) continue; }
    if (want.type.length) { if (k !== KIND.FILE) continue; const t = TYPE_IDS[G.type[i]], ext = G.name[i].toLowerCase().split('.').pop(); if (!want.type.some(w => w === t || w === ext || TYPES[t].name.toLowerCase().includes(w))) continue; }
    let p = null; const full = () => (p ??= pathOf(G, i).toLowerCase()); if (want.path.length && !want.path.every(w => full().includes(w))) continue;
    if (want.sym.length) { for (const [s, kd, line] of G.syms.get(i) || []) { const q = s.toLowerCase(); if (want.sym.every(w => q.includes(w)) && want.word.every(w => q.includes(w) || full().includes(w))) push(i, q === want.sym[0] ? 100 : q.startsWith(want.sym[0]) ? 60 : 30, { sym: s, kind: kd, line }); } continue; }
    if (!want.word.length) { push(i, 1); continue; }
    if (want.word.every(w => nm.includes(w))) push(i, (nm === want.word[0] ? 100 : nm.startsWith(want.word[0]) ? 70 : 45) + (k === KIND.REPO ? 12 : k === KIND.PACKAGE ? 6 : 0)); else if (want.word.length > 1 && want.word.every(w => full().includes(w))) push(i, 20);
    if (want.word.length === 1 && want.word[0].length > 1 && k === KIND.FILE) for (const [s, kd, line] of G.syms.get(i) || []) if (s.toLowerCase().includes(want.word[0])) push(i, s.toLowerCase() === want.word[0] ? 80 : 25, { sym: s, kind: kd, line });
  }
  hits.sort((a, b) => b.score - a.score || G.name[a.i].length - G.name[b.i].length || a.i - b.i); return { total, list: hits.slice(0, lim) };
}
