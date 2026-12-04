export type Mode = "easy" | "hard";

export interface ModeConfig {
  label: string;
  blurb: string;
  /** Round length in seconds. */
  seconds: number;
  /** The final N seconds are the "rush": blue dots vanish faster. 0 = no rush. */
  rushSeconds: number;
  /** Multiplier on blue-dot lifetime during the rush (lower = faster). */
  rushLife: number;
  /** A random blue dot drifts toward a red one. */
  chase: boolean;
}

export const MAX_LIVES = 3;

/** Chaser speed in pixels per second ("moderate pace"). */
export const CHASE_SPEED = 120;

export const MODES: Record<Mode, ModeConfig> = {
  easy: {
    label: "EASY",
    blurb: "45 seconds",
    seconds: 45,
    rushSeconds: 0,
    rushLife: 1,
    chase: false,
  },
  hard: {
    label: "HARD",
    blurb: "60 seconds · fast finish · sneaky blue dots",
    seconds: 60,
    rushSeconds: 15,
    rushLife: 0.55,
    chase: true,
  },
};
