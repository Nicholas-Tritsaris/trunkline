// Builds data/sample.json from folders of git checkouts named owner+repo:
//   node tools/make-sample.mjs "Name of the map" out.json folder [sources.json]
import { readdirSync, writeFileSync, mkdirSync } from 'node:fs'; import { dirname } from 'node:path'; import { execFileSync } from 'node:child_process';
import { entriesFromDisk } from '../test/fromdisk.js'; import { analyse } from '../core/analyse.js'; import { TYPES } from '../core/langs.js';
const [, , name, out, root, texts] = process.argv, shards = [], source = {};
for (const d of readdirSync(root).sort()) {
  const id = d.replace('+', '/'), git = (...a) => { try { return execFileSync('git', ['-C', `${root}/${d}`, ...a], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return ''; } }, entries = entriesFromDisk(`${root}/${d}`), when = git('log', '-1', '--format=%cI');
  const shard = analyse({ id, meta: { url: `https://github.com/${id}`, branch: git('rev-parse', '--abbrev-ref', 'HEAD') || 'main', pushed: when ? new Date(when).toISOString() : '', private: false, fork: false } }, entries); shards.push(shard);
  if (texts && entries.length < 3000) { const t = source[id] = {}; for (const e of entries) if (e.text !== null && e.size < 60000 && !/lock|\.min\./.test(e.path)) t[e.path] = e.text; }
}
mkdirSync(dirname(out), { recursive: true }); writeFileSync(out, JSON.stringify({ format: 'trunkline-map', version: 1, name, saved: new Date().toISOString(), shards })); if (texts) writeFileSync(texts, JSON.stringify(source)); console.log(name, shards.length, 'repositories');
