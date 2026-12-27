/** Reads a list of repositories and gists, a few at a time, and reports as it goes. */
import reader from 'reader-text';
import { parentOf } from './github.js';

/** A phone, going by its screen: it gets fewer readers and smaller limits. */
export const small = () => matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 700;
export function lanes() { const cores = navigator.hardwareConcurrency || 4; return small() ? 2 : Math.max(2, Math.min(4, cores - 1)); }
export const limits = () => (small() ? { files: 30000, text: 40e6 } : { files: 100000, text: 120e6 });
let address = ''; const readerAddress = () => address ||= URL.createObjectURL(new Blob([reader], { type: 'text/javascript' }));
const same = (a, b) => a && a.meta.pushed && a.meta.pushed === b.meta.pushed && a.meta.branch === b.meta.branch;

/**
 * @param {Map} had what is on the map already: a repository nobody has pushed to since is not fetched again
 * @param on called with { t: 'begin' | 'bytes' | 'wait' | 'shard' | 'problem' | 'halt', id, ... }
 */
export async function readAll(gh, items, { had = new Map(), signal, on }) {
  const n = Math.min(lanes(), items.length), cap = limits(); let next = 0, seq = 0, halted = false, rate = gh.rate;
  const lane = async () => {
    let w = null; const waiting = new Map(), stop = () => { w?.terminate(); w = null; for (const t of waiting.values()) t.no(new DOMException('Stopped', 'AbortError')); waiting.clear(); }; signal.addEventListener('abort', stop, { once: true });
    const start = () => { w = new Worker(readerAddress()); w.onmessage = ({ data: m }) => { const t = waiting.get(m.id); if (!t) return; if (m.bytes !== undefined || m.wait !== undefined) { on({ t: m.wait !== undefined ? 'wait' : 'bytes', id: t.item.id, bytes: m.bytes, of: m.of, wait: m.wait }); return; } waiting.delete(m.id); if (m.rate) rate = m.rate; if (m.noGraph) gh.noGraph = true; if (m.error) t.no(Object.assign(new Error(m.error), { status: m.status })); else t.ok(m); }; w.onerror = e => { e.preventDefault?.(); w?.terminate(); w = null; for (const t of waiting.values()) t.no(new Error('This repository is too large to read in the memory this browser allows.')); waiting.clear(); }; };
    const read = item => new Promise((ok, no) => { if (!w) start(); const id = ++seq; waiting.set(id, { ok, no, item }); w.postMessage({ id, key: gh.key, noGraph: gh.noGraph, head: { id: item.id, kind: item.kind, meta: item.meta }, empty: item.empty, maybeEmpty: item.maybeEmpty, limits: cap }); });
    while (next < items.length && !halted && !signal.aborted) {
      const item = items[next++]; on({ t: 'begin', id: item.id });
      try {
        const old = had.get(item.id), cached = same(old, item); let shard = old, unread = 0;
        if (cached) shard.meta = { ...item.meta, parent: item.meta.parent || old.meta.parent };
        else { if (item.kind === 'repo' && item.meta.fork && !item.meta.parent) item.meta.parent = await parentOf(gh, item.id).catch(e => { if (e.status === 401 || e.status === 429) throw e; return ''; }); const m = await read(item); shard = m.shard; unread = m.unread; }
        if (!signal.aborted) on({ t: 'shard', id: item.id, shard, cached, unread });
      } catch (e) { if (signal.aborted) break; on({ t: 'problem', id: item.id, message: e.message }); if (e.status === 401 || e.status === 429) { halted = true; on({ t: 'halt', message: e.message, status: e.status }); } }
    }
    stop();
  };
  await Promise.all(Array.from({ length: n }, lane)); return { rate: rate || gh.rate };
}
