/**
 * What the New Game screen shows of a random map before it is started (Phase 110): the land, the towns, and how the map's fares compare with the
 * usual. Made in a worker (`mapPreviewWorker.ts`), because a large map takes a phone a second or two; without workers it is made here.
 */
import { randomMapRate } from "../data/mapRates";
import type { MapGenOptions } from "../sim/map/generate";
import { generateMap } from "../sim/map/generate";
import { travelValue } from "../sim/economy/mapRating";
import { createRng } from "../sim/rng";

export interface MapPreviewOptions extends MapGenOptions {
  seed: number;
  startYear: number;
}
export interface MapPreview {
  width: number;
  height: number;
  terrain: Uint8Array;
  towns: Array<{ name: string; x: number; y: number; population: number }>;
  /** The map's own level of fares, 1 = usual (`GameState.rateLevel`). */
  rate: number;
}

/** The same map `createGameState` makes from these options. */
export function makeMapPreview(options: MapPreviewOptions): MapPreview {
  const { map, cities } = generateMap(createRng(options.seed), options, options.startYear);
  return {
    width: map.width,
    height: map.height,
    terrain: map.terrain,
    towns: cities
      .map((c) => ({ name: c.name, x: c.anchorX, y: c.anchorY, population: c.population }))
      .sort((a, b) => b.population - a.population),
    rate: randomMapRate(travelValue(cities, options.startYear), options.startYear),
  };
}

let worker: Worker | null | undefined;
let asked = 0;

/** Calls back with the preview, unless a newer one has been asked for meanwhile. */
export function requestMapPreview(
  options: MapPreviewOptions,
  done: (preview: MapPreview) => void,
): void {
  const id = ++asked;
  const here = (): void => {
    window.setTimeout(() => {
      if (id === asked) done(makeMapPreview(options));
    }, 0);
  };
  if (worker === undefined) {
    try {
      worker = new Worker(new URL("./mapPreviewWorker.ts", import.meta.url), { type: "module" });
    } catch {
      worker = null;
    }
  }
  if (!worker) {
    here();
    return;
  }
  worker.onmessage = (e: MessageEvent<{ id: number; preview: MapPreview }>) => {
    if (e.data.id === asked) done(e.data.preview);
  };
  worker.onerror = () => {
    worker = null;
    here();
  };
  worker.postMessage({ id, options });
}
