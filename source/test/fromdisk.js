// Test helper: reads a git checkout the way the server reads a tarball.
import { execFileSync } from 'node:child_process';
import { readFileSync, lstatSync } from 'node:fs';
import { join } from 'node:path';
import { toEntry } from '../core/entry.js';
export function entriesFromDisk(dir) {
  let list = []; try { list = execFileSync('git', ['-C', dir, 'ls-files', '-z'], { maxBuffer: 1 << 28 }).toString().split('\0').filter(Boolean); } catch { }
  const out = [];
  for (const p of list) { try { const st = lstatSync(join(dir, p)); if (!st.isFile()) continue; out.push(toEntry(p, st.size, st.size <= 1 << 20 ? readFileSync(join(dir, p)) : null, '')); } catch { } }
  return out;
}
