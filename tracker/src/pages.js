/** What the dashboard looks like. Nothing here comes from anywhere else: no outside scripts, fonts or pictures. */
export const esc = t => String(t ?? '').replace(/[<>&"']/g, c => `&#${c.charCodeAt(0)};`);

const LOOK = `
:root{color-scheme:dark}
html,body{margin:0}
body{background:#18181b;color:#e4e4e7;font:14px/1.5 system-ui,-apple-system,sans-serif}
a{color:#60a5fa}
h1{margin:0;font-size:19px}
h2{margin:26px 0 8px;font-size:15px}
.small,.muted{color:#a1a1aa}
.small{font-size:12px}
button{padding:8px 16px;border:1px solid #2563eb;background:#2563eb;color:#fff;font:inherit;font-weight:600;cursor:pointer}
button.link{padding:0;border:0;background:none;color:#60a5fa;font-weight:400;text-decoration:underline}
:focus-visible{outline:2px solid #60a5fa;outline-offset:2px}
.card{max-width:460px;margin:8vh auto;padding:20px 24px;border:1px solid #2a2a30}
.card li{margin:6px 0}
.good{color:#4ade80}
.bad{padding:8px 10px;border:1px solid #7f1d1d;color:#fca5a5}
summary{cursor:pointer}
header{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px 20px;padding:14px 20px;border-bottom:1px solid #2a2a30}
header form{margin:0}
main{max-width:1240px;margin:0 auto;padding:18px 20px 40px}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}
.stat{padding:12px 14px;border:1px solid #2a2a30}
.stat b{display:block;font:600 26px/1.3 ui-monospace,SFMono-Regular,Menlo,monospace}
.stat.day b{color:#4ade80}
.scroll{overflow-x:auto;border:1px solid #2a2a30}
table{width:100%;border-collapse:collapse}
th,td{padding:7px 10px;border-bottom:1px solid #2a2a30;text-align:left;vertical-align:top;white-space:nowrap}
tr:last-child td{border-bottom:0}
th{color:#a1a1aa;font-size:12px;font-weight:600}
.mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:13px}
.num{text-align:right}
td.long{max-width:320px;overflow:hidden;text-overflow:ellipsis}
`;
const SCRIPT = `
const at = id => document.getElementById(id), note = at('note');
const cell = (row, text, cls) => { const td = document.createElement('td'); td.textContent = text ?? '-'; if (cls) td.className = cls; if (cls && cls.includes('long') && text) td.title = text; row.append(td); };
const number = n => Number(n).toLocaleString();
function rows(table, list, fill, wide) { const body = at(table); body.replaceChildren(); for (const x of list) { const tr = document.createElement('tr'); fill(tr, x); body.append(tr); } if (!list.length) { const tr = document.createElement('tr'); cell(tr, 'No visits yet.', 'muted'); tr.firstChild.colSpan = wide; body.append(tr); } }
(async () => {
  const res = await fetch('/dashboard/api', { cache: 'no-store' }); if (res.status === 403) return location.reload(); const v = await res.json(); if (!res.ok) throw new Error(v.error);
  at('total').textContent = number(v.total); at('day').textContent = number(v.last_24h); at('unique').textContent = number(v.unique_ips);
  rows('recent', v.recent, (tr, r) => { cell(tr, new Date(r.ts).toLocaleString(), 'mono'); cell(tr, r.page, 'mono long'); cell(tr, r.ip, 'mono'); cell(tr, r.referer, 'long'); cell(tr, r.ua, 'long'); cell(tr, r.screen, 'mono'); cell(tr, r.tz); cell(tr, r.lang); }, 8);
  rows('pages', v.by_page, (tr, p) => { cell(tr, p.page, 'mono long'); cell(tr, number(p.count), 'mono num'); }, 2);
  note.textContent = 'Times are in your own time zone. ' + (v.total > v.recent.length ? 'The newest ' + number(v.recent.length) + ' visits are listed. ' : '') + 'Visits are deleted after 12 months.';
})().catch(e => { note.textContent = 'The visits could not be loaded. ' + (e.message || '') + ' Reload the page to try again.'; note.className = 'bad'; });
`;

/** The browser runs a script or a style only if its fingerprint is in the page's rules, so nothing a visitor sent could ever run here. */
const print = async t => `'sha256-${btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))))}'`;
async function html(title, body, { status = 200, forms = "'self'", set, script = '' } = {}) {
  const h = new Headers({
    'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'same-origin', 'strict-transport-security': 'max-age=31536000', 'x-robots-tag': 'noindex',
    'content-security-policy': `default-src 'none'; style-src ${await print(LOOK)};${script ? ` script-src ${await print(script)}; connect-src 'self';` : ''} form-action ${forms}; frame-ancestors 'none'; base-uri 'none'`,
  }); if (set) h.append('set-cookie', set);
  return new Response(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><style>${LOOK}</style></head><body>${body}${script ? `<script>${script}</script>` : ''}</body></html>`, { status, headers: h });
}
/** A small page: signing in, setting up, and everything that can go wrong. */
export const page = (title, body, more) => html(title, `<div class="card">${body}</div>`, more);

const head = (...names) => `<thead><tr>${names.map(n => `<th scope="col"${n === 'Visits' ? ' class="num"' : ''}>${n}</th>`).join('')}</tr></thead>`;
export const DASHBOARD = name => html('Trunkline — Visits', `<header><h1>Trunkline — Visits</h1><form method="post" action="/dashboard/out"><span class="muted">${esc(name)}</span> <button class="link">Sign out</button></form></header>
<main><div class="stats"><div class="stat"><b id="total">-</b><span class="muted">Total visits</span></div><div class="stat day"><b id="day">-</b><span class="muted">Last 24 hours</span></div><div class="stat"><b id="unique">-</b><span class="muted">Different addresses</span></div></div>
<h2>Recent visits</h2><div class="scroll" tabindex="0" role="region" aria-label="Recent visits"><table>${head('Time', 'Page', 'Address', 'Came from', 'Browser', 'Screen', 'Time zone', 'Language')}<tbody id="recent"></tbody></table></div>
<h2>Visits by page</h2><div class="scroll" tabindex="0" role="region" aria-label="Visits by page"><table>${head('Page', 'Visits')}<tbody id="pages"></tbody></table></div>
<p id="note" class="small" role="status">Loading...</p></main>`, { script: SCRIPT });
