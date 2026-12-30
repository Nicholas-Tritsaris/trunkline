/** Runs the visit counter in Cloudflare's own runtime on this computer, with a database of its own, and GitHub played by the stand-in. */
import { build } from 'esbuild'; import { Miniflare, Response as MfResponse, convertV4MiniflareOptions as options } from 'miniflare'; import { readFileSync, readdirSync } from 'node:fs'; import { dirname, join } from 'node:path'; import { fileURLToPath } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../workers/tracker'); export const COUNTER = 'https://blocksco-tracker.somebody.workers.dev';
export const settings = () => JSON.parse(readFileSync(join(ROOT, 'wrangler.jsonc'), 'utf8').replace(/^\s*\/\/.*$/gm, ''));
export async function startCounter(gh, vars = {}) {
  const conf = settings(), script = (await build({ entryPoints: [join(ROOT, conf.main)], bundle: true, write: false, format: 'esm', external: ['cloudflare:workers'] })).outputFiles[0].text;
  const mf = new Miniflare(options({ modules: true, script, name: conf.name, compatibilityDate: conf.compatibility_date, bindings: { ...conf.vars, ...vars }, d1Databases: { DB: 'visits' }, durableObjects: Object.fromEntries(conf.durable_objects.bindings.map(b => [b.name, { className: b.class_name, useSQLite: true }])),
    outboundService: async req => { const u = new URL(req.url); if (!['https://github.com', 'https://api.github.com'].includes(u.origin)) throw new Error('The counter went to ' + u.origin); const h = Object.fromEntries(req.headers); delete h.host; delete h['content-length']; const r = await fetch(gh.url + u.pathname + u.search, { method: req.method, headers: h, body: ['GET', 'HEAD'].includes(req.method) ? undefined : await req.text(), redirect: 'manual' }); return new MfResponse(r.status === 204 ? null : await r.text(), { status: r.status, headers: { 'content-type': r.headers.get('content-type') || 'text/plain' } }); } }));
  await mf.ready; const db = await mf.getD1Database('DB'); for (const f of readdirSync(join(ROOT, 'migrations')).sort()) for (const q of readFileSync(join(ROOT, 'migrations', f), 'utf8').split(';').map(x => x.trim()).filter(Boolean)) await db.prepare(q).run();
  const rows = async () => (await db.prepare('SELECT * FROM visits ORDER BY id').all()).results;
  return { conf, db, rows, go: (path, init) => mf.dispatchFetch(path.startsWith('http') ? path : COUNTER + path, { redirect: 'manual', ...init }), night: async when => (await mf.getWorker()).scheduled({ scheduledTime: when, cron: conf.triggers.crons[0] }), stop: () => mf.dispose(),
    /** Waits until the counter has written what it was going to write. */
    settled: async n => { for (let i = 0; i < 100; i++) { const r = await rows(); if (r.length >= n) return r; await new Promise(k => setTimeout(k, 20)); } return rows(); } };
}
