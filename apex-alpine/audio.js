// Original 32-bar instrumental. All timing runs on the audio clock;
// the renderer only queues the next few beats and supplies telemetry.
const beat = 60 / 116;
const hz = (note) => 440 * 2 ** ((note - 69) / 12);
const chords = [
  [38, 53, 57, 60, 64],
  [34, 53, 57, 62, 65],
  [41, 53, 57, 60, 67],
  [36, 52, 55, 60, 62],
  [38, 53, 57, 60, 65],
  [34, 50, 53, 57, 60],
  [31, 50, 53, 58, 62],
  [36, 52, 55, 59, 62],
];

export function createAudio() {
  const ctx = new AudioContext();
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -12;
  limiter.ratio.value = 6;
  limiter.connect(ctx.destination);
  function gain(dest, level = 0) {
    const node = ctx.createGain();
    node.gain.value = level;
    node.connect(dest);
    return node;
  }
  function filter(dest, type, hz, q = 0.7) {
    const node = ctx.createBiquadFilter();
    node.type = type;
    node.frequency.value = hz;
    node.Q.value = q;
    node.connect(dest);
    return node;
  }
  const master = gain(limiter),
    motor = gain(master, 0.51),
    music = gain(master);
  const echo = ctx.createDelay();
  echo.delayTime.value = beat * 0.75;
  const stereo = ctx.createStereoPanner();
  stereo.pan.value = 0.42;
  stereo.connect(music);
  const repeats = filter(gain(stereo, 0.25), 'lowpass', 3100);
  echo.connect(repeats);
  repeats.connect(gain(echo, 0.75));
  const melodyPan = ctx.createStereoPanner();
  melodyPan.pan.value = -0.21;
  melodyPan.connect(music);
  const lead = gain(melodyPan, 0.88);
  lead.connect(echo);
  const pad = filter(music, 'lowpass', 1050);
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  function noise(dest) {
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(dest);
    source.start();
  }
  const hats = filter(music, 'highpass', 7900),
    snare = filter(music, 'bandpass', 1950, 0.75);
  const hiss = ctx.createGain();
  noise(hiss);
  function envelope(dest, t, attack, length, volume) {
    const amp = gain(dest);
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(volume, t + attack);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + length);
    return amp;
  }
  function note(dest, type, t, f, duration, volume, attack = 0.012, end = 0) {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f, t);
    if (end)
      osc.frequency.exponentialRampToValueAtTime(end, t + duration * 0.48);
    osc.connect(envelope(dest, t, attack, duration, volume));
    osc.start(t);
    osc.stop(t + duration + 0.01);
  }
  function percussion(dest, t, duration, volume) {
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(envelope(dest, t, 0.002, duration, volume));
    source.start(t, Math.random(), duration);
  }
  function score(step, t) {
    const bar = Math.floor(step / 8) % 32,
      tick = step % 8;
    const chord = chords[Math.floor(bar / 2) % 8];
    const breakdown = bar >= 16 && bar < 20;
    if (!tick) {
      for (const pitch of chord.slice(1)) {
        note(pad, 'triangle', t, hz(pitch), beat * 6, 0.052, 0.37);
        note(pad, 'sine', t, hz(pitch) * 1.004, beat * 5, 0.033, 0.23);
      }
    }
    if (!breakdown) {
      if (tick % 2 === 0) note(music, 'sine', t, 135, 0.33, 0.32, 0.003, 43);
      if (tick === 2 || tick === 6) {
        percussion(snare, t, 0.21, 0.26);
        note(music, 'triangle', t, 210, 0.16, 0.09, 0.003, 145);
      }
      if (tick % 2) percussion(hats, t, 0.12, 0.068);
      if (bar >= 8 && tick === 7)
        percussion(hats, t + beat * 0.25, 0.06, 0.044);
      if ([0, 3, 4, 6].includes(tick)) {
        const f = hz(chord[0] + (tick === 3 ? 12 : 0));
        note(music, 'triangle', t, f, 0.46, 0.165);
      }
    }
    const pattern =
      bar % 4 < 2 ? [1, 3, 2, 4, 3, 2, 4, 2] : [1, 2, 4, 3, 2, 4, 3, 2];
    if (!breakdown || tick % 4 === 0) {
      const f = hz(chord[pattern[tick]] + 12);
      note(lead, 'sine', t, f, 0.49, tick % 2 ? 0.052 : 0.082);
      note(lead, 'sine', t, f * 2.002, 0.18, 0.018);
    }
    if (bar >= 8 && tick % 3 === 0) {
      const melody = [
        69, 72, 76, 74, 72, 69, 67, 65, 69, 72, 77, 76, 74, 72, 67, 64,
      ];
      note(
        lead,
        'triangle',
        t,
        hz(melody[(bar * 2 + (tick === 6 ? 1 : 0)) % 16]),
        0.96,
        0.067,
        0.095,
      );
    }
  }

  // Distinct intake and exhaust harmonics, tuned to crank revolutions.
  function voice(harmonics) {
    const amp = gain(motor);
    const osc = ctx.createOscillator();
    const wave = ctx.createPeriodicWave(
      new Float32Array(harmonics.length),
      Float32Array.from(harmonics),
    );
    osc.setPeriodicWave(wave);
    osc.connect(amp);
    osc.start();
    return { osc, amp };
  }
  const low = voice([0, 0.48, 0.26, 1, 0.12, 0.09, 0.31, 0.05, 0.04, 0.16]);
  const intake = voice([0, 1, 0.32, 0.18, 0.11, 0.08, 0.05, 0.03]);
  const turbo = voice([0, 1, 0.13]);
  const road = gain(motor),
    tyres = gain(motor),
    air = gain(motor),
    impact = gain(motor);
  hiss.connect(filter(road, 'lowpass', 520));
  hiss.connect(filter(tyres, 'bandpass', 1280, 5));
  hiss.connect(filter(air, 'bandpass', 3800, 1));
  hiss.connect(filter(impact, 'lowpass', 180));
  let next = 0,
    step = 0,
    lastGear = 1,
    shift = 0,
    throttle = false,
    release = 0;
  function update({ live, mode, gear, rpm, speed, gas, slip, grass, hit }) {
    const t = ctx.currentTime;
    const set = (param, value, time = 0.055) =>
      param.setTargetAtTime(value, t, time);
    set(master.gain, live && mode !== 2 ? 0.72 : 0, 0.025);
    set(music.gain, mode === 0 ? 0.82 : 0, 0.08);
    if (!live || mode === 2) return;
    if (mode === 0) {
      if (next < t) next = t + 0.04;
      while (next < t + 0.32) {
        score(step++, next);
        next += beat / 2;
      }
    }
    if (gear !== lastGear) shift = t + 0.145;
    if (throttle && !gas && speed > 14) release = t + 0.34;
    throttle = gas;
    lastGear = gear;
    const load = gas && t > shift ? 1 : 0.24;
    const crank = 18 + rpm * 110 + Math.sin(t * 23) * 0.45;
    set(low.osc.frequency, crank);
    set(intake.osc.frequency, crank * 3.012);
    set(turbo.osc.frequency, 600 + rpm * 1590, 0.18);
    set(low.amp.gain, 0.081 + 0.065 * load);
    set(intake.amp.gain, 0.041 * load + 0.012);
    set(turbo.amp.gain, 0.013 * load * rpm, 0.12);
    set(air.gain, 0.014 * rpm * load + Math.max(0, release - t) * 0.4);
    set(road.gain, speed * (grass ? 0.006 : 0.0013));
    set(
      tyres.gain,
      Math.min(speed / 14, 1) * Math.max(0, Math.abs(slip) - 0.04) * 0.84,
    );
    set(impact.gain, hit * 2.3, 0.014);
  }
  return {
    resume: () => ctx.resume(),
    silence: () => {
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.setTargetAtTime(0, ctx.currentTime, 0.01);
    },
    update,
  };
}
