/** Small helpers for building the interface. Text always goes in as text, never as markup. */
/* global __VERSION__ */
/** From version.json, by way of build.mjs. */
export const VERSION = typeof __VERSION__ === 'undefined' ? '' : __VERSION__;
export function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'dbl') e.dbl = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'class') e.className = v; else if (k === 'style') e.setAttribute('style', v);
    else if (k in e && typeof v !== 'string' && k !== 'list') e[k] = v; else e.setAttribute(k, v === true ? '' : v);
  }
  add(e, kids); return e;
}
export function add(e, kids) { for (const k of kids.flat(Infinity)) if (k !== null && k !== undefined && k !== false) e.append(k.nodeType ? k : document.createTextNode(String(k))); return e; }
export const fill = (e, ...kids) => { e.replaceChildren(); return add(e, kids); };
export const $ = id => document.getElementById(id);

export const silk = (name, alt = '') => h('img', { class: 'silk', src: `img/silk/${name}.png`, width: '16', height: '16', alt });
export const tool = (name, size = 32) => h('img', { src: `img/tool/${name}.svg`, width: String(size), height: String(size), alt: '' });

export const n = v => Number(v || 0).toLocaleString('en-AU');
export const plural = (c, one, many = one + 's') => `${n(c)} ${c === 1 ? one : many}`;
export function bytes(b) { if (b < 1024) return `${n(b)} bytes`; const u = ['KB', 'MB', 'GB', 'TB']; let i = -1; do { b /= 1024; i++; } while (b >= 1024 && i < 3); return `${b < 10 ? b.toFixed(1) : Math.round(b)} ${u[i]}`; }
export function day(iso) { const d = new Date(iso); return iso && !Number.isNaN(+d) ? d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }) : ''; }
export const clock = (d = new Date()) => d.toLocaleTimeString('en-GB');
export function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
export function store(key, value) { try { if (value === undefined) { const v = localStorage.getItem('trunkline.' + key); return v === null ? undefined : JSON.parse(v); } localStorage.setItem('trunkline.' + key, JSON.stringify(value)); } catch { } return undefined; }

/** A list that only builds the rows you can see, so 100,000 rows scroll like ten. */
export class VList {
  constructor({ row, height = 18, label, onKey, role = 'listbox' }) {
    this.row = row; this.rh = height; this.items = []; this.sel = -1; this.pad = h('div', { class: 'vl-pad' });
    this.el = h('div', { class: 'vlist', tabindex: '0', role, 'aria-label': label, onscroll: () => this.paint(), onkeydown: e => this.key(e) }, this.pad); this.onKey = onKey;
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => this.paint()).observe(this.el);
    // The first click of a double click can redraw the rows, and then the browser may never report the pair, so count clicks here.
    let was = -1, at = 0; this.el.addEventListener('click', e => {
      const r = e.target.closest('.vl-row'); if (!r || !r.dbl || e.target.closest('input, button, .twist')) { was = -1; return; }
      const i = Math.round(parseFloat(r.style.top) / this.rh), now = performance.now(); if (i === was && now - at < 400) { was = -1; setTimeout(r.dbl); } else { was = i; at = now; }
    }, true);
  }
  set(items, sel = -1) { this.items = items; this.sel = sel; this.pad.style.height = items.length * this.rh + 'px'; this.paint(true); }
  paint() {
    const top = this.el.scrollTop, vh = this.el.clientHeight || 400, a = Math.max(0, Math.floor(top / this.rh) - 4), b = Math.min(this.items.length, Math.ceil((top + vh) / this.rh) + 4), rows = [];
    for (let i = a; i < b; i++) { const r = this.row(this.items[i], i, i === this.sel); r.style.top = i * this.rh + 'px'; r.classList.add('vl-row'); if (i & 1) r.classList.add('odd'); if (i === this.sel) { r.classList.add('sel'); r.setAttribute('aria-selected', 'true'); } rows.push(r); }
    this.pad.replaceChildren(...rows);
  }
  reveal(i) { const y = i * this.rh, vh = this.el.clientHeight || 400; if (y < this.el.scrollTop) this.el.scrollTop = Math.max(0, y - this.rh * 2); else if (y + this.rh > this.el.scrollTop + vh) this.el.scrollTop = y - vh + this.rh * 3; }
  key(e) {
    const step = { ArrowDown: 1, ArrowUp: -1, PageDown: 12, PageUp: -12 }[e.key]; if (this.onKey?.(e, this.sel) === true) { e.preventDefault(); return; }
    if (!step || !this.items.length) return; e.preventDefault(); const i = Math.max(0, Math.min(this.items.length - 1, (this.sel < 0 ? (step > 0 ? -1 : 0) : this.sel) + step)); this.sel = i; this.reveal(i); this.paint(); this.onKey?.({ key: 'Move' }, i);
  }
}
