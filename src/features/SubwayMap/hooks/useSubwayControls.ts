import { useCallback, useEffect, useMemo, useRef } from "react";
import { routeOrder } from "@/data/routes";
import {
  useDialKitController,
  type ActionConfig,
  type DialConfig,
} from "dialkit";
import type { SubwayOptions } from "../types";
import {
  DEFAULT_VISUAL_PRESET,
  getPresetControlValues,
  PRESET_OPTIONS,
} from "../presets";
import {
  DEFAULT_OPTIONS,
  MIN_ZOOM,
  MAX_ZOOM,
  CONTROL_PANEL_ID,
} from "../constants";

const routeControls = Object.fromEntries(
  routeOrder.map((route) => [`route ${route}`, true]),
) as Record<string, boolean>;

const routeFolder: Record<string, boolean | ActionConfig> = {
  _collapsed: true,
  allServices: { type: "action", label: "All services" },
  ...routeControls,
};

const controlConfig = {
  preset: {
    type: "select",
    default: DEFAULT_VISUAL_PRESET,
    options: PRESET_OPTIONS,
  },
  resetPreset: { type: "action", label: "Reset preset" },
  data: {
    type: "select",
    default: DEFAULT_OPTIONS.dataMode,
    options: [
      { label: "Live MTA", value: "live" },
      { label: "Simulation", value: "simulation" },
    ],
  },
  layout: {
    type: "select",
    default: DEFAULT_OPTIONS.layout,
    options: [
      { label: "Schematic", value: "orthogonal" },
      { label: "Geographic", value: "geographic" },
    ],
  },
  routes: routeFolder,
  style: {
    _collapsed: true,
    visualStyle: {
      type: "select",
      default: DEFAULT_OPTIONS.visualStyle,
      options: [
        { label: "ASCII", value: "ascii" },
        { label: "Block glyphs", value: "tiles" },
      ],
    },
    trainLength: {
      type: "select",
      default: String(DEFAULT_OPTIONS.trainLength),
      options: [
        { label: "1 character (arrow)", value: "1" },
        { label: "2 characters", value: "2" },
      ],
    },
    playing: DEFAULT_OPTIONS.playing,
    simSpeed: [DEFAULT_OPTIONS.speed, 0.25, 3, 0.25],
    zoom: [DEFAULT_OPTIONS.zoom, MIN_ZOOM, MAX_ZOOM, 0.01],
    glow: DEFAULT_OPTIONS.glow,
    glowIntensity: [DEFAULT_OPTIONS.glowIntensity, 0, 4, 0.1],
    bloom: DEFAULT_OPTIONS.bloom,
    bloomIntensity: [DEFAULT_OPTIONS.bloomIntensity, 0, 3, 0.1],
    trackBloom: [DEFAULT_OPTIONS.trackBloom, 0, 1, 0.05],
    crt: DEFAULT_OPTIONS.crt,
    crtStrength: [DEFAULT_OPTIONS.crtIntensity, 0, 1.5, 0.05],
  },
  trains: { type: "text", default: "Waiting…", placeholder: "Train count" },
} satisfies DialConfig;

export function useSubwayControls() {
  const { values, setValues } = useDialKitController(
    "Controls",
    controlConfig,
    {
      id: CONTROL_PANEL_ID,
      onAction(action) {
        if (action === "routes.allServices") {
          setValues({ routes: routeControls });
        } else if (action === "resetPreset") {
          setValues({
            style: getPresetControlValues(
              values.preset === "preset1" ? "preset1" : "preset2",
            ),
          });
        }
      },
    },
  );
  const previousPreset = useRef(values.preset);

  useEffect(() => {
    if (values.preset === previousPreset.current) return;

    previousPreset.current = values.preset;
    setValues({
      style: getPresetControlValues(
        values.preset === "preset1" ? "preset1" : "preset2",
      ),
    });
  }, [values.preset, setValues]);

  const controls = useMemo<SubwayOptions>(
    () => ({
      dataMode: values.data === "simulation" ? "simulation" : "live",
      layout: values.layout === "geographic" ? "geographic" : "orthogonal",
      visualStyle: values.style.visualStyle === "tiles" ? "tiles" : "ascii",
      routes: routeOrder.filter(
        (route) => values.routes[`route ${route}`] === true,
      ),
      trainLength: values.style.trainLength === "2" ? 2 : 1,
      playing: values.style.playing,
      speed: values.style.simSpeed,
      zoom: values.style.zoom,
      glow: values.style.glow,
      glowIntensity: values.style.glowIntensity,
      bloom: values.style.bloom,
      bloomIntensity: values.style.bloomIntensity,
      trackBloom: values.style.trackBloom,
      crt: values.style.crt,
      crtIntensity: values.style.crtStrength,
    }),
    [values],
  );

  const setControls = useCallback(
    ({
      trains,
      ...style
    }: {
      trains?: string;
      zoom?: number;
      playing?: boolean;
    }) => {
      setValues({
        ...(trains === undefined ? {} : { trains }),
        ...(Object.keys(style).length ? { style } : {}),
      });
    },
    [setValues],
  );

  return { controls, setControls };
}
