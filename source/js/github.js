/**
 * Talks to GitHub straight from the visitor's browser. There is no server in between.
 *   with a token:    the token goes to api.github.com and to no other address
 *   without a token: public work only, with no sign-in at all
 */
import { TYPES, typeOf } from '../core/langs.js';
import { VENDOR } from '../core/analyse.js';
import { MAX_READ, toEntry } from '../core/entry.js';

/* global __API__, __RAW__ */
const API = typeof __API__ === 'undefined' ? 'https://api.github.com' : __API__, RAW = typeof __RAW__ === 'undefined' ? 'https://raw.githubusercontent.com' : __RAW__;
export class Trouble extends Error { constructor(message, status = 0) { super(message); this.status = status; } }
const pause = (ms, signal) => new Promise((ok, no) => { const t = setTimeout(ok, ms); signal?.addEventListener('abort', () => { clearTimeout(t); no(signal.reason); }, { once: true }); });
const clock = s => (s ? new Date(s * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'the next hour');
const part = s => s.split('/').map(encodeURIComponent).join('/');
export const LIMITS = { files: 100000, text: 120e6 };
/** Without a token every file is a request of its own, so a very large repository is read only in part. */
const OPEN_FILES = 4000, SKIP = /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lock|composer\.lock|Cargo\.lock|poetry\.lock|uv\.lock|Gemfile\.lock|go\.sum|Podfile\.lock)$|\.map$|\.min\.(js|css)$/;

