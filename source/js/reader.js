/** Background reader: fetches one repository or gist from GitHub and finds its links, all in this browser. */
import { analyse } from '../core/analyse.js';
import { toEntry } from '../core/entry.js';
import { GitHub } from './github.js';

const text = new TextEncoder();
async function gist(gh, job) { const g = await gh.json(`/gists/${job.head.id.slice(5)}`, 'This gist'); return { entries: Object.values(g.files || {}).map(f => { const b = typeof f.content === 'string' && !f.truncated ? text.encode(f.content) : null; return toEntry(f.filename, f.size ?? b?.length ?? 0, b, b ? '' : 'x' + f.filename); }), unread: 0 }; }
async function repo(gh, job) {
  if (job.empty) return { entries: [], unread: 0 }; const { id, meta } = job.head, opts = { limits: job.limits, onBytes: (n, of) => postMessage({ id: job.id, bytes: n, of }) };
  try { return await gh.files(id, meta.branch, opts); }
  catch (e) {
    if (e.status === 409 || (e.status === 404 && job.maybeEmpty)) return { entries: [], unread: 0 };
    // Some organisations refuse certain tokens even for their public work. Anyone may read that, so ask again without the token.
    if (e.status === 403 && !gh.open && !meta.private) { const bare = new GitHub(); bare.onWait = gh.onWait; return bare.files(id, meta.branch, opts); }
    throw e;
  }
}
onmessage = async ({ data: job }) => {
  const gh = new GitHub(job.key); gh.noGraph = !!job.noGraph; gh.onWait = s => postMessage({ id: job.id, wait: s });
  try { const got = await (job.head.kind === 'gist' ? gist : repo)(gh, job); postMessage({ id: job.id, bytes: -1 }); postMessage({ id: job.id, shard: analyse(job.head, got.entries), unread: got.unread, rate: gh.rate, noGraph: gh.noGraph }); }
  catch (e) { postMessage({ id: job.id, error: e.message || String(e), status: e.status || 0, rate: gh.rate }); }
};
