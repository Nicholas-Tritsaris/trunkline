/** What a repository says about itself, in plain words, for the signs in the test drive. Nothing here is guessed: no words, no sign. */
const ENTITY = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', copy: '©', reg: '®', trade: '™', mdash: ', ', ndash: '-', hellip: '…' };
const entities = s => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(Math.min(0x10ffff, parseInt(e.replace(/^#x?/i, ''), /^#x/i.test(e) ? 16 : 10) || 32)) : ENTITY[e.toLowerCase()] ?? ' '));
/** One line, without control characters, tricks that turn text around, or emoji. */
export const plain = s => entities(String(s)).replace(/[\u0000-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufffd]/g, ' ').replace(/\p{Extended_Pictographic}[\ufe0f\u20e3]?|[\u{1f1e6}-\u{1f1ff}\u{1f3fb}-\u{1f3ff}\ufe0f\u20e3]/gu, m => (/[©®™]/.test(m) ? m : '')).replace(/\s+/g, ' ').trim();
/** Shortened at the end of a sentence if there is one, and otherwise between two words. */
export function shorten(s, max) {
  if (s.length <= max) return s; const cut = s.slice(0, max + 1), end = Math.max(...['. ', '! ', '? '].map(x => cut.lastIndexOf(x))); if (end > max * 0.45) return cut.slice(0, end + 1);
  return cut.slice(0, Math.max(cut.lastIndexOf(' '), max * 0.6)).replace(/[\s,;:(-]+$/, '') + '…';
}
/** From one of these headings on, a README tells how to use the project and no longer what it is. */
const HOW = /^(?: {0,3}#{1,6}[ \t]*(?:\W{0,4})|(?=.*\n[=-]{3,}[ \t]*$)|<h[1-6][^>]*>\s*)(install|usage|api\b|getting started|quick ?start|set ?up\b|requirements|prerequisites|(table of )?contents|licen[cs]e|contribut|develop|build|test)/im;
/** The first real sentence or two of a README: no badges, headings, pictures, lists, tables, addresses or code. */
export function opening(text, max = 240) {
  const t = String(text).slice(0, 40000).split(HOW)[0].replace(/\r\n?/g, '\n').replace(/^\ufeff?---\n[\s\S]*?\n---\n/, '').replace(/<!--[\s\S]*?-->/g, '').replace(/^( {0,3})(```|~~~)[\s\S]*?^ {0,3}\2.*$/gm, '\n\n').replace(/<(h[1-6]|table|ul|ol|pre|script|style|details|summary)\b[\s\S]*?<\/\1>/gi, '\n\n').replace(/<\/?(p|div|section|center|header)\b[^>]*>/gi, '\n\n').replace(/<br\s*\/?>/gi, ' ')
    .replace(/!\[[^\]]*\](\([^)]*\)|\[[^\]]*\])/g, '').replace(/^\s*\[[^\]]+\]:.*$/gm, '').replace(/\[\s*\](\([^)]*\)|\[[^\]]*\])/g, '').replace(/\[([^\]]+)\](\([^)]*\)|\[[^\]]*\])/g, '$1').replace(/<https?:[^>]*>/g, '').replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/^.*\n[ \t]*(={3,}|-{3,}|~{3,}|\^{3,})[ \t]*$/gm, '\n').replace(/^ {0,3}#{1,6}(\s.*)?$/gm, '\n').replace(/^[ \t]*([=\-*_~^#] ?){3,}[ \t]*$/gm, '\n').replace(/^\s*(\.\.|:\w+:).*$/gm, '\n').replace(/^( {4}|\t).*$/gm, '\n').replace(/^\s*>\s?(\[!\w+\].*)?/gm, '');
  let spare = '';
  for (const p of t.split(/\n\s*\n/)) {
    if (/^\s*([-*+•]|\d+[.)])\s|^\s*\|/.test(p)) continue;
    const s = plain(p.replace(/https?:\/\/\S+/g, '').replace(/(\*\*|__)(?=\S)([\s\S]*?\S)\1/g, '$2').replace(/(^|[\s(])[*_](?=\S)([^*_\n]*\S)[*_](?=[\s).,;:!?]|$)/g, '$1$2').replace(/`+([^`]*)`+/g, '$1').replace(/\\([\\`*_{}[\]()#+.!-])/g, '$1')).replace(/^[\s|·•:,-]+|[\s|·•-]+$/g, '').replace(/\s*:$/, '.'), words = s.match(/\p{L}[\p{L}\p{M}'’-]*/gu) || [];
    if (words.length >= 4 && words.join('').length >= 15 && !/^(table of contents|contents|this (project|repository|package|repo) is (no longer|not) maintained)/i.test(s)) return shorten(s, max); if (!spare && words.length >= 2) spare = shorten(s, max);
  }
  return spare;
}
const inTag = (t, re) => { const m = t.match(re); return m ? plain(m[1] ?? m[2] ?? '') : ''; };
/** The words and the file they come from: the README, then the project's own package list, then its start page. Null when none of them says anything. */
export function about(entries) {
  const at = new Map(); for (const e of entries) if (e.text !== null && e.text !== undefined && !(e.path.match(/\//g)?.length > 1)) at.set(e.path.toLowerCase(), e);
  const got = (e, s) => (s && /\p{L}/u.test(s) ? [shorten(s, 240), e.path.split('/').pop()] : null);
  for (const d of ['', '.github/', 'docs/']) for (const x of ['.md', '', '.markdown', '.mdx', '.rst', '.txt', '.adoc']) { const e = at.get(d + 'readme' + x), r = e && got(e, opening(e.text)); if (r) return r; }
  for (const f of ['package.json', 'composer.json']) { const e = at.get(f); if (e) try { const r = got(e, plain(JSON.parse(e.text).description || '')); if (r) return r; } catch { } }
  for (const f of ['pyproject.toml', 'cargo.toml', 'wally.toml', 'pubspec.yaml']) { const e = at.get(f), r = e && got(e, inTag(e.text, /^\s*description\s*[=:]\s*(?:"([^"\n]*)"|'?([^'"\n]+)'?)/m)); if (r) return r; }
  for (const f of ['index.html', 'docs/index.html', 'public/index.html', 'src/index.html']) { const e = at.get(f), r = e && (got(e, inTag(e.text, /<meta\s+(?:name|property)=["'](?:og:)?description["']\s+content=(?:"([^"]*)"|'([^']*)')/i)) || got(e, inTag(e.text, /<title[^>]*>([^<]*)<\/title>/i))); if (r) return r; }
  return null;
}
