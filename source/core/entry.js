/** One file the way the analyser wants it. */
import { gitId } from './sha1.js';
export const MAX_READ = 1 << 20;            // a file above 1 MB is drawn by size but not read
const utf8 = new TextDecoder('utf-8', { ignoreBOM: true });

export function toEntry(path, size, bytes, hash) {
  if (!bytes) return { path, size, text: null, hash, big: true };
  if (!hash) { const g = gitId(size); g.update(bytes); hash = g.id(); }
  for (let i = 0; i < bytes.length && i < 8000; i++) if (bytes[i] === 0) return { path, size, text: null, hash };
  return { path, size, text: utf8.decode(bytes), hash };
}
