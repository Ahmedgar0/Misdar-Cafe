let ctx: AudioContext | null = null;

/** طرقتان على خشب: صوت طبيعي قصير بلا نغمة. أول استدعاء يجب أن يكون من ضغطة ليأذن المتصفح بالصوت */
export function knock(volume = 3.2) {
  try {
    ctx ??= new AudioContext();
    void ctx.resume();
    [0, 0.17].forEach((at) => {
      const c = ctx!;
      const len = Math.floor(c.sampleRate * 0.09);
      const buf = c.createBuffer(1, len, c.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.12));
      const src = c.createBufferSource();
      const f = c.createBiquadFilter();
      const g = c.createGain();
      src.buffer = buf; f.type = 'lowpass'; f.frequency.value = 520; f.Q.value = 2; g.gain.value = volume;
      src.connect(f).connect(g).connect(c.destination);
      src.start(c.currentTime + at);
    });
  } catch { /* الصوت غير متاح */ }
}
