/* Web Audio blips. No sound is fine; the game must keep working without it. */

type AC = typeof AudioContext;

let ctx: AudioContext | null = null;
let audioDead = false;

export function audio(): AudioContext | null {
  if (audioDead || typeof window === "undefined") return null;
  try {
    if (!ctx) {
      const Ctor: AC | undefined =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: AC }).webkitAudioContext;
      if (!Ctor) {
        audioDead = true;
        return null;
      }
      ctx = new Ctor();
    }
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    audioDead = true;
    return null;
  }
}

/** Rising pop; pitch climbs with the current streak. */
export function blip(n: number) {
  const c = audio();
  if (!c) return;
  const t = c.currentTime;
  const base = 520 * Math.pow(1.055, Math.min(n, 14));
  const osc = c.createOscillator();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(base, t);
  osc.frequency.exponentialRampToValueAtTime(base * 1.5, t + 0.08);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.16, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
  osc.connect(g);
  g.connect(c.destination);
  osc.start(t);
  osc.stop(t + 0.2);
}

/** The alarm: a rising-falling two-tone siren. */
export function siren() {
  const c = audio();
  if (!c) return;
  const t = c.currentTime;
  const osc = c.createOscillator();
  osc.type = "sawtooth";
  const f = osc.frequency;
  f.setValueAtTime(400, t);
  for (let i = 0; i < 3; i++) {
    f.linearRampToValueAtTime(860, t + 0.25 + i * 0.5);
    f.linearRampToValueAtTime(400, t + 0.5 + i * 0.5);
  }
  const lp = c.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 2200;
  const g = c.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.2, t + 0.04);
  g.gain.setValueAtTime(0.2, t + 1.35);
  g.gain.linearRampToValueAtTime(0, t + 1.5);
  osc.connect(lp);
  lp.connect(g);
  g.connect(c.destination);
  osc.start(t);
  osc.stop(t + 1.55);
}

export function endSound(timeUp: boolean) {
  const c = audio();
  if (!c) return;
  const t = c.currentTime;
  const notes = timeUp ? [523, 659, 784, 1047] : [440, 370, 294, 220];
  notes.forEach((hz, i) => {
    const osc = c.createOscillator();
    osc.type = "triangle";
    osc.frequency.value = hz;
    const g = c.createGain();
    const s = t + i * 0.14;
    g.gain.setValueAtTime(0.0001, s);
    g.gain.exponentialRampToValueAtTime(0.16, s + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, s + 0.3);
    osc.connect(g);
    g.connect(c.destination);
    osc.start(s);
    osc.stop(s + 0.32);
  });
}
