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
  /**
   * Trick blue dots per round: they shake for the first 1/5 of their life,
   * then a red dot sits on top of them for the 2nd and 3rd fifths.
   * They only appear before the rush starts.
   */
  tricks: number;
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
    tricks: 0,
  },
  hard: {
    label: "HARD",
    blurb: "60 seconds · fast finish · sneaky blue dots",
    seconds: 60,
    rushSeconds: 15,
    rushLife: 0.55,
    chase: true,
    tricks: 2,
  },
};
