// Synthesised train sounds that follow speed, power and braking
function makeSound() {
  let ctx, master, engine, engineTone, engineGain, roll, rollGain, squeal, rainGain, noise;
  let joint = 0, muted = false;
  const node = (type, props) => Object.assign(ctx[type](), props);
  const gain = (v, to) => { const g = node('createGain'); g.gain.value = v; g.connect(to); return g; };
  function hiss(type, freq, out) {
    const s = node('createBufferSource', { buffer: noise, loop: true });
    const f = node('createBiquadFilter', { type });
    f.frequency.value = freq;
    s.connect(f).connect(out);
    s.start();
    return f;
  }
  const set = (p, v) => p.setTargetAtTime(v, ctx.currentTime, .12);
  function clack(delay, level) {
    const s = node('createBufferSource', { buffer: noise }), f = node('createBiquadFilter', { type: 'bandpass' });
    const g = gain(0, master), t = ctx.currentTime + delay;
    f.frequency.value = 900;
    g.gain.setValueAtTime(level, t);
    g.gain.exponentialRampToValueAtTime(.001, t + .09);
    s.connect(f).connect(g);
    s.start(t, Math.random(), .1);
  }
  return {
    start() {
      if (ctx) return ctx.resume();
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      ctx = new Audio();
      master = gain(muted ? 0 : .7, ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      engineGain = gain(.08, master);
      engineTone = node('createBiquadFilter', { type: 'lowpass' });
      engineTone.connect(engineGain);
      engine = [1, 1.51].map(m => {
        const o = node('createOscillator', { type: 'sawtooth' });
        o.frequency.value = 42 * m;
        o.connect(engineTone);
        o.start();
        return { o, m };
      });
      rollGain = gain(0, master);
      roll = hiss('lowpass', 300, rollGain);
      squeal = gain(0, master);
      const o = node('createOscillator');
      o.frequency.value = 2350;
      o.connect(squeal);
      o.start();
      rainGain = gain(0, master);
      hiss('highpass', 2500, rainGain);
    },
    pause() { if (ctx) ctx.suspend(); },
    toggle() {
      muted = !muted;
      if (master) set(master.gain, muted ? 0 : .7);
      return muted;
    },
    update(pos, speed, lever, rain) {
      if (!ctx || ctx.state !== 'running') return;
      const power = Math.max(0, lever), braking = Math.max(0, -lever);
      engine.forEach(e => set(e.o.frequency, (40 + power * 13 + speed * .7) * e.m));
      set(engineTone.frequency, 160 + power * 130);
      set(engineGain.gain, .07 + power * .025);
      set(roll.frequency, 200 + speed * 35);
      set(rollGain.gain, Math.min(.5, speed * .018));
      set(squeal.gain, braking && speed > .3 && speed < 9 ? .006 * braking : 0);
      set(rainGain.gain, rain ? .07 : 0);
      const next = Math.floor(pos / 18);
      if (next !== joint && speed > .5) {
        const level = Math.min(.5, .12 + speed * .012);
        clack(0, level);
        clack(Math.min(.3, 1.8 / speed), level * .7);
      }
      joint = next;
    }
  };
}
