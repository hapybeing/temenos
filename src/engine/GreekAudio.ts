import { REALMS } from '../data/realms';

export class GreekAudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private osc1: OscillatorNode | null = null;
  private osc2: OscillatorNode | null = null;
  private osc3: OscillatorNode | null = null;
  private nextNoteAt = 0;
  private lastTick = 0;
  public enabled = false;

  private init(): void {
    if (this.ctx) return;
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0;
    this.filter = this.ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 760;
    this.filter.Q.value = 1.1;

    const conv = this.ctx.createConvolver();
    const sr = this.ctx.sampleRate;
    const len = Math.floor(sr * 3.2);
    const ir = this.ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const data = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.7) * 0.45;
    }
    conv.buffer = ir;

    const dry = this.ctx.createGain(); dry.gain.value = 0.62;
    const wet = this.ctx.createGain(); wet.gain.value = 0.58;
    this.filter.connect(dry); this.filter.connect(conv); conv.connect(wet);
    dry.connect(this.master); wet.connect(this.master); this.master.connect(this.ctx.destination);

    const dGain = this.ctx.createGain(); dGain.gain.value = 0.068;
    const dLP = this.ctx.createBiquadFilter(); dLP.type = 'lowpass'; dLP.frequency.value = 390;
    this.osc1 = this.ctx.createOscillator(); this.osc1.type = 'triangle';
    this.osc2 = this.ctx.createOscillator(); this.osc2.type = 'sawtooth';
    this.osc3 = this.ctx.createOscillator(); this.osc3.type = 'sine';
    this.osc1.frequency.value = 130.81; this.osc2.frequency.value = 130.81 * 1.004; this.osc3.frequency.value = 130.81 * 1.5;
    this.osc1.connect(dLP); this.osc2.connect(dLP); this.osc3.connect(dLP);
    dLP.connect(dGain); dGain.connect(this.filter);
    this.osc1.start(); this.osc2.start(); this.osc3.start();
  }

  public setEnabled(on: boolean): void {
    if (on) { this.init(); if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume(); }
    this.enabled = on;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(on ? 0.58 : 0.0, this.ctx.currentTime, 0.35);
  }

  public pluck(freq: number, vol: number): void {
    if (!this.enabled || !this.ctx || !this.filter) return;
    const now = this.ctx.currentTime;
    const o1 = this.ctx.createOscillator(), o2 = this.ctx.createOscillator();
    const lp = this.ctx.createBiquadFilter(), env = this.ctx.createGain();
    o1.type = 'triangle'; o2.type = 'sine';
    o1.frequency.setValueAtTime(freq, now); o2.frequency.setValueAtTime(freq * 2.0, now);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(Math.min(4400, freq * 9), now);
    lp.frequency.exponentialRampToValueAtTime(freq * 1.3, now + 2.1);
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(vol, now + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 2.7);
    o1.connect(lp); o2.connect(lp); lp.connect(env); env.connect(this.filter);
    o1.start(now); o2.start(now); o1.stop(now + 2.8); o2.stop(now + 2.8);
  }

  public playChordBurst(realmIdx: number): void {
    if (!this.enabled || !this.ctx) return;
    const sc = REALMS[realmIdx].freqs;
    [0, 2, 4, 7].forEach((n, i) => window.setTimeout(() => this.pluck(sc[n] * (i === 3 ? 2.0 : 1.0), 0.13), i * 62));
  }

  public update(realmIdx: number, awaken: number, toothTicks: number): void {
    if (!this.enabled || !this.ctx || !this.osc1 || !this.osc2 || !this.osc3 || !this.filter) return;
    const now = this.ctx.currentTime;
    const r = REALMS[realmIdx];
    this.osc1.frequency.setTargetAtTime(r.droneHz, now, 0.55);
    this.osc2.frequency.setTargetAtTime(r.droneHz * 1.004, now, 0.55);
    this.osc3.frequency.setTargetAtTime(r.droneHz * 1.5, now, 0.55);
    this.filter.frequency.setTargetAtTime(660 + awaken * 2800, now, 0.22);
    if (now >= this.nextNoteAt) {
      const f = r.freqs[Math.floor(Math.random() * r.freqs.length)] * (Math.random() < 0.3 ? 2.0 : 1.0);
      this.pluck(f, 0.11 + awaken * 0.09);
      this.nextNoteAt = now + (0.6 - awaken * 0.28) + Math.random() * 0.65;
    }
    if (toothTicks !== this.lastTick) {
      this.lastTick = toothTicks;
      if (realmIdx === 2) this.pluck(r.freqs[4] * 4.0, 0.025);
    }
  }
}
