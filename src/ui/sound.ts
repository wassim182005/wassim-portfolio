/**
 * Procedural score, no audio files: desert wind, a sparse plucked guitar in E Phrygian dominant
 * (the scale shared by Spaghetti-Western guitar and Maghrebi music), crickets and fire at night.
 * Starts only after the visitor turns it on.
 */
export class Score {
  private ctx: AudioContext;
  private master: GainNode;
  private wind: GainNode;
  private night: GainNode;
  private verb: ConvolverNode;
  private plucks: AudioBuffer[] = [];
  private timer = 0;
  private sleep = 0;            // pending suspend after a fade-out
  private progress = 0;
  private last = -1;

  constructor() {
    this.ctx = new AudioContext();
    const c = this.ctx;
    this.master = c.createGain(); this.master.gain.value = 0; this.master.connect(c.destination);
    this.verb = c.createConvolver(); this.verb.buffer = this.impulse(3.2);
    const wet = c.createGain(); wet.gain.value = 0.55; this.verb.connect(wet).connect(this.master);

    // wind: looping noise through a wandering band-pass
    const noise = c.createBuffer(1, c.sampleRate * 3, c.sampleRate);
    const d = noise.getChannelData(0);
    let b = 0;
    for (let i = 0; i < d.length; i++) { b = 0.985 * b + 0.015 * (Math.random() * 2 - 1); d[i] = b * 6; }
    const src = c.createBufferSource(); src.buffer = noise; src.loop = true;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 420; bp.Q.value = 0.8;
    const lfo = c.createOscillator(); lfo.frequency.value = 0.07;
    const lfoGain = c.createGain(); lfoGain.gain.value = 260; lfo.connect(lfoGain).connect(bp.frequency);
    this.wind = c.createGain(); this.wind.gain.value = 0.32;
    src.connect(bp).connect(this.wind).connect(this.master);
    src.start(); lfo.start();

    // night: crickets (amplitude-modulated tones) and fire crackle
    this.night = c.createGain(); this.night.gain.value = 0; this.night.connect(this.master);
    for (const [f, trill, rest] of [[4300, 17, 0.55], [4720, 13.5, 0.38]]) {
      const o = c.createOscillator(); o.frequency.value = f;
      const am = c.createGain(); am.gain.value = 0.009;              // trill: pulses between 0 and 0.018
      const chirp = c.createOscillator(); chirp.type = 'square'; chirp.frequency.value = trill;
      const depth = c.createGain(); depth.gain.value = 0.009;
      chirp.connect(depth).connect(am.gain);
      const gate = c.createGain(); gate.gain.value = 0.5;            // pauses between trills
      const slow = c.createOscillator(); slow.type = 'square'; slow.frequency.value = rest;
      const slowDepth = c.createGain(); slowDepth.gain.value = 0.5;
      slow.connect(slowDepth).connect(gate.gain);
      o.connect(am).connect(gate).connect(this.night);
      o.start(); chirp.start(); slow.start();
    }
    const crackle = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const cd = crackle.getChannelData(0);
    for (let i = 0; i < cd.length; i++) cd[i] = Math.random() < 0.0009 ? (Math.random() * 2 - 1) * 0.9 : cd[i - 1] ? cd[i - 1] * 0.82 : 0;
    const cs = c.createBufferSource(); cs.buffer = crackle; cs.loop = true;
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 900;
    const cg = c.createGain(); cg.gain.value = 0.5;
    cs.connect(hp).connect(cg).connect(this.night); cs.start();

    // pre-render plucked strings (Karplus–Strong)
    const E2 = 82.41;
    const scale = [0, 1, 4, 5, 7, 8, 10]; // Phrygian dominant
    const freqs: number[] = [];
    for (const oct of [1, 2]) for (const s of scale) freqs.push(E2 * Math.pow(2, oct + s / 12));
    this.plucks = freqs.map(f => this.pluck(f));
  }

  private impulse(sec: number): AudioBuffer {
    const c = this.ctx, len = Math.floor(c.sampleRate * sec);
    const buf = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
    }
    return buf;
  }

  private pluck(freq: number): AudioBuffer {
    const c = this.ctx, sr = c.sampleRate, len = Math.floor(sr * 3.2);
    const buf = c.createBuffer(1, len, sr), d = buf.getChannelData(0);
    const period = Math.round(sr / freq);
    const ring = new Float32Array(period);
    for (let i = 0; i < period; i++) ring[i] = Math.random() * 2 - 1;
    let idx = 0, prev = 0;
    for (let i = 0; i < len; i++) {
      const cur = ring[idx];
      const next = 0.996 * 0.5 * (cur + prev);
      prev = cur; ring[idx] = next; d[i] = cur * 0.5;
      idx = (idx + 1) % period;
    }
    return buf;
  }

  private play() {
    const c = this.ctx;
    // a slow random walk over the scale, resolving to E now and then
    let i = this.last < 0 ? 0 : this.last + Math.round((Math.random() - 0.5) * 4);
    if (Math.random() < 0.18) i = Math.random() < 0.5 ? 0 : 7;
    i = Math.max(0, Math.min(this.plucks.length - 1, i));
    this.last = i;
    const notes = Math.random() < 0.25 ? [i, Math.min(this.plucks.length - 1, i + 2)] : [i];
    notes.forEach((n, k) => {
      const s = c.createBufferSource(); s.buffer = this.plucks[n];
      const g = c.createGain(); g.gain.value = 0.16;
      const pan = c.createStereoPanner(); pan.pan.value = (Math.random() - 0.5) * 0.6;
      s.connect(g).connect(pan);
      pan.connect(this.master); pan.connect(this.verb);
      s.start(c.currentTime + k * 0.06);
    });
    const night = this.progress > 0.9;
    this.timer = window.setTimeout(() => this.play(), (night ? 3800 : 2200) + Math.random() * 3200);
  }

  /** For tests: what the audio hardware is doing. */
  get state() { return this.ctx.state; }

  async start() {
    clearTimeout(this.sleep);     // a quick off/on must not be put to sleep by the earlier off
    await this.ctx.resume();
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(0.7, t, 0.8);
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.play(), 600);
  }

  stop() {
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(0, t, 0.25);
    clearTimeout(this.timer); clearTimeout(this.sleep);
    this.sleep = window.setTimeout(() => void this.ctx.suspend(), 1200);
  }

  setProgress(p: number) {
    this.progress = p;
    const t = this.ctx.currentTime;
    const nightAmt = Math.min(1, Math.max(0, (p - 0.84) / 0.12));
    this.night.gain.setTargetAtTime(nightAmt * 0.9, t, 0.5);
    this.wind.gain.setTargetAtTime(0.34 - nightAmt * 0.18, t, 0.5);
  }
}
