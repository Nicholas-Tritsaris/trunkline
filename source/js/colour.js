/** Light syntax colouring for the source window: comments, strings, numbers and keywords. */
const KW = new Set('abstract and as async await begin bool break case catch char class const continue debugger def default defer del delete do double elif else elsif end enum except export extends extern false final finally float fn for foreach from func function get global go goto if impl implements import in instanceof int interface internal is lambda let local long loop match mod module mut namespace native new nil none nonlocal not null operator or override package pass private protected protocol pub public raise readonly ref register repeat require return self sealed set short signed sizeof static string struct super switch synchronized then this throw throws trait true try type typedef typeof undefined union unless unsigned until use using val var virtual void volatile when where while with yield None True False'.split(' '));
const HASH = new Set(['py', 'ruby', 'shell', 'yaml']), DASH = new Set(['lua', 'sql']), PLAIN = new Set(['doc', 'other']);
export function colourLine(text, type, state) {
  if (PLAIN.has(type)) return [['', text]]; const out = []; let i = 0, plain = ''; const push = (c, s) => { if (plain) { out.push(['', plain]); plain = ''; } out.push([c, s]); };
  const tag = type === 'html' || type === 'xml' || type === 'vue' || type === 'svelte', [open, close] = tag ? ['<!--', '-->'] : ['/*', '*/'];
  while (i < text.length) {
    if (state.block) { const e = text.indexOf(state.block, i); if (e < 0) { push('c', text.slice(i)); return out; } push('c', text.slice(i, e + state.block.length)); i = e + state.block.length; state.block = ''; continue; }
    const c = text[i];
    if (!HASH.has(type) && text.startsWith(open, i)) { state.block = close; continue; }
    if ((HASH.has(type) && c === '#') || (DASH.has(type) && text.startsWith('--', i)) || (!tag && !HASH.has(type) && type !== 'css' && text.startsWith('//', i) && text[i - 1] !== ':')) { push('c', text.slice(i)); return out; }
    if (c === '"' || c === "'" || c === '`') { let j = i + 1; while (j < text.length && text[j] !== c) { if (text[j] === '\\') j++; j++; } if (c === "'" && j >= text.length) { plain += c; i++; continue; } push('s', text.slice(i, j + 1)); i = j + 1; continue; }
    if (/[A-Za-z_$]/.test(c)) { let j = i + 1; while (j < text.length && /[\w$]/.test(text[j])) j++; const w = text.slice(i, j); if (tag && /[</]/.test(text[i - 1] || '')) push('k', w); else if (!tag && KW.has(w)) push('k', w); else plain += w; i = j; continue; }
    if (/\d/.test(c) && !/\w/.test(text[i - 1] || '')) { let j = i + 1; while (j < text.length && /[\w.]/.test(text[j])) j++; push('n', text.slice(i, j)); i = j; continue; }
    plain += c; i++;
  }
  if (plain) out.push(['', plain]); return out;
}
