import { useCallback, useEffect, useRef, useState } from "react";
import type { ReplayDay } from "@/types/replay";
import type { LiveTrain } from "@/types/transit";
import { previousNewYorkDay } from "@/lib/replayTime";
import type { SubwayOptions, TrainCoverage } from "../types";
import { REPLAY_SPEED } from "../constants";
import { trainsAtTime } from "../model/replay";

let cached: ReplayDay | undefined;
let pending: Promise<ReplayDay> | undefined;

async function loadDay() {
  if (cached?.date === previousNewYorkDay()) return cached;
  if (!pending) {
    pending = (async () => {
      const response = await fetch("/api/past-day", {
        signal: AbortSignal.timeout(70_000),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error || "Unable to load yesterday’s trains");
      if (
        !Array.isArray(result.trips) ||
        !Array.isArray(result.stations) ||
        !(result.end > result.start)
      )
        throw new Error("Invalid archive response");
      cached = result as ReplayDay;
      return cached;
    })().finally(() => {
      pending = undefined;
    });
  }
  return pending;
}

export function usePastDay(
  controls: SubwayOptions,
  receive: (
    trains: LiveTrain[],
    timestamp: number,
  ) => TrainCoverage | undefined,
  setControls: (values: { playing?: boolean }) => void,
) {
  const [day, setDay] = useState<ReplayDay>();
  const [time, setTime] = useState(0);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [count, setCount] = useState("Loading…");
  const receiveRef = useRef(receive);
  receiveRef.current = receive;
  const timeRef = useRef(time);
  timeRef.current = time;
  const active = controls.dataMode === "past";
  const playingRef = useRef(controls.playing);
  playingRef.current = controls.playing;

  useEffect(() => {
    if (!active) return;
    const previousPlaying = playingRef.current;
    setControls({ playing: false });

    return () => setControls({ playing: previousPlaying });
  }, [active, setControls]);

  useEffect(() => {
    if (!active) return;
    let disposed = false;
    setControls({ playing: false });
    setDay(undefined);
    setError("");
    setCount("Loading…");
    receiveRef.current([], 0);

    loadDay()
      .then((result) => {
        if (disposed) return;
        setDay(result);
        // Start at noon, with the full day available in either direction.
        setTime(result.end - 12 * 3600);
      })
      .catch((reason) => {
        if (!disposed) {
          setError(
            reason instanceof Error ? reason.message : "Unable to load archive",
          );
          setCount("Unavailable");
        }
      });

    return () => {
      disposed = true;
    };
  }, [active, attempt, setControls]);

  useEffect(() => {
    if (!active || !day) return;
    const coverage = receiveRef.current(trainsAtTime(day, time), time);
    setCount(String(coverage?.mapped ?? 0));
  }, [active, day, time, controls.layout, controls.routes]);

  useEffect(() => {
    if (!active || !day || !controls.playing) return;
    let last = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      const next = Math.min(
        day.end - 1,
        timeRef.current + ((now - last) / 1000) * REPLAY_SPEED * controls.speed,
      );
      last = now;
      timeRef.current = next;
      setTime(next);
      if (next >= day.end - 1) setControls({ playing: false });
    }, 50);

    return () => clearInterval(timer);
  }, [active, day, controls.playing, controls.speed, setControls]);

  const seek = useCallback(
    (timestamp: number) => {
      if (!day) return;
      setControls({ playing: false });
      setTime(Math.max(day.start, Math.min(day.end - 1, timestamp)));
    },
    [day, setControls],
  );

  return {
    day,
    time,
    error,
    count,
    seek,
    retry: () => setAttempt((value) => value + 1),
  };
}
