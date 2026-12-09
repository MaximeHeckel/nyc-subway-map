import { useEffect } from "react";
import { DialRoot } from "dialkit";
import { useSubwayControls } from "./hooks/useSubwayControls";
import { useSubwayRenderer } from "./hooks/useSubwayRenderer";
import { useRealtimeTrains } from "./hooks/useRealtimeTrains";
import { useTrainCountReadout } from "./hooks/useTrainCountReadout";
import { usePastDay } from "./hooks/usePastDay";
import { ReplayControls } from "./ReplayControls";
import styles from "./SubwayMap.module.css";

export default function SubwayMap() {
  useTrainCountReadout();

  const { controls, setControls } = useSubwayControls();
  const { canvasRef, receiveSnapshot, receiveReplayFrame } = useSubwayRenderer(
    controls,
    setControls,
  );
  const liveTrainCount = useRealtimeTrains(controls.dataMode, receiveSnapshot);
  const replay = usePastDay(controls, receiveReplayFrame, setControls);
  const trainCount =
    controls.dataMode === "past" ? replay.count : liveTrainCount;

  useEffect(() => {
    setControls({ trains: trainCount });
  }, [trainCount, setControls]);

  return (
    <main className={styles.root}>
      <canvas
        ref={canvasRef}
        className={styles.canvas}
        role="img"
        aria-label={`Colored ${controls.visualStyle === "tiles" ? "block glyph" : "ASCII"} NYC subway map with ${controls.dataMode === "live" ? "live MTA trains at estimated positions" : controls.dataMode === "past" ? "past-day trains at estimated positions" : "simulated trains"}. Use the DialKit controls or pinch to zoom; drag to pan.`}
      />
      <DialRoot defaultOpen={false} theme="dark" productionEnabled />
      <ReplayControls
        active={controls.dataMode === "past"}
        {...replay}
        playing={controls.playing}
        speed={controls.speed}
        onSeek={replay.seek}
        onPlay={() => {
          if (replay.day && replay.time >= replay.day.end - 1)
            replay.seek(replay.day.start);
          setControls({ playing: !controls.playing });
        }}
        onRetry={replay.retry}
      />
    </main>
  );
}
