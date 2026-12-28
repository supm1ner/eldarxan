export class Engine {
  private ctx?: AudioContext;
  private voices: OscillatorNode[] = [];
  private gain?: GainNode;
  private filter?: BiquadFilterNode;
  start() {
    if (!this.ctx) {
      const ctx = (this.ctx = new AudioContext());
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
  update(speed: number, gas: boolean, active: boolean) {
    const rev =
      0.16 +
      0.84 *
        (speed < 14 ? speed / 14 : 0.47 + (0.53 * ((speed - 14) % 12)) / 12);
    if (this.ctx && this.gain && this.filter) {
      const t = this.ctx.currentTime;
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
