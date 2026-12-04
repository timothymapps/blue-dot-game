import { CHASE_SPEED, MAX_LIVES, MODES, type Mode, type ModeConfig } from "./modes";
import { audio, blip, endSound, siren } from "./sound";

/*
 * The dot engine. Dots are plain DOM nodes inside the playfield so the CSS
 * pop / wobble / burst animations stay cheap; React only owns the HUD and
 * the overlays and hears about changes through these hooks.
 */
export interface EngineHooks {
  onScore(score: number): void;
  onLives(lives: number): void;
  /** `rush` is true during HARD mode's fast finish. */
  onTime(timeLeft: number, rush: boolean): void;
  onEnd(timeUp: boolean, score: number, mode: Mode): void;
}

interface Dot {
  el: HTMLDivElement;
  red: boolean;
  x: number;
  y: number;
  size: number;
  dead: boolean;
  /** A trick blue dot, or the red dot that covers one. Never chases or gets chased. */
  trick: boolean;
  expiresAt: number;
  /** Life timer plus any trick-phase timers; all cleared when the dot goes. */
  timers: ReturnType<typeof setTimeout>[];
}

/** How often (ms) HARD mode tries to send a new blue dot after a red one. */
const CHASE_PICK_EVERY = 700;
/** A blue dot needs at least this much life left (ms) to be worth chasing with. */
const CHASE_MIN_LIFE = 600;

