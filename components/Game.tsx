"use client";

import { useEffect, useRef, useState } from "react";
import { createEngine } from "@/lib/engine";
import { MAX_LIVES, MODES, type Mode } from "@/lib/modes";

type Screen =
  | { kind: "menu" }
  | { kind: "playing" }
  | { kind: "over"; timeUp: boolean; score: number; mode: Mode };

const LOW_TIME = 10;

function endTag(timeUp: boolean, score: number) {
  if (!timeUp) return "Watch out for the red ones!";
  if (score >= 40) return "Amazing! 🏆";
  if (score >= 20) return "Great job! 🎉";
  return "Nice try - go again!";
}

export default function Game() {
  const fieldRef = useRef<HTMLDivElement>(null);
  const alarmRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<ReturnType<typeof createEngine> | null>(null);
  const lastModeRef = useRef<Mode>("easy");

  const [screen, setScreen] = useState<Screen>({ kind: "menu" });
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(MAX_LIVES);
  const [time, setTime] = useState(MODES.easy.seconds);
  const [rush, setRush] = useState(false);

  useEffect(() => {
    const engine = createEngine(fieldRef.current!, alarmRef.current!, {
      onScore: setScore,
      onLives: setLives,
      onTime: (t, r) => {
        setTime(t);
        setRush(r);
      },
      onEnd: (timeUp, s, mode) => setScreen({ kind: "over", timeUp, score: s, mode }),
    });
    engineRef.current = engine;

    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Space" && !engine.isRunning()) {
        e.preventDefault();
        play(lastModeRef.current);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      engine.destroy();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function play(mode: Mode) {
    lastModeRef.current = mode;
    setScreen({ kind: "playing" });
    engineRef.current?.start(mode);
  }

  const low = rush || time <= LOW_TIME;

  const modeButtons = (
    <div className="modes">
      {(Object.keys(MODES) as Mode[]).map((m) => (
        <div key={m} className="mode">
          <button className={m} onClick={() => play(m)}>
            {MODES[m].label}
          </button>
          <span className="blurb">{MODES[m].blurb}</span>
        </div>
      ))}
    </div>
  );

  return (
    <>
      <header>
        <div className="pill">
          <span className="label">Score</span>
          <b>{score}</b>
        </div>
        <div className={`pill${low ? " low" : ""}${rush ? " rush" : ""}`}>
          <span className="label">{rush ? "Hurry!" : "Time"}</span>
          <b>{time}</b>
        </div>
        <div className="pill lives">
          <span className="label">Lives</span>
          {Array.from({ length: MAX_LIVES }, (_, i) => (
            <span key={i} className={`heart${i < lives ? "" : " gone"}`}>
              💙
            </span>
          ))}
        </div>
      </header>

      <div id="field" ref={fieldRef} />

      <div id="alarm" ref={alarmRef}>
        <div className="word">ALARM!</div>
      </div>

      {screen.kind === "menu" && (
        <div id="overlay">
          <div>
            <h1>
              Click the <span className="b">Blue Dot!</span>
            </h1>
            <p className="sub">
              Tap every blue dot you can. <span className="warn">Never touch the red ones.</span>
            </p>
            <div className="legend">
              <div>
                <span className="swatch blue" /> Good &mdash; tap it!
              </div>
              <div>
                <span className="swatch red">&#10005;</span> Bad &mdash; leave it alone!
              </div>
            </div>
            {modeButtons}
          </div>
        </div>
      )}

      {screen.kind === "over" && (
        <div id="overlay">
          <div>
            <h1>{screen.timeUp ? "Time is up!" : "Too many red dots!"}</h1>
            <p className="big">{screen.score}</p>
            <p className="tag">
              blue dots popped in {MODES[screen.mode].label} - {endTag(screen.timeUp, screen.score)}
            </p>
            {modeButtons}
          </div>
        </div>
      )}
    </>
  );
}
