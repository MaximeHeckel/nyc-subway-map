import { useEffect } from "react";
import { DialRoot } from "dialkit";
import { useSubwayControls } from "./hooks/useSubwayControls";
import { useSubwayRenderer } from "./hooks/useSubwayRenderer";
import { useRealtimeTrains } from "./hooks/useRealtimeTrains";
import { useTrainCountReadout } from "./hooks/useTrainCountReadout";
import styles from "./SubwayMap.module.css";

export default function SubwayMap() {
  useTrainCountReadout();

  const { controls, setControls } = useSubwayControls();
  const { canvasRef, receiveSnapshot } = useSubwayRenderer(
    controls,
    setControls,
  );
  const trainCount = useRealtimeTrains(controls.dataMode, receiveSnapshot);

  useEffect(() => {
    setControls({ trains: trainCount });
  }, [trainCount, setControls]);

  return (
    <main className={styles.root}>
      <canvas
        ref={canvasRef}
        className={styles.canvas}
        role="img"
        aria-label={`Colored ${controls.visualStyle === "tiles" ? "block glyph" : "ASCII"} NYC subway map with ${controls.dataMode === "live" ? "live MTA trains at estimated positions" : "simulated trains"}. Use the DialKit controls or pinch to zoom; drag to pan.`}
      />
      <DialRoot defaultOpen={false} theme="dark" productionEnabled />
    </main>
  );
}