/** GitHub's form for a new token, filled in: read-only, 30 days. Names must differ, so the name carries the time. */
export function tokenPage(now = new Date()) { return `https://github.com/settings/personal-access-tokens/new?${new URLSearchParams({ name: `Trunkline ${now.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${String(now.getHours()).padStart(2, '0')}.${String(now.getMinutes()).padStart(2, '0')}`, description: 'Lets the Trunkline map read the repositories you choose. It cannot change anything.', expires_in: '30', contents: 'read' })}`; }
/** What was pasted, tidied up, or an error that says what is wrong with it. */
export function readToken(text) {
  const t = String(text).replace(/[\s"'`\u200b\ufeff]+/g, ''); if (!t) throw new Trouble('Paste your token in the box first.');
  if (/^github_pat_\w{30,300}$/.test(t)) return { token: t, kind: 'fine' }; if (/^gh[pou]_\w{20,300}$/.test(t) || /^[0-9a-f]{40}$/.test(t)) return { token: t, kind: 'classic' };
  throw new Trouble('That does not look like a whole GitHub token. It starts with github_pat_ and is copied with the button beside it on GitHub.');
}

export class GitHub {
  #token; constructor(token = '') { this.#token = token; this.limits = {}; this.noGraph = false; this.onWait = null; }
  get open() { return !this.#token; }
  get fine() { return this.#token.startsWith('github_pat_'); }
  /** Signed in with the GitHub button, rather than with a token somebody pasted. */
  get app() { return this.#token.startsWith('ghu_'); }
  /** The tightest of GitHub's hourly allowances seen so far. */
  get rate() { return Object.values(this.limits).sort((a, b) => a.left / (a.limit || 1) - b.left / (b.limit || 1))[0] || null; }
  /** For handing to a background reader. */
  get key() { return this.#token; }

  /** One request to the API, and only ever to read: a sign-in may be allowed to change gists, because GitHub has no read-only choice for them, so nothing but reading gets past here. Waits and tries again when GitHub asks for a pause, or when the line drops. */
  async ask(path, { accept = 'application/vnd.github+json', what = 'This request', signal, body } = {}) {
    if (path[0] !== '/' || path[1] === '/') throw new Error('Bad address'); if (body && (path !== '/graphql' || !/^{"query":"query\b/.test(body))) throw new Error('Trunkline only reads'); const headers = { accept }; if (this.#token) headers.authorization = `Bearer ${this.#token}`; if (body) headers['content-type'] = 'application/json';
    return this.#go(API + path, { method: body ? 'POST' : 'GET', headers, body, signal, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' }, what, !!body);
  }
  async #go(url, init, what, graph = false) {
    const { signal } = init;
    for (let go = 1; ; go++) {
      let res; try { res = await fetch(url, init); }
      catch (e) { if (signal?.aborted) throw e; if (go < 3) { await pause(600 * go, signal); continue; } throw new Trouble('The connection was lost. Check the internet connection and try again.'); }
      const left = res.headers.get('x-ratelimit-remaining'); if (left !== null) this.limits[graph ? 'graph' : 'rest'] = { left: +left, limit: +(res.headers.get('x-ratelimit-limit') || 0), reset: +(res.headers.get('x-ratelimit-reset') || 0) };
      if (res.ok) return res;
      if (res.status >= 500 && go < 3 && !graph) { await res.body?.cancel(); await pause(700 * go, signal); continue; }
      if ((res.status === 403 || res.status === 429) && left !== '0' && go < 6) {
        const say = await res.clone().text().catch(() => ''), after = +(res.headers.get('retry-after') || 0);
        if (res.status === 429 || /secondary rate limit|abuse/i.test(say)) { const s = Math.min(90, after || 5 * 2 ** (go - 1)); this.onWait?.(s); await pause(s * 1000, signal); this.onWait?.(0); continue; }
      }
      throw await this.#trouble(res, what);
    }
  }
  async #trouble(res, what) {
    let said = ''; try { const t = (await res.text()).slice(0, 4000); said = /json/.test(res.headers.get('content-type') || '') ? JSON.parse(t).message || '' : t; } catch { }
    const spent = Object.values(this.limits).find(l => l.left === 0), low = what.charAt(0).toLowerCase() + what.slice(1);
    if (res.status === 401 && this.open) return new Trouble(`${what} can be read only by somebody who has signed in.`, 403);
    if (res.status === 401) return new Trouble(this.app ? 'Your sign-in has ended. Sign in again to carry on.' : 'GitHub does not accept that token. It may have run out, been deleted, or been copied only in part.', 401);
    if ((res.status === 403 || res.status === 429) && (spent || /rate limit/i.test(said))) return new Trouble(`GitHub's hourly request limit is used up. It resets at ${clock(spent?.reset)}.${this.open ? ' Signed in, the limit is 5,000 requests an hour instead of 60.' : ''}`, 429);
    if (res.status === 429) return new Trouble(`GitHub is asking for a break. Try again in a few minutes.${this.open ? ' It is much more patient with people who sign in.' : ''}`, 429);
    if (res.status === 403) return new Trouble(`GitHub does not let ${this.app ? 'Trunkline' : 'this token'} read ${low}.`, 403);
    if (res.status === 404) return new Trouble(`${what} was not found, or it may not be seen ${this.open ? 'without signing in' : this.app ? 'until you choose it on GitHub' : 'with this token'}.`, 404);
    if (res.status === 409) return new Trouble(`${what} is empty.`, 409);
    return new Trouble(`GitHub did not send ${low} (${res.status}).`, res.status);
  }
  async json(path, what, signal) { return (await this.ask(path, { what, signal })).json(); }
  /** Every page of a list. Some lists come wrapped, under the name `field`. */
  async all(path, what, { max = 5000, field = '' } = {}) {
    const out = []; for (let page = 1; out.length < max; page++) { const got = await this.json(`${path}${path.includes('?') ? '&' : '?'}per_page=100&page=${page}`, what), list = field ? got[field] : got; if (!Array.isArray(list)) break; out.push(...list); if (list.length < 100) break; }
    return out;
  }
  /** A gist by its id. A secret one opens for anybody who has its address, so when GitHub keeps it from a key, it is asked for the way any visitor would. */
  async gist(id, what = 'This gist', signal) { const at = `/gists/${id}`; try { return await this.json(at, what, signal); } catch (e) { if (this.open || (e.status !== 403 && e.status !== 404)) throw e; return new GitHub().json(at, what, signal).catch(() => { throw e; }); } }
  /** Who the token belongs to, and what an older token is allowed to do. */
  async me() { const res = await this.ask('/user', { what: 'Your account' }), u = await res.json(), scopes = res.headers.get('x-oauth-scopes'); return { user: { id: u.id, login: u.login, name: u.name || '', avatar: u.avatar_url || '' }, scopes: (scopes || '').split(/,\s*/).filter(Boolean) }; }

  /* ---------- a repository's files ---------- */
  /** Every file's path, size and id, in one request. A list too long for one answer is asked for folder by folder. */
  async tree(id, branch, max, signal) {
    const what = `The file list of ${id}`, get = (at, deep) => this.json(`/repos/${id}/git/trees/${encodeURIComponent(at)}${deep ? '?recursive=1' : ''}`, what, signal), files = [];
    const take = (list, base) => { for (const t of list || []) if (t.type === 'blob' && t.mode !== '120000' && /^[0-9a-f]{40,64}$/.test(t.sha)) { files.push({ path: base + t.path, size: t.size || 0, sha: t.sha }); if (files.length > max) throw new Trouble(`This repository has more than ${max.toLocaleString('en')} files, which is more than this browser can draw.`); } };
    const walk = async (at, base, first) => { const all = first || await get(at, true); if (!all.truncated) return take(all.tree, base); const one = await get(at, false); take(one.tree, base); for (const t of one.tree || []) if (t.type === 'tree') await walk(t.sha, `${base}${t.path}/`); };
    const ref = branch || 'HEAD'; await walk(ref, '', await get(ref, true)); return files;
  }
  /** The text of many files. Calls back with (file, text or null) as they arrive; files it cannot get are left out. */
  async texts(id, branch, list, on, signal) {
    if (this.open) return each(list, 12, async f => { const b = await this.raw(id, branch, f.path, signal).catch(e => { if (e.status === 404) return null; throw e; }); if (b) on(f, b); }, signal);
    if (!this.noGraph) { const rest = await this.#batches(id, list, on, signal); if (!rest.length) return; list = rest; }
    await each(list, 6, async f => { const b = await this.blob(id, f.sha, signal).catch(e => { if (e.status === 404 || e.status >= 500) return null; throw e; }); if (b) on(f, b); }, signal);
  }
  async raw(id, branch, path, signal) { return new Uint8Array(await (await this.#go(`${RAW}/${id}/${part(branch || 'HEAD')}/${part(path)}`, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' }, 'This file')).arrayBuffer()); }
  async blob(id, sha, signal) { return new Uint8Array(await (await this.ask(`/repos/${id}/git/blobs/${sha}`, { accept: 'application/vnd.github.raw+json', what: 'A file', signal })).arrayBuffer()); }

  /** Many files in one request, asked for by their ids. Returns the files that have to be fetched one at a time instead. */
  async #batches(id, list, on, signal) {
    const [owner, name] = id.split('/'), alone = [], bundles = []; let cur = [], room = 0, single = this.noGraph, bad = 0;
    for (const f of list) { if (f.size > 400000) { alone.push(f); continue; } if (cur.length >= 100 || room + f.size > 1.2e6) { bundles.push(cur); cur = []; room = 0; } cur.push(f); room += f.size; } if (cur.length) bundles.push(cur);
    const send = async files => {
      const query = `query($o:String!,$n:String!){repository(owner:$o,name:$n){${files.map((f, i) => `f${i}:object(oid:"${f.sha}"){...t}`).join(' ')}}} fragment t on Blob{text isBinary isTruncated}`; let j;
      try { j = await (await this.ask('/graphql', { body: JSON.stringify({ query, variables: { o: owner, n: name } }), what: `The code of ${id}`, signal })).json(); }
      catch (e) { if (signal?.aborted || e.status === 401 || e.status === 403 || e.status === 429) throw e; if (!e.status) { await this.json('/rate_limit', 'GitHub', signal); this.noGraph = single = true; alone.push(...files); return; } if (++bad > 12) single = true; return halve(files); }
      const err = (j.errors || [])[0], repo = j.data?.repository; if ((j.errors || []).some(x => x.type === 'RATE_LIMITED')) throw new Trouble(`GitHub's hourly request limit is used up. It resets at ${clock(this.limits.graph?.reset)}.`, 429);
      if (!repo) { if (err?.type === 'FORBIDDEN' || err?.type === 'NOT_FOUND') { single = true; alone.push(...files); return; } if (++bad > 12) single = true; return halve(files); }
      const missed = []; files.forEach((f, i) => { const o = repo[`f${i}`]; if (o?.isBinary) on(f, null); else if (o && typeof o.text === 'string' && !o.isTruncated) on(f, o.text); else missed.push(f); }); alone.push(...missed);
    };
    const halve = async files => { if (files.length < 2 || single) { alone.push(...files); return; } const m = files.length >> 1; await send(files.slice(0, m)); await send(files.slice(m)); };
    await each(bundles, 3, async b => { if (single) alone.push(...b); else await send(b); }, signal); return alone;
  }

  /** One repository as the analyser wants it. `unread` counts files that are drawn by size but were not read. */
  async files(id, branch, { limits = LIMITS, onRead, signal } = {}) {
    const all = await this.tree(id, branch, limits.files, signal), want = [], left = new Set(); let held = 0, unread = 0, seen = 0;
    const rank = f => (TYPES[typeOf(f.path.slice(f.path.lastIndexOf('/') + 1))].scan ? 0 : 1);
    for (const f of all.filter(f => TYPES[typeOf(f.path.slice(f.path.lastIndexOf('/') + 1))].text && f.size && f.size <= MAX_READ && !VENDOR.test(f.path) && !SKIP.test(f.path)).sort((a, b) => rank(a) - rank(b) || a.size - b.size)) { if (held + f.size > limits.text || (this.open && want.length >= OPEN_FILES)) { unread++; continue; } held += f.size; want.push(f); left.add(f); }
    const got = new Map(); await this.texts(id, branch, want, (f, t) => { got.set(f, t); left.delete(f); if (got.size - seen >= 50) { seen = got.size; onRead?.(got.size, want.length); } }, signal);
    return { entries: all.map(f => { const h = f.sha.slice(0, 16), t = got.get(f); return !f.size ? { path: f.path, size: 0, text: '', hash: h } : typeof t === 'string' ? { path: f.path, size: f.size, text: t, hash: h } : t ? toEntry(f.path, f.size, t, h) : { path: f.path, size: f.size, text: null, hash: h, big: !got.has(f) }; }), unread: unread + left.size };
  }

  /** One file, to show in the Source tab. */
  async text(item, path, signal) {
    if (item.kind === 'gist') { const g = await this.gist(item.id.slice(5), 'This gist', signal), f = g.files?.[path]; if (!f) throw new Trouble('That file is no longer in the gist.', 404); return f.content || ''; }
    if (!item.meta.private) return new TextDecoder().decode((await this.raw(item.id, item.meta.branch, path, signal)).subarray(0, 2e6));
    const res = await this.ask(`/repos/${item.id}/contents/${part(path)}${item.meta.branch ? `?ref=${encodeURIComponent(item.meta.branch)}` : ''}`, { accept: 'application/vnd.github.raw+json', what: 'This file', signal }); return (await res.text()).slice(0, 2e6);
  }
}
/** Runs a job for every item, a few at a time, and stops at the first one that fails. */
async function each(list, n, job, signal) { let i = 0, bad = false; await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (i < list.length && !bad) { if (signal?.aborted) throw signal.reason; try { await job(list[i++]); } catch (e) { bad = true; throw e; } } })); }

/* ---------- what a person can put on the map ---------- */
const repoMeta = r => ({ description: r.description || '', private: !!r.private, fork: !!r.fork, archived: !!r.archived, language: r.language || '', stars: r.stargazers_count || 0, forks: r.forks_count || 0, issues: r.open_issues_count || 0, pushed: r.pushed_at || '', created: r.created_at || '', branch: r.default_branch || '', homepage: r.homepage || '', licence: r.license?.spdx_id && r.license.spdx_id !== 'NOASSERTION' ? r.license.spdx_id : '', kb: r.size || 0, url: r.html_url || '', topics: r.topics || [], parent: r.parent?.full_name || '' });
const gistMeta = g => ({ title: (g.description || Object.keys(g.files || {})[0] || g.id).trim().slice(0, 80), description: g.description || '', private: !g.public, pushed: g.updated_at || '', created: g.created_at || '', url: g.html_url || '', files: Object.keys(g.files || {}).length, owner: g.owner?.login || '' });
const NAME = /^[\w.-]+$/, FULL = /^[\w.-]+\/[\w.-]+$/, GIST = /^(?:https?:\/\/)?gist\.github\.com\/(?:[\w-]+\/)?([0-9a-f]{8,40})(?:[/?#.].*)?$/i;

/**
 * Public work comes from the account's public pages. With a token, GitHub also lists whatever else that token
 * may see. With the GitHub button, private repositories come only from what the person chose on GitHub's own page. `mine` marks what belongs on a map of this account; the rest is listed but not ticked.
 * Secret gists are listed for anybody who is signed in, as far as GitHub lists them, and never ticked by themselves.
 * `chosen` is how many accounts the person has put Trunkline on at GitHub: 0 means that step was never done, -1 that GitHub did not say.
 */
export async function discover(gh, login, { extra = [] } = {}) {
  const found = new Map(), gists = new Map(), problems = [], me = login.toLowerCase(); let allowed = 0, chosen = -1;
  const add = (r, mine) => { if (!r?.full_name || r.disabled) return; const k = r.full_name.toLowerCase(), was = found.get(k); if (!was && r.private) allowed++; found.set(k, { kind: 'repo', id: r.full_name, meta: repoMeta(r), empty: r.size === 0 && !r.pushed_at, maybeEmpty: r.size === 0, mine: !!(was?.mine || mine || k.startsWith(me + '/')) }); }, addGist = (g, mine = true) => { if (g?.id) gists.set(g.id, { kind: 'gist', id: 'gist:' + g.id, meta: gistMeta(g), mine }); };
  const soft = (name, job) => job.catch(e => { if (e.status === 401 || e.status === 429) throw e; problems.push(`${name}: ${e.message}`); return []; });
  const jobs = [gh.all(`/users/${login}/repos?type=owner&sort=pushed`, 'The repository list').then(l => l.forEach(r => add(r, true))), soft('Gists', myGists(gh, login)).then(l => l.forEach(g => addGist(g, !!g.public)))];
  if (gh.app) jobs.push(soft('Private repositories', gh.all('/user/installations', 'The list of what you chose', { field: 'installations' }).then(l => { chosen = l.length; return l; })).then(l => Promise.all(l.filter(i => !i.suspended_at).map(async i => { for (const r of await soft(i.account?.login || 'Private repositories', gh.all(`/user/installations/${i.id}/repositories`, 'The list of what you chose', { field: 'repositories' }))) add(r, r.private); }))));
  else if (!gh.open) jobs.push(soft('Private repositories', gh.all('/user/repos?sort=pushed', 'The list of what this token may read')).then(l => l.forEach(r => add(r, gh.fine && r.private))));
  await Promise.all(jobs);
  for (const x of extra.slice(0, 20)) {
    const t = String(x).trim(), g = t.match(GIST), q = t.replace(/^https?:\/\/(www\.)?github\.com\//i, '').replace(/[?#].*$/, '').replace(/\/(tree|blob)\/.*$/, '').replace(/\.git$|\/+$/g, ''); if (!t) continue;
    try { if (g) addGist(await gh.gist(g[1].toLowerCase(), 'That gist')); else if (FULL.test(q)) add(await gh.json(`/repos/${q}`, q), true); else if (NAME.test(q)) (await account(gh, q)).forEach(r => add(r, true)); else problems.push(`"${t}" is not an account, an owner/repository name or a gist address.`); } catch (e) { if (e.status === 401 || e.status === 429) throw e; problems.push(e.message); }
  }
  const late = m => [...m.values()].sort((a, b) => (a.mine !== b.mine ? (a.mine ? -1 : 1) : a.meta.pushed < b.meta.pushed ? 1 : a.meta.pushed > b.meta.pushed ? -1 : a.id < b.id ? -1 : 1)); return { items: [...late(found), ...late(gists)], problems, allowed, chosen };
}
/** With a key GitHub's own list of somebody's gists can hold the secret ones. If it is kept from the key, the public list will do. */
async function myGists(gh, login) { if (!gh.open) try { return await gh.all('/gists', 'The gist list'); } catch (e) { if (e.status !== 404 && e.status !== 403) throw e; } return gh.all(`/users/${login}/gists`, 'The gist list'); }
/** An organisation's own list also holds the private repositories a token may see in it. */
async function account(gh, q) { if (!gh.open) try { return await gh.all(`/orgs/${q}/repos?sort=pushed`, `The organisation ${q}`); } catch (e) { if (e.status !== 404 && e.status !== 403) throw e; } return gh.all(`/users/${q}/repos?sort=pushed`, `The account ${q}`); }
export const parentOf = async (gh, id) => (await gh.json(`/repos/${id}`, id)).parent?.full_name || '';
