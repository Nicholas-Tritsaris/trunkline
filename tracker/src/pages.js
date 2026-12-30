/**
 * What the dashboard looks like: Trunkline itself. Its rules and pictures come from Trunkline's own source by way of look.js, and only what the dashboard has for itself is written here.
 * Nothing is loaded from anywhere: no outside scripts, fonts or pictures.
 */
import { PICTURES, TRUNKLINE } from './look.js';
import { SITE } from './site.js';
export const esc = t => String(t ?? '').replace(/[<>&"']/g, c => `&#${c.charCodeAt(0)};`);

const LOOK = TRUNKLINE + `
body{overflow:auto}
form{margin:0}
.desk{display:flex;flex-direction:column;height:100%;background:#c9ced2 var(--metal)}
.menubar a{margin-right:6px}
.menubar h1{font-size:11px}
.who{gap:6px}
.toolbar .tb{color:inherit;text-decoration:none}
.toolbar .tb-set+.tb-set,.lcd+.tb-set{padding:0}
.counts{display:flex}
.counts div{flex:1;min-width:0}
.counts div+div{border-left:1px solid #a9b48f;box-shadow:inset 1px 0 0 #edf2df}
.counts b{display:block;font-size:14px;line-height:17px}
.counts span{color:#4b5738}
.work{flex:1;min-height:0;display:flex;gap:6px;padding:6px}
.work .side{flex:0 0 288px;min-height:0;display:flex;flex-direction:column;gap:6px}
.side .panel:first-child{flex:0 1 auto;max-height:40%}
.scroll{flex:1;min-height:0;overflow:auto;outline-offset:-2px}
table{width:100%;border-collapse:separate;border-spacing:0}
th,td{height:19px;padding:1px 6px;text-align:left;white-space:nowrap}
th{position:sticky;top:0;font-weight:normal;border-right:1px solid #b4bcc3;border-bottom:1px solid #98a1a9;background:linear-gradient(#fdfdfd,#eaedf0 48%,#d8dde2 50%,#e6eaed)}
th:last-child{border-right:0}
tr:nth-child(even) td{background-color:var(--row)}
#recent tr{cursor:pointer}
#recent tr.on td{color:#fff;background:linear-gradient(var(--pick-a),var(--pick-b))}
#recent tr.on .link{color:#fff}
#details td{white-space:normal;overflow-wrap:anywhere;vertical-align:top}
#details td:first-child{width:104px;color:var(--soft)}
.num{text-align:right}
.soft{color:var(--soft)}
td.long{max-width:300px;overflow:hidden;text-overflow:ellipsis}
.side td.long{max-width:170px;padding-left:26px;background-image:url(${PICTURES.page});background-position:5px 1px;background-repeat:no-repeat}
.side .num{color:var(--soft)}
.status .bad{color:#a3210c}
.site{display:flex;flex-direction:column;min-height:100%;background:#d6dce0 var(--weave)}
.site .dlg{width:460px;max-height:none;margin:44px auto;font-size:12px;line-height:1.5}
.dlg-head h1{font-size:12px;text-shadow:0 1px 0 rgba(255,255,255,.8)}
.say>div{min-width:0;overflow-wrap:break-word}
.say ol{margin-top:7px;padding-left:20px}
.say li{padding:2px 0}
.say ol+p,.say form{margin-top:8px}
.say .small{font-size:11px}
.say details{margin-top:12px}
.say summary{color:var(--link)}
.good{color:#17512f;font-weight:bold}
@media (max-width:760px){
.desk{height:auto;min-height:100%}
.menubar{height:32px}
.toolbar{flex-wrap:wrap;justify-content:space-between;height:auto;padding:6px 8px 8px;gap:6px}
.lcd{order:3;flex:1 0 100%;max-width:none;padding:6px 4px}
.toolbar .tb-set{margin:0;padding:0;border:0;box-shadow:none}
.work{flex-direction:column}
.work .panel{flex:none}
.work .side,.side .panel:first-child{flex:none;max-height:none}
.scroll{max-height:60vh}
.side .scroll{max-height:none}
.side td.long{max-width:0;width:100%}
.status{height:auto;padding:2px 4px}
.status>.cell-msg{height:auto;white-space:normal}
.status>.extra{display:none}
.site .dlg{margin:18px auto}
}
@media (pointer:coarse){
.site .btn{min-height:36px}
.who .link{padding:8px 0}
th,td{height:24px}
.side td.long{background-position:5px 4px}
}
`;
const SCRIPT = `
const at = id => document.getElementById(id), note = at('note');
const cell = (row, text, cls) => { const td = document.createElement('td'); td.textContent = text ?? '-'; if (cls) td.className = cls; if (cls && cls.includes('long') && text) td.title = text; row.append(td); };
const number = n => Number(n).toLocaleString(), some = (n, one, many) => number(n) + ' ' + (n === 1 ? one : many);
function rows(table, list, fill, wide) { const body = at(table); body.replaceChildren(); for (const x of list) { const tr = document.createElement('tr'); fill(tr, x); body.append(tr); } if (!list.length) { const tr = document.createElement('tr'); cell(tr, 'No visits yet.', 'soft'); tr.firstChild.colSpan = wide; body.append(tr); } }
/** Everything that was saved about one visit, under the names it is saved by. What a browser did not tell says Unknown. */
function about(r) {
  const words = x => x === null ? 'Unknown' : x === true ? 'Yes' : x === false ? 'No' : String(x), list = r && r.data ? Object.entries(r.data) : [], body = at('details'); at('whose').textContent = r ? new Date(r.ts).toLocaleString() : '';
  rows('details', list, (tr, [name, x]) => { cell(tr, name); cell(tr, words(x), x === null ? 'soft' : ''); }, 2); if (!list.length) body.firstChild.firstChild.textContent = r ? 'This visit was saved without device details.' : 'Press a visit to see its device details.';
}
function pick(tr, r) { for (const x of at('recent').querySelectorAll('.on')) x.classList.remove('on'); tr.classList.add('on'); about(r); at('details').closest('.panel').scrollIntoView({ block: 'nearest' }); }
async function show() {
  const res = await fetch('/dashboard/api', { cache: 'no-store' }); if (res.status === 403) return location.reload(); const v = await res.json(); if (!res.ok) throw new Error(v.error);
  at('total').textContent = number(v.total); at('day').textContent = number(v.last_24h); at('unique').textContent = number(v.unique_ips);
  rows('recent', v.recent, (tr, r) => { const time = document.createElement('button'); time.type = 'button'; time.className = 'link'; time.textContent = new Date(r.ts).toLocaleString(); cell(tr, ''); tr.firstChild.append(time); cell(tr, r.page, 'long'); cell(tr, r.ip); cell(tr, [r.city, r.state, r.country].filter(Boolean).join(', ') || null, 'long'); cell(tr, r.isp, 'long'); cell(tr, r.referer, 'long'); cell(tr, [r.browser, r.platform].filter(Boolean).join(', ') || r.ua, 'long'); cell(tr, r.screen); cell(tr, r.tz); cell(tr, r.lang); cell(tr, r.fingerprint); tr.onclick = () => pick(tr, r); }, 11);
  about(null);
  rows('pages', v.by_page, (tr, p) => { cell(tr, p.page, 'long'); cell(tr, number(p.count), 'num'); }, 2);
  at('listed').textContent = v.total > v.recent.length ? 'The newest ' + number(v.recent.length) + ' of ' + number(v.total) : some(v.total, 'visit', 'visits'); at('kinds').textContent = some(v.by_page.length, 'page', 'pages');
  note.className = 'cell-msg'; note.textContent = 'Times are in your own time zone.';
}
const load = () => { note.textContent = 'Loading...'; return show().catch(e => { note.textContent = 'The visits could not be loaded. ' + (e.message || '') + ' Press Refresh to try again.'; note.className = 'cell-msg bad'; }); };
at('again').onclick = load; load();
`;

/** The browser runs a script or a style only if its fingerprint is in the page's rules, so nothing a visitor sent could ever run here. Pictures may only be the ones already in the page. */
const print = async t => `'sha256-${btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))))}'`;
async function html(title, body, { status = 200, forms = "'self'", set, script = '' } = {}) {
  const h = new Headers({
    'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'same-origin', 'strict-transport-security': 'max-age=31536000', 'x-robots-tag': 'noindex',
    'content-security-policy': `default-src 'none'; style-src ${await print(LOOK)}; img-src data:;${script ? ` script-src ${await print(script)}; connect-src 'self';` : ''} form-action ${forms}; frame-ancestors 'none'; base-uri 'none'`,
  }); if (set) h.append('set-cookie', set);
  return new Response(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#1c6e40"><title>${esc(title)}</title><link rel="icon" href="${PICTURES.logo}" type="image/svg+xml"><style>${LOOK}</style></head><body>${body}${script ? `<script>${script}</script>` : ''}</body></html>`, { status, headers: h });
}
const pic = (name, size, cls = '') => `<img src="${PICTURES[name]}" width="${size}" height="${size}" alt=""${cls && ` class="${cls}"`}>`, HOME = `${SITE}/gitthingy.html`;

/** A small page, drawn as one of Trunkline's own boxes: signing in, setting up, and everything that can go wrong. */
export const page = (title, { name = title, icon, text, foot }, more) => html(title, `<div class="site"><header class="site-top"><div class="wrap"><a class="brand" href="${HOME}">${pic('logo', 48)}<span><strong>Trunkline</strong><em>Visit counter</em></span></a></div></header>
<main class="dlg"><div class="dlg-head">${pic(icon, 16, 'silk')}<h1>${name}</h1></div><div class="dlg-body"><div class="say">${pic(icon, 32, 'big-silk')}<div>${text}</div></div></div><div class="dlg-foot">${foot}</div></main></div>`, more);

const head = (...names) => `<thead><tr>${names.map(n => `<th scope="col"${n === 'Visits' ? ' class="num"' : ''}>${n}</th>`).join('')}</tr></thead>`;
const panel = (name, count, body, cols) => `<section class="panel"><div class="panel-head"><h2>${name}</h2><span class="head-note" id="${count}"></span></div><div class="scroll" tabindex="0" role="region" aria-label="${name}"><table>${head(...cols)}<tbody id="${body}"></tbody></table></div></section>`;
/** The visits, drawn as the program's own window. */
export const DASHBOARD = name => html('Trunkline — Visits', `<div class="desk"><header class="menubar"><a href="${HOME}" title="Open Trunkline">${pic('logo', 16)}</a><h1>Trunkline — Visits</h1><form class="who" method="post" action="/dashboard/out">${pic('user', 16, 'silk')}<span>${esc(name)}</span><button class="link">Sign out</button></form></header>
<div class="toolbar"><div class="tb-set"><button type="button" class="tb" id="again" title="Fetch the latest visits">${pic('refresh', 32)}<span>Refresh</span></button></div><div class="lcd counts"><div><b id="total">-</b><span>Total visits</span></div><div><b id="day">-</b><span>Last 24 hours</span></div><div><b id="unique">-</b><span>Different addresses</span></div></div><div class="tb-set"><a class="tb" href="${HOME}" title="Open Trunkline">${pic('map', 32)}<span>Open map</span></a></div></div>
<main class="work">${panel('Recent visits', 'listed', 'recent', ['Time', 'Page', 'Address', 'Place', 'Provider', 'Came from', 'Browser', 'Screen', 'Time zone', 'Language', 'Fingerprint'])}<div class="side">${panel('Visits by page', 'kinds', 'pages', ['Page', 'Visits'])}${panel('Visit details', 'whose', 'details', ['Detail', 'Value'])}</div></main>
<footer class="status"><span class="cell-msg" id="note" role="status">Loading...</span><span class="extra">Visits are deleted after 12 months</span><span class="extra"><i class="lamp green"></i>Signed in</span></footer></div>`, { script: SCRIPT });
