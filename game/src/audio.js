// Sound, synthesised with WebAudio: an engine hum that follows the throttle,
// a chime for rings and stars, a thud for storm hits and a little fanfare for
// the landing. No audio files, nothing loaded. Starts on the first user
// gesture (browser policy); M mutes.

export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let muted = false;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    engineOsc.connect(filter).connect(engineGain).connect(ctx.destination);
    engineOsc.start();
    return true;
  }

  function tone(freq, dur, type = 'sine', gain = 0.16, slideTo = null, delay = 0) {
    if (muted || !ensure()) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  return {
    unlock() { if (!muted) ensure(); },
    setMuted(v) {
      muted = v;
      if (engineGain && ctx) engineGain.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
    },
    get muted() { return muted; },
    /** Engine hum: pitch and volume follow throttle and airspeed. */
    engine(throttle, speed, flying) {
      if (!ctx || muted) return;
      const t = ctx.currentTime;
      engineOsc.frequency.setTargetAtTime(52 + throttle * 68 + speed * 0.35, t, 0.08);
      engineGain.gain.setTargetAtTime(flying ? 0.028 + throttle * 0.035 : 0, t, 0.1);
    },
    ring(centre) {
      tone(880, 0.28, 'sine', 0.18);
      tone(1318, 0.34, 'sine', 0.15, null, 0.07);
      if (centre > 0.75) tone(1760, 0.4, 'sine', 0.14, null, 0.15);
    },
    star() { tone(1568, 0.18, 'triangle', 0.13, 2093); },
    miss() { tone(330, 0.3, 'sine', 0.1, 220); },
    thud() {
      tone(90, 0.35, 'sine', 0.3, 45);
      tone(1400, 0.08, 'square', 0.05, 700);
    },
    warning() { tone(1046, 0.12, 'square', 0.06); },
    touchdown(gentle) {
      tone(196, 0.25, 'sine', 0.2, 130);
      if (gentle) [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.4, 'triangle', 0.14, null, 0.12 + i * 0.11));
    },
    crash() { tone(160, 0.7, 'sawtooth', 0.22, 40); },
  };
}
