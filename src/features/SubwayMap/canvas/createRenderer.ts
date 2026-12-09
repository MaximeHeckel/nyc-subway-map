import type { Point, RealtimeSnapshot } from "@/types/transit";
import type { SubwayOptions } from "../types";
import { CELL_SIZE, DEFAULT_OPTIONS } from "../constants";
import { createSubwayModel } from "../model/createSubwayModel";
import { getTrainGlyphs } from "../model/trainGlyphs";
import { createBloom } from "./effects/createBloom";
import { createCrtSurface } from "./effects/createCrtSurface";
import { createAsciiBackdrop } from "./createAsciiBackdrop";
import { createFrameScheduler } from "./createFrameScheduler";
import { createGlyphCache } from "./createGlyphCache";
import { createTrackLayer } from "./createTrackLayer";
import { createViewport } from "./createViewport";
import { bindGestures } from "./bindGestures";
import { pixelRatio } from "./utils";
import { getRouteTilePattern } from "./tilePatterns";

/** Owns canvas resources and the render loop; React only supplies settings and data. */

export function createSubwayRenderer(
  canvas: HTMLCanvasElement,
  initialOptions: Partial<SubwayOptions> = {},
  onZoomChange: (zoom: number) => void = () => {},
) {
  const options = { ...DEFAULT_OPTIONS, ...initialOptions };
  const ctx = canvas.getContext("2d")!;
  const model = createSubwayModel(options.layout, options.routes);
  const camera = createViewport();
  const glyphs = createGlyphCache();
  const tracks = createTrackLayer();
  const crtSurface = createCrtSurface();
  const bloom = createBloom();
  const asciiBackdrop = createAsciiBackdrop();

  let resizePending = true;
  let time = 0;
  let liveSnapshot: Partial<RealtimeSnapshot> = {};
  let liveReceivedAt = 0;
  let replayTime = 0;

  function requestResize() {
    resizePending = true;
    scheduler.requestRender();
  }

  function resize() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const dpr = pixelRatio();

    const pixelWidth = Math.round(width * dpr);
    const pixelHeight = Math.round(height * dpr);

    // Assigning either dimension clears the canvas, even if it is unchanged.
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    camera.fit(width, height, model.routes);
    crtSurface.resize(width, height);
    resizePending = false;
  }

  function drawTrainGlyph(
    char: string,
    point: Point,
    color: string,
    head: boolean,
    routeId: string,
  ) {
    const { scale, zoom, offsetX, offsetY, panX, panY } = camera.view;
    const intensity = options.glow ? options.glowIntensity : 0;
    // Keep geographic arrowheads readable when the finer grid fits the screen.
    const minimumHeadSize = model.density > 1 ? 6 / zoom : 0;
    const sprite = glyphs.get(
      char,
      color,
      head,
      scale,
      zoom,
      intensity,
      minimumHeadSize,
      options.visualStyle,
      getRouteTilePattern(routeId),
    );
    const x = offsetX + point[0] * scale - sprite.size / 2;
    const y = offsetY + point[1] * scale - sprite.size / 2;

    ctx.globalAlpha = 1;
    ctx.drawImage(sprite.image, x, y, sprite.size, sprite.size);

    if (options.bloom && options.bloomIntensity > 0) {
      bloom.add(
        sprite.emission,
        panX + x * zoom,
        panY + y * zoom,
        sprite.size * zoom,
      );
    }
  }

  function draw() {
    camera.clampPan();
    const { width, height, scale, offsetX, offsetY, zoom, panX, panY } =
      camera.view;

    if (options.bloom && options.bloomIntensity > 0) {
      bloom.begin(width, height);
    }
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
    ctx.fillStyle = options.visualStyle === "tiles" ? "#0a0e13" : "#0a0a0a";
    ctx.fillRect(0, 0, width, height);

    asciiBackdrop.draw(ctx, {
      width,
      height,
      scale,
      zoom,
      panX,
      panY,
      offsetX,
      offsetY,
      cellSize: CELL_SIZE,
      stride: model.density,
      occupied: model.occupiedCells,
      revision: model.revision,
      visualStyle: options.visualStyle,
    });

    ctx.translate(panX, panY);
    ctx.scale(zoom, zoom);

    tracks.draw(ctx, model, camera.view, options.visualStyle);

    if (options.bloom && options.bloomIntensity > 0) {
      bloom.addTracks(
        tracks.paths,
        ctx.lineWidth,
        zoom,
        panX,
        panY,
        tracks.revision,
        options.trackBloom,
        options.visualStyle === "tiles",
      );
    }

    // Real trains use station updates and bounded arrival-time interpolation.
    const live = options.dataMode !== "simulation";

    const now =
      options.dataMode === "past"
        ? replayTime
        : (liveSnapshot.serverTime || Date.now() / 1000) +
          (performance.now() - liveReceivedAt) / 1000;

    for (const route of model.activeRoutes) {
      const trains = live ? route.liveTrains : route.trains;

      for (const train of trains) {
        for (const glyph of getTrainGlyphs(train, options.trainLength, now)) {
          drawTrainGlyph(
            glyph.character,
            glyph.point,
            model.phosphor[route.id],
            glyph.isHead,
            route.id,
          );
        }
      }
    }

    ctx.restore();

    if (options.crt) {
      // Apply scanlines across the complete image, including bright train glyphs.
      crtSurface.mask(ctx, options.crtIntensity, time, zoom);
    }

    if (options.bloom) {
      bloom.paint(ctx, options.bloomIntensity);
    }

    if (options.crt) {
      crtSurface.glass(ctx, options.crtIntensity);
    }
  }

  const scheduler = createFrameScheduler((delta) => {
    // Resize and repaint together so the browser never presents a cleared frame.
    if (resizePending) {
      if (canvas.clientWidth <= 0 || canvas.clientHeight <= 0) return;

      resize();
    }

    if (options.playing) {
      time += delta;

      if (options.dataMode === "simulation") {
        model.advance(delta, options.speed);
      }
    }

    draw();
  });

  const unbindGestures = bindGestures(
    canvas,
    camera,
    scheduler.requestRender,
    onZoomChange,
  );

  const observer = new ResizeObserver(requestResize);
  observer.observe(canvas);
  camera.fit(canvas.clientWidth, canvas.clientHeight, model.routes);
  camera.setZoom(options.zoom);
  scheduler.setAnimating(options.playing);
  scheduler.requestRender();

  return {
    setOptions(next: Partial<SubwayOptions>) {
      const layoutChanged =
        next.layout !== undefined && next.layout !== options.layout;
      const modeChanged =
        next.dataMode !== undefined && next.dataMode !== options.dataMode;
      Object.assign(options, next);

      if (modeChanged) model.setLiveTrains([]);

      // Build character paths and remap trains before any resize can draw.
      model.setLayout(options.layout, options.routes);

      if (layoutChanged) {
        requestResize();
      }

      if (
        next.zoom !== undefined &&
        Math.abs(next.zoom - camera.view.zoom) > 0.00001
      ) {
        camera.setZoom(next.zoom);
      }

      scheduler.setAnimating(options.playing);
      scheduler.requestRender();
    },
    setReplayFrame(
      trains: import("@/types/transit").LiveTrain[],
      timestamp: number,
    ) {
      replayTime = timestamp;
      const coverage = model.setLiveTrains(trains);
      scheduler.requestRender();
      return coverage;
    },
    setLiveData(snapshot: RealtimeSnapshot) {
      liveSnapshot = snapshot;
      liveReceivedAt = performance.now();
      const coverage = model.setLiveTrains(snapshot.trains);

      scheduler.requestRender();

      return coverage;
    },
    destroy() {
      scheduler.destroy();
      observer.disconnect();
      unbindGestures();

      crtSurface.destroy();
      bloom.destroy();
      asciiBackdrop.destroy();
      glyphs.destroy();
      tracks.destroy();
    },
  };
}

export type SubwayRenderer = ReturnType<typeof createSubwayRenderer>;