export function createEngine(field: HTMLDivElement, alarmEl: HTMLDivElement, hooks: EngineHooks) {
  let mode: Mode = "easy";
  let cfg: ModeConfig = MODES.easy;
  let running = false;
  let score = 0;
  let lives = MAX_LIVES;
  let timeLeft = cfg.seconds;
  let elapsed = 0;
  let streak = 0;
  let spawnTimer: ReturnType<typeof setTimeout> | undefined;
  let clockTimer: ReturnType<typeof setInterval> | undefined;
  let rafId = 0;
  const dots = new Set<Dot>();

  /* chaser state (HARD mode) */
  let chaser: Dot | null = null;
  let target: Dot | null = null;
  let lastFrame = 0;
  let lastPick = 0;

  /** Elapsed-second marks at which the next spawn becomes a trick blue dot. */
  let trickTimes: number[] = [];

  const inRush = () => cfg.rushSeconds > 0 && timeLeft <= cfg.rushSeconds;

  /**
   * Spread the round's trick dots over the time before the rush: one random
   * moment in each equal slice of [3 s, rushStart - 3 s].
   */
  function scheduleTricks() {
    trickTimes = [];
    const from = 3;
    const to = cfg.seconds - cfg.rushSeconds - 3;
    const slice = (to - from) / Math.max(cfg.tricks, 1);
    for (let i = 0; i < cfg.tricks; i++) {
      trickTimes.push(Math.round(from + slice * i + Math.random() * slice * 0.8));
    }
  }

  function setScore(v: number) {
    score = v;
    hooks.onScore(score);
  }

  function raiseAlarm() {
    siren();
    if (navigator.vibrate) navigator.vibrate([180, 90, 180, 90, 320]);
    alarmEl.classList.remove("on");
    void alarmEl.offsetWidth; /* restart the flash animation */
    alarmEl.classList.add("on");
  }
  const onAlarmEnd = () => alarmEl.classList.remove("on");
  alarmEl.addEventListener("animationend", onAlarmEnd);

  function difficulty() {
    const p = Math.min(elapsed / cfg.seconds, 1); /* 0 -> 1 over the round */
    return {
      gap: 820 - 420 * p, /* ms between spawns */
      life: 1900 - 750 * p, /* ms a dot sticks around */
      red: 0.22 + 0.16 * p, /* chance a dot is red */
    };
  }

  function floatText(txt: string, x: number, y: number, color: string) {
    const f = document.createElement("div");
    f.className = "float";
    f.textContent = txt;
    f.style.left = `${x}px`;
    f.style.top = `${y}px`;
    f.style.color = color;
    field.appendChild(f);
    setTimeout(() => f.remove(), 720);
  }

  function retire(dot: Dot) {
    dot.dead = true;
    dot.timers.forEach(clearTimeout);
    dots.delete(dot);
    if (dot === chaser) chaser = null;
    if (dot === target) target = null;
  }

  /** Build one dot, wire up its tap and expiry, and put it on the field. */
  function makeDot(red: boolean, x: number, y: number, size: number, life: number, trick: boolean): Dot {
    const el = document.createElement("div");
    el.className = `dot ${red ? "red" : "blue"}`;
    el.style.width = `${size}px`;
    el.style.height = `${size}px`;
    el.style.fontSize = `${size}px`;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;

    const dot: Dot = {
      el, red, x, y, size, trick,
      dead: false,
      expiresAt: performance.now() + life,
      timers: [],
    };
    dot.timers.push(
      setTimeout(() => {
        if (dot.dead) return;
        retire(dot);
        el.classList.add("leaving");
        setTimeout(() => el.remove(), 240);
        if (!red) streak = 0; /* missing a blue dot breaks the streak */
      }, life),
    );

    el.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      if (dot.dead || !running) return;
      retire(dot);
      el.classList.add("burst");
      setTimeout(() => el.remove(), 320);

      const cx = dot.x + size / 2;
      const cy = dot.y + size / 2;
      if (red) {
        lives--;
        streak = 0;
        hooks.onLives(lives);
        raiseAlarm();
        setScore(Math.max(0, score - 2));
        floatText("-2", cx, cy, "#b91c1c");
        if (lives <= 0) stop(false);
      } else {
        streak++;
        setScore(score + 1);
        blip(streak);
        floatText("+1", cx, cy, "#1d4ed8");
      }
    });

    dots.add(dot);
    field.appendChild(el);
    return dot;
  }

  /**
   * HARD mode trick dot. Its life is split into fifths:
   *   1st fifth      - the blue dot shakes (the warning)
   *   2nd-3rd fifths - a red dot sits exactly on top of it
   *   4th-5th fifths - the red dot is gone; the blue one is safe again
   */
  function armTrick(blue: Dot, life: number) {
    const fifth = life / 5;
    blue.el.classList.add("shake");
    blue.timers.push(setTimeout(() => blue.el.classList.remove("shake"), fifth));
    blue.timers.push(
      setTimeout(() => {
        if (blue.dead || !running) return;
        const cover = makeDot(true, blue.x, blue.y, blue.size, 2 * fifth, true);
        cover.el.classList.add("cover");
      }, fifth),
    );
  }

  function spawn() {
    if (!running) return;
    const d = difficulty();
    const w = field.clientWidth;
    const h = field.clientHeight;
    const size = Math.max(54, Math.min(Math.min(w, h) * 0.145, 112));

    /* a scheduled trick turns this spawn into a trick blue dot (never during the rush) */
    const trick = trickTimes.length > 0 && elapsed >= trickTimes[0] && !inRush();
    if (trick) trickTimes.shift();
    const red = !trick && Math.random() < d.red;

    const x = Math.random() * Math.max(0, w - size);
    const y = Math.random() * Math.max(0, h - size);
    let life = red ? d.life * 1.1 : d.life;
    if (!red && inRush()) life *= cfg.rushLife; /* HARD: blue dots vanish faster at the end */

    const dot = makeDot(red, x, y, size, life, trick);
    if (trick) armTrick(dot, life);

    spawnTimer = setTimeout(spawn, d.gap);
  }

  /* ---------- HARD mode: a random blue dot drifts toward a red one ---------- */
  function pickRandom<T>(arr: T[]): T | null {
    return arr.length ? arr[Math.floor(Math.random() * arr.length)] : null;
  }

  function liveReds() {
    return [...dots].filter((d) => d.red && !d.dead && !d.trick);
  }

  function tick(now: number) {
    if (!running) return;
    const dt = Math.min((now - lastFrame) / 1000, 0.05);
    lastFrame = now;

    if (!chaser && now - lastPick >= CHASE_PICK_EVERY) {
      lastPick = now;
      const blues = [...dots].filter((d) => !d.red && !d.dead && !d.trick && d.expiresAt - now > CHASE_MIN_LIFE);
      const blue = pickRandom(blues);
      const red = pickRandom(liveReds());
      if (blue && red) {
        chaser = blue;
        target = red;
      }
    }

    if (chaser) {
      if (!target) target = pickRandom(liveReds()); /* old target left: find another */
      if (target) {
        const dx = target.x - chaser.x;
        const dy = target.y - chaser.y;
        const dist = Math.hypot(dx, dy);
        /* stop once the edges touch, so the two dots never overlap */
        const gap = dist - (chaser.size + target.size) / 2;
        if (gap > 0) {
          const step = Math.min(CHASE_SPEED * dt, gap);
          chaser.x += (dx / dist) * step;
          chaser.y += (dy / dist) * step;
          chaser.el.style.left = `${chaser.x}px`;
          chaser.el.style.top = `${chaser.y}px`;
        }
      }
    }

    rafId = requestAnimationFrame(tick);
  }

  /* ---------- game flow ---------- */
  function start(nextMode: Mode) {
    mode = nextMode;
    cfg = MODES[mode];
    field.innerHTML = "";
    dots.clear();
    chaser = null;
    target = null;
    running = true;
    elapsed = 0;
    streak = 0;
    lives = MAX_LIVES;
    timeLeft = cfg.seconds;
    scheduleTricks();
    setScore(0);
    hooks.onLives(lives);
    hooks.onTime(timeLeft, inRush());
    audio();

    clockTimer = setInterval(() => {
      timeLeft--;
      elapsed++;
      hooks.onTime(Math.max(0, timeLeft), inRush());
      if (timeLeft <= 0) stop(true);
    }, 1000);

    if (cfg.chase) {
      lastFrame = lastPick = performance.now();
      rafId = requestAnimationFrame(tick);
    }
    spawn();
  }

  function halt() {
    running = false;
    clearTimeout(spawnTimer);
    clearInterval(clockTimer);
    cancelAnimationFrame(rafId);
    for (const d of dots) d.timers.forEach(clearTimeout);
  }

  function stop(timeUp: boolean) {
    if (!running) return;
    halt();
    endSound(timeUp);
    for (const d of dots) {
      d.dead = true;
      d.el.classList.add("leaving");
      setTimeout(() => d.el.remove(), 240);
    }
    dots.clear();
    hooks.onEnd(timeUp, score, mode);
  }

  function destroy() {
    halt();
    alarmEl.removeEventListener("animationend", onAlarmEnd);
  }

  return { start, destroy, isRunning: () => running };
}
