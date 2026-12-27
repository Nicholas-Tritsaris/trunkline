/** SHA-1 a piece at a time. Browsers only offer it for data that is already whole, and archives arrive in pieces. */
export class Sha1 {
  constructor() { this.h = new Int32Array([0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0]); this.w = new Int32Array(80); this.block = new Uint8Array(64); this.fill = 0; this.total = 0; }

  update(data) {
    this.total += data.length; let at = 0;
    if (this.fill) {
      const take = Math.min(64 - this.fill, data.length); this.block.set(data.subarray(0, take), this.fill); this.fill += take; at = take;
      if (this.fill < 64) return this; this.round(this.block, 0); this.fill = 0;
    }
    for (; at + 64 <= data.length; at += 64) this.round(data, at);
    if (at < data.length) { this.block.set(data.subarray(at)); this.fill = data.length - at; }
    return this;
  }

  round(d, at) {
    const { w, h } = this; let i = 0;
    for (; i < 16; i++, at += 4) w[i] = (d[at] << 24) | (d[at + 1] << 16) | (d[at + 2] << 8) | d[at + 3];
    for (; i < 80; i++) { const x = w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]; w[i] = (x << 1) | (x >>> 31); }
    let a = h[0], b = h[1], c = h[2], e = h[3], f = h[4], t;
    for (i = 0; i < 20; i++) { t = (((a << 5) | (a >>> 27)) + ((b & c) | (~b & e)) + f + w[i] + 0x5a827999) | 0; f = e; e = c; c = (b << 30) | (b >>> 2); b = a; a = t; }
    for (; i < 40; i++) { t = (((a << 5) | (a >>> 27)) + (b ^ c ^ e) + f + w[i] + 0x6ed9eba1) | 0; f = e; e = c; c = (b << 30) | (b >>> 2); b = a; a = t; }
    for (; i < 60; i++) { t = (((a << 5) | (a >>> 27)) + ((b & c) | (b & e) | (c & e)) + f + w[i] + 0x8f1bbcdc) | 0; f = e; e = c; c = (b << 30) | (b >>> 2); b = a; a = t; }
    for (; i < 80; i++) { t = (((a << 5) | (a >>> 27)) + (b ^ c ^ e) + f + w[i] + 0xca62c1d6) | 0; f = e; e = c; c = (b << 30) | (b >>> 2); b = a; a = t; }
    h[0] = (h[0] + a) | 0; h[1] = (h[1] + b) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + e) | 0; h[4] = (h[4] + f) | 0;
  }

  hex() {
    const bits = this.total * 8, pad = new Uint8Array((this.fill < 56 ? 64 : 128) - this.fill), v = new DataView(pad.buffer);
    pad[0] = 0x80; v.setUint32(pad.length - 8, Math.floor(bits / 2 ** 32)); v.setUint32(pad.length - 4, bits >>> 0); this.update(pad);
    return Array.from(this.h, x => (x >>> 0).toString(16).padStart(8, '0')).join('');
  }
}

const text = new TextEncoder();
/** The start of the id git gives a file, so the same file matches across repositories. Feed it the file, then call id(). */
export function gitId(size) { const s = new Sha1().update(text.encode(`blob ${size}\0`)); return { update: d => { s.update(d); }, id: () => s.hex().slice(0, 16) }; }
