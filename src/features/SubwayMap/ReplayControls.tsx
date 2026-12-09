import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Slider } from "dialkit";
import { REPLAY_SPEED } from "./constants";
import { createPortal } from "react-dom";
import type { ReplayDay } from "@/types/replay";
import { formatReplayTime } from "@/lib/replayTime";
import styles from "./ReplayControls.module.css";

interface Props {
  active: boolean;
  day?: ReplayDay;
  time: number;
  error: string;
  playing: boolean;
  speed: number;
  onSeek: (time: number) => void;
  onPlay: () => void;
  onRetry: () => void;
}

/** DialKit has no custom-row slot; keep its panel and insert only the time scrubber. */
function useDataRowSlot(active: boolean) {
  const [slot, setSlot] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!active) {
      setSlot(null);
      return;
    }
    let host: HTMLDivElement | undefined;
    const attach = () => {
      if (host?.isConnected) return;
      const label = [
        ...document.querySelectorAll(".dialkit-select-label"),
      ].find((node) => node.textContent === "Data");
      const row = label?.closest(".dialkit-select-row");
      if (!row) return;
      host = document.createElement("div");
      row.after(host);
      setSlot(host);
    };
    const observer = new MutationObserver(attach);
    observer.observe(document.body, { childList: true, subtree: true });
    attach();

    return () => {
      observer.disconnect();
      host?.remove();
    };
  }, [active]);

  return slot;
}

function ReplayTimeSlider({
  day,
  time,
  onSeek,
}: {
  day: ReplayDay;
  time: number;
  onSeek: (time: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const formattedTime = formatReplayTime(time);

  // DialKit does not expose a value formatter; retain its slider interactions.
  useLayoutEffect(() => {
    ref.current
      ?.querySelector('[role="slider"]')
      ?.setAttribute("aria-valuetext", formattedTime);
  }, [formattedTime, time]);

  return (
    <div
      ref={ref}
      className={styles.timeSlider}
      onKeyDownCapture={(event) => {
        // Keep Enter from opening DialKit's numeric percentage editor.
        if (event.key === "Enter") {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
    >
      <Slider
        label="Time of day"
        value={((time - day.start) / (day.end - day.start - 1)) * 100}
        min={0}
        max={100}
        step={0.01}
        onChange={(progress) =>
          onSeek(day.start + (progress / 100) * (day.end - day.start - 1))
        }
      />
      <span className={styles.timeValue} aria-hidden="true">
        {formattedTime}
      </span>
    </div>
  );
}

export function ReplayControls(props: Props) {
  const slot = useDataRowSlot(props.active);
  if (!props.active || !slot) return null;
  const { day, time, error, playing, speed, onSeek, onPlay, onRetry } = props;

  return createPortal(
    <section className={styles.root} aria-label="Past day playback">
      {!day ? (
        <div role="status">
          {error || "Loading yesterday’s trains…"}
          {error && (
            <button type="button" onClick={onRetry}>
              Retry
            </button>
          )}
        </div>
      ) : (
        <>
          <ReplayTimeSlider day={day} time={time} onSeek={onSeek} />
          <div className={styles.footer}>
            <button type="button" onClick={onPlay}>
              {playing ? "Pause" : "Play"} · {REPLAY_SPEED * speed}×
            </button>
            <a href={day.source} target="_blank" rel="noreferrer">
              Estimated · archive ↗
            </a>
          </div>
        </>
      )}
    </section>,
    slot,
  );
}
