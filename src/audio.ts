export class Engine {
  private ctx?: AudioContext;
  private voices: OscillatorNode[] = [];
  private gain?: GainNode;
  private filter?: BiquadFilterNode;
  private tyres?: GainNode;
  start() {
    if (!this.ctx) {
      const ctx = (this.ctx = new AudioContext());
      const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const samples = buffer.getChannelData(0);
      for (let i = 0; i < samples.length; i++)
        samples[i] = Math.random() * 2 - 1;
      const loop = ctx.createBufferSource(),
        band = ctx.createBiquadFilter();
      this.tyres = ctx.createGain();
      this.tyres.gain.value = 0;
      loop.buffer = buffer;
      loop.loop = true;
      band.type = "bandpass";
      band.frequency.value = 1240;
      band.Q.value = 2;
      loop.connect(band).connect(this.tyres).connect(ctx.destination);
      loop.start();
      this.gain = ctx.createGain();
      this.gain.gain.value = 0;
      this.filter = ctx.createBiquadFilter();
      this.filter.connect(this.gain).connect(ctx.destination);
      for (let i = 0; i < 3; i++) {
        const osc = ctx.createOscillator();
        osc.type = i === 0 ? "triangle" : "sawtooth";
        osc.connect(this.filter);
        osc.start();
        this.voices.push(osc);
      }
    }
    void this.ctx.resume();
  }
  update(speed: number, gas: boolean, active: boolean, slip = 0) {
    const rev =
      0.16 +
      0.84 *
        (speed < 14 ? speed / 14 : 0.47 + (0.53 * ((speed - 14) % 12)) / 12);
    if (this.ctx && this.gain && this.filter) {
      const t = this.ctx.currentTime;
      this.tyres?.gain.setTargetAtTime(
        active
          ? Math.max(0, Math.min(1, slip - 0.24)) *
              Math.min(1, speed / 9) *
              0.35
          : 0,
        t,
        0.045,
      );
      this.gain.gain.setTargetAtTime(
        active ? (gas ? 0.064 : 0.031) : 0,
        t,
        0.045,
      );
      this.filter.frequency.setTargetAtTime(
        130 + rev * (gas ? 640 : 270),
        t,
        0.08,
      );
      this.voices.forEach((v, i) =>
        v.frequency.setTargetAtTime(
          (25 + rev * 85) * [1, 2.01, 3.98][i],
          t,
          0.06,
        ),
      );
    }
    return rev;
  }
}
