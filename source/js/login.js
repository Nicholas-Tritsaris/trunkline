/**
 * The page's side of "Sign in with GitHub". The other side is ../../login, a small service on Cloudflare.
 * A small window goes to the service, on to GitHub and back to signed-in.html, which passes a ticket to this page. The
 * ticket is only any use together with a word made up here, so nobody who sees it on the way can do anything with it.
 */
/* global __LOGIN__ */
export const LOGIN = typeof __LOGIN__ === 'undefined' ? '' : __LOGIN__;
const pack = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), random = n => pack(crypto.getRandomValues(new Uint8Array(n)));
const ask = (path, body, ms = 20000) => fetch(LOGIN + path, { method: body === undefined ? 'GET' : 'POST', body, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', keepalive: path === '/out', signal: AbortSignal.timeout(ms) });
const started = new Map(); let next = null;

/** The next sign-in's word is made ahead of time, because browsers only let a page open a window straight after a press. */
async function prepare() { const verifier = random(48), tab = random(16); next = { verifier, tab, print: pack(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))) }; }
/** Whether the login is switched on and answering. Until it is, the page works with tokens alone and says nothing about it. */
export async function service() {
  if (!LOGIN || !globalThis.crypto?.subtle) return null;
  try { const s = await (await ask('/status', undefined, 10000)).json(); if (s.ready !== true || !/^https:\/\/github\.com\/apps\/[\w-]+\/installations\/new$/.test(s.choose)) return null; await prepare(); return { choose: s.choose }; } catch { return null; }
}
/** Opens the small window. False when the browser would not. */
export function openLogin() {
  if (!next) return false; const { verifier, tab, print } = next, w = window.open(`${LOGIN}/in?${new URLSearchParams({ c: print, n: tab, at: location.host })}`, '_blank', 'popup,width=600,height=760'); if (!w) return false;
  started.set(tab, verifier); next = null; prepare(); return true;
}
export const isOurs = tab => started.has(tab);
/** Swaps the ticket for a read-only key. Each sign-in can do this once. */
export async function collect(tab, ticket) {
  const verifier = started.get(tab); started.clear(); let res, j; try { res = await ask('/token', JSON.stringify({ ticket, verifier })); j = await res.json(); } catch { throw new Error('The sign-in service did not answer. Press the button to try again.'); }
  if (!res.ok || !/^gh[a-z]_\w{20,300}$/.test(j.token)) throw new Error(j.error || 'The sign-in did not finish. Press the button to try again.'); return j.token;
}
export const drop = tab => started.delete(tab);
/** Tells GitHub to cancel the key. True when GitHub has. */
export async function cancel(token) { try { return (await (await ask('/out', token, 4000)).json()).ended === true; } catch { return false; } }
