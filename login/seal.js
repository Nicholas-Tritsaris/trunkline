/** Sealed notes: encrypted with a key only this service can work out, so nobody can read one, change one or make one up. */
const text = new TextEncoder(), plain = new TextDecoder();
export const pack = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unpack = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
export const random = (n = 32) => pack(crypto.getRandomValues(new Uint8Array(n)));
export const sha256 = async s => pack(await crypto.subtle.digest('SHA-256', text.encode(s)));

/** A new app secret gives a new key. */
export async function keyFrom(secret) {
  const base = await crypto.subtle.importKey('raw', text.encode(secret), 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: text.encode('trunkline login 1') }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
/** `purpose` is locked in, so a note made for one job is refused for another. It stops working after `seconds`. */
export async function seal(key, purpose, value, seconds) {
  const iv = crypto.getRandomValues(new Uint8Array(12)), body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: text.encode(purpose) }, key, text.encode(JSON.stringify({ until: Date.now() + seconds * 1000, value })))), out = new Uint8Array(12 + body.length);
  out.set(iv); out.set(body, 12); return pack(out);
}
export async function unseal(key, purpose, sealed) {
  try { const b = unpack(sealed), o = JSON.parse(plain.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(0, 12), additionalData: text.encode(purpose) }, key, b.subarray(12)))); return o.until > Date.now() ? o.value : null; } catch { return null; }
}
/** Compares without giving away how much matched. */
export async function same(a, b) { if (!a || !b) return false; const [x, y] = await Promise.all([a, b].map(async s => new Uint8Array(await crypto.subtle.digest('SHA-256', text.encode(s))))); let d = 0; for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i]; return d === 0; }
