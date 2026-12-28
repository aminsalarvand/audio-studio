export type FX = { cutoff: number; drive: number; low: number; mid: number; high: number; delay: number; time: number; reverb: number };
export const FLAT: FX = { cutoff: 20000, drive: 0, low: 0, mid: 0, high: 0, delay: 0, time: 0.3, reverb: 0 };

function impulse(ctx: AudioContext) {
  const len = ctx.sampleRate * 2.5;
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
  }
  return buf;
}

function createChain(ctx: AudioContext) {
  const input = ctx.createGain();
  const filter = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 20000 });
  const shaper = ctx.createWaveShaper();
  const low = new BiquadFilterNode(ctx, { type: "lowshelf", frequency: 200 });
  const mid = new BiquadFilterNode(ctx, { type: "peaking", frequency: 1000, Q: 1 });
  const high = new BiquadFilterNode(ctx, { type: "highshelf", frequency: 4000 });
  const out = ctx.createGain();
  const delay = ctx.createDelay(1);
  const feedback = new GainNode(ctx, { gain: 0.4 });
  const delayWet = new GainNode(ctx, { gain: 0 });
  const reverb = new ConvolverNode(ctx, { buffer: impulse(ctx) });
  const reverbWet = new GainNode(ctx, { gain: 0 });

  input.connect(filter).connect(shaper).connect(low).connect(mid).connect(high);
  high.connect(out);
  high.connect(delay).connect(delayWet).connect(out);
  delay.connect(feedback).connect(delay);
  high.connect(reverb).connect(reverbWet).connect(out);

  let lastDrive = -1;
  function apply(fx: FX) {
    const t = ctx.currentTime;
    filter.frequency.setTargetAtTime(fx.cutoff, t, 0.02);
    low.gain.setTargetAtTime(fx.low, t, 0.02);
    mid.gain.setTargetAtTime(fx.mid, t, 0.02);
    high.gain.setTargetAtTime(fx.high, t, 0.02);
    delay.delayTime.setTargetAtTime(fx.time, t, 0.05);
    delayWet.gain.setTargetAtTime(fx.delay, t, 0.02);
    reverbWet.gain.setTargetAtTime(fx.reverb, t, 0.02);
    if (fx.drive !== lastDrive) {
      lastDrive = fx.drive;
      const k = fx.drive * 30;
      shaper.curve = k === 0 ? null : Float32Array.from({ length: 1024 }, (_, i) => {
        const x = (i / 1023) * 2 - 1;
        return Math.tanh(k * x) / Math.tanh(k);
      });
    }
  }
  return { input, out, apply };
}

export function createEngine() {
  const ctx = new AudioContext();
  const player = new Audio();
  const music = createChain(ctx);
  const voice = createChain(ctx);
  const take = createChain(ctx); // effects for playing recordings
  take.out.connect(ctx.destination);
  const record = ctx.createMediaStreamDestination();
  const analyser = new AnalyserNode(ctx, { fftSize: 1024 });
  const monitor = new GainNode(ctx, { gain: 0 });
  const micGain = ctx.createGain();

  const fade = ctx.createGain();
  const level = ctx.createGain();
  ctx.createMediaElementSource(player).connect(fade).connect(level).connect(music.input);
  music.out.connect(ctx.destination);
  music.out.connect(record);
  music.out.connect(analyser);
  micGain.connect(voice.input);
  voice.out.connect(record);
  voice.out.connect(analyser);
  voice.out.connect(monitor).connect(ctx.destination);

  let stream: MediaStream | null = null;
  let source: MediaStreamAudioSourceNode | null = null;

  function micOff() {
    source?.disconnect();
    stream?.getTracks().forEach((t) => t.stop());
    source = null;
    stream = null;
  }

  // Move the song gain from `from` to `to` over a number of seconds.
  function ramp(from: number, to: number, seconds: number) {
    const t = ctx.currentTime;
    fade.gain.cancelScheduledValues(t);
    fade.gain.setValueAtTime(from, t);
    fade.gain.linearRampToValueAtTime(to, t + Math.max(seconds, 0.02));
  }

  return {
    take, fade, level, ramp, ctx, player, music, voice, record, analyser, monitor, micGain, micOff,
    async micOn() {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      source = ctx.createMediaStreamSource(stream);
      source.connect(micGain);
    },
    close() {
      micOff();
      player.pause();
      ctx.close();
    },
  };
}
export type Engine = ReturnType<typeof createEngine>;