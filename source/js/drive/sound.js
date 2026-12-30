/** Everything you hear, made on the spot: the engine, the road, the horn, the indicators and a bump. Silent until switched on, and never needed. */
export class Sound {
  constructor() {
    const A = window.AudioContext || window.webkitAudioContext; if (!A) throw new Error('no sound'); const c = this.c = new A(), out = this.out = c.createGain(); out.gain.value = 0; out.connect(c.destination);
    const osc = (type, gain, to) => { const o = c.createOscillator(), g = c.createGain(); o.type = type; g.gain.value = gain; o.connect(g); g.connect(to); o.start(); return o; }, low = this.low = c.createBiquadFilter(); low.type = 'lowpass'; low.frequency.value = 300; this.eng = c.createGain(); this.eng.gain.value = 0.2; low.connect(this.eng); this.eng.connect(out);
    this.a = osc('sawtooth', 0.5, low); this.b = osc('triangle', 0.7, low); this.d = osc('square', 0.16, low);
    const n = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = n.getChannelData(0); let v = 0; for (let i = 0; i < d.length; i++) { v = v * 0.96 + (Math.random() * 2 - 1) * 0.12; d[i] = v; } this.noise = n; const s = c.createBufferSource(); s.buffer = n; s.loop = true; this.road = c.createGain(); this.road.gain.value = 0; s.connect(this.road); this.road.connect(out); s.start();
  }
  on(yes) { if (yes) this.c.resume?.(); this.out.gain.setTargetAtTime(yes ? 0.32 : 0, this.c.currentTime, 0.12); this.live = yes; }
  run(rpm, throttle, v, grass) { if (!this.live) return; const t = this.c.currentTime, f = rpm / 60 * 2; this.a.frequency.setTargetAtTime(f, t, 0.05); this.b.frequency.setTargetAtTime(f / 2, t, 0.05); this.d.frequency.setTargetAtTime(f * 1.5, t, 0.05); this.low.frequency.setTargetAtTime(180 + rpm * 0.13 + throttle * 380, t, 0.08); this.eng.gain.setTargetAtTime(0.13 + throttle * 0.12, t, 0.08); this.road.gain.setTargetAtTime(Math.min(0.5, v * (grass ? 0.05 : 0.016)), t, 0.1); }
  tone(f, ms, gain = 0.2, type = 'square', at = 0) { if (!this.live) return; const { c } = this, o = c.createOscillator(), g = c.createGain(), t = c.currentTime + at; o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + 0.008); g.gain.setValueAtTime(gain, t + ms / 1000); g.gain.linearRampToValueAtTime(0.0001, t + ms / 1000 + 0.05); o.connect(g); g.connect(this.out); o.start(t); o.stop(t + ms / 1000 + 0.1); }
  horn() { this.tone(415, 260, 0.16, 'sawtooth'); this.tone(523, 260, 0.14, 'sawtooth'); }
  tick(high) { this.tone(high ? 2100 : 1500, 6, 0.10); }
  bump(k) { if (!this.live) return; const { c } = this, s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 240; s.buffer = this.noise; g.gain.setValueAtTime(Math.min(3, 0.8 + k * 0.5), c.currentTime); g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.28); s.connect(f); f.connect(g); g.connect(this.out); s.start(0, Math.random(), 0.3); }
  chime() { [659, 784, 988].forEach((f, i) => this.tone(f, 130, 0.10, 'triangle', i * 0.13)); }
  end() { this.c.close?.(); }
}
