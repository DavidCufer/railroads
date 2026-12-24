/**
 * What the map sounds like where the player looks (Phase 103): the engines of the trains in view, a whistle as one sets off, and wind, birds,
 * waves or a church bell by what lies in the middle of the screen. Reads the game state, never changes it.
 */
import { locomotiveById } from "../data/trains";
import { TILE_SIZE, type Camera } from "../render/camera";
import { terrainId } from "../sim/map/terrain";
import type { GameState } from "../sim/state";
import type { Train } from "../sim/trains/types";
import { audioNow, play, setLoop } from "./engine";

/** Below this zoom the map is a map: no engines, no birds. */
export const MAP_SOUND_MIN_ZOOM = 0.7;
/** Engines heard at once. */
export const MAX_ENGINES = 3;
/** Puffs and clacks are placed on the audio clock this far ahead, so an uneven frame rate is not heard. */
const LOOKAHEAD_S = 0.12;

export type Traction = "steam" | "diesel" | "electric";

/** Loudness of something at a screen position: full in the middle, none at the edge of the view, louder the closer the zoom. */
export function screenGain(x: number, y: number, w: number, h: number, zoom: number): number {
  if (zoom < MAP_SOUND_MIN_ZOOM) return 0;
  const d = Math.hypot((x - w / 2) / (w * 0.55), (y - h / 2) / (h * 0.65));
  const near = Math.max(0, 1 - d);
  return Math.sqrt(near) * Math.min(1, 0.35 + ((zoom - MAP_SOUND_MIN_ZOOM) / 1.3) * 0.65);
}

/** Seconds between two puffs of a steam engine: four to a turn of the driving wheels, slow and heavy when starting. */
export function puffInterval(speedKmh: number): number {
  return 1 / Math.min(9, 1.1 + speedKmh * 0.085);
}

/** Seconds between two rail joints under the first car. */
export function clackInterval(speedKmh: number): number {
  return Math.max(0.42, 60 / Math.max(20, speedKmh));
}

export function tractionOf(train: Train): Traction {
  const type = locomotiveById(train.locoModelId)?.type;
  return type === "diesel" || type === "electric" ? type : "steam";
}

export function whistleOf(traction: Traction): "steamToot" | "dieselHorn" | "electricHorn" {
  return traction === "steam" ? "steamToot" : traction === "diesel" ? "dieselHorn" : "electricHorn";
}

/** Wind comes as a soft gust now and then: heard all the time, it sounded like the sea. */
export const GUST_EVERY_S = 47;
export const GUST_LENGTH_S = 9;
export function gustAt(seconds: number): number {
  const t = (seconds % GUST_EVERY_S) - (GUST_EVERY_S - GUST_LENGTH_S);
  return t <= 0 ? 0 : Math.sin((Math.PI * t) / GUST_LENGTH_S) ** 2;
}

/** Waves are for the coast: silent until water fills a quarter of the view. */
export function wavesVolume(water: number): number {
  return Math.min(1, Math.max(0, (water - 0.25) * 2));
}

interface Voice {
  nextPuff: number;
  nextClack: number;
  beat: number;
}

const voices = new Map<number, Voice>();
/** Trains that stood in a station the last time they were looked at. */
const standing = new Set<number>();
let nextBird = 0;
let nextBell = 0;
let nextLook = 0;
let scenery = { water: 0, trees: 0, town: 0 };
let worldOf: GameState | null = null;

function heard(train: Train): boolean {
  return train.status === "moving" && train.speed > 0;
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

function look(state: GameState, camera: Camera, w: number, h: number): void {
  const { map } = state;
  let [n, water, trees, town] = [0, 0, 0, 0];
  for (let i = 0; i < 9; i++)
    for (let j = 0; j < 5; j++) {
      const p = camera.screenToWorld(w * (0.14 + i * 0.09), h * (0.14 + j * 0.18), w, h);
      const [x, y] = [Math.floor(p.x / TILE_SIZE), Math.floor(p.y / TILE_SIZE)];
      if (x < 0 || y < 0 || x >= map.width || y >= map.height) continue;
      const tile = y * map.width + x;
      n++;
      if (map.terrain[tile] === terrainId("water")) water++;
      else if ((map.cityId[tile] as number) >= 0) town++;
      else if (map.terrain[tile] === terrainId("forest")) trees++;
    }
  n = Math.max(1, n);
  scenery = { water: water / n, trees: trees / n, town: town / n };
}

/** Call every frame. `speed` is the game's speed (0 = paused: engines stop, the countryside goes on). */
export function updateMapSounds(
  state: GameState,
  camera: Camera,
  w: number,
  h: number,
  alpha: number,
  speed: number,
  covered: boolean,
): void {
  const now = audioNow();
  if (now === null) return;
  if (worldOf !== state) {
    worldOf = state;
    voices.clear();
    standing.clear();
  }
  const close = !covered && camera.zoom >= MAP_SOUND_MIN_ZOOM;

  const near: Array<{ train: Train; gain: number; pan: number }> = [];
  for (const train of state.trains) {
    if (train.status === "loading") standing.add(train.id);
    if (speed === 0 || !heard(train)) continue;
    // It counts as setting off only once it rolls: the first hour under way it still has no speed.
    const setsOff = standing.delete(train.id);
    if (!close) continue;
    const s = camera.worldToScreen(
      lerp(train.renderFromX, train.renderToX, alpha) * TILE_SIZE,
      lerp(train.renderFromY, train.renderToY, alpha) * TILE_SIZE,
      w,
      h,
    );
    const gain = screenGain(s.x, s.y, w, h, camera.zoom);
    if (gain <= 0.02) continue;
    const pan = ((s.x - w / 2) / (w / 2)) * 0.7;
    if (setsOff) play(whistleOf(tractionOf(train)), { volume: gain, pan });
    near.push({ train, gain, pan });
  }
  near.sort((a, b) => b.gain - a.gain);
  near.length = Math.min(near.length, MAX_ENGINES);

  const live = new Set(near.map((n) => n.train.id));
  for (const id of [...voices.keys()])
    if (!live.has(id)) {
      voices.delete(id);
      setLoop(`train${id}`, "dieselLoop", 0);
    }
  near.forEach(({ train, gain, pan }, i) => {
    let v = voices.get(train.id);
    if (!v) voices.set(train.id, (v = { nextPuff: now, nextClack: now + 0.3, beat: 0 }));
    const volume = gain * [1, 0.6, 0.4][i]!;
    const traction = tractionOf(train);
    if (traction === "steam") {
      if (v.nextPuff < now) v.nextPuff = now;
      while (v.nextPuff < now + LOOKAHEAD_S) {
        const step = v.beat++ % 4;
        // Working hard at low speed, quieter at a run; the first of four puffs is the strongest.
        const effort = Math.max(0.45, 1 - train.speed / 160) * (step === 0 ? 1 : 0.78);
        play(step % 2 === 0 ? "chuffA" : "chuffB", {
          at: v.nextPuff,
          volume: volume * effort,
          pan,
          rate: 0.92 + step * 0.03 + train.speed / 700,
        });
        v.nextPuff += puffInterval(train.speed);
      }
    } else {
      const pace = Math.min(1.5, 0.8 + train.speed / 200);
      setLoop(`train${train.id}`, `${traction}Loop`, volume, pan, pace);
    }
    if (v.nextClack < now) v.nextClack = now + 0.05;
    while (v.nextClack < now + LOOKAHEAD_S) {
      play("clack", { at: v.nextClack, volume: volume * 0.7, pan, rate: 1 + (v.beat % 3) * 0.03 });
      v.nextClack += clackInterval(train.speed);
    }
  });

  if (now >= nextLook) {
    nextLook = now + 0.5;
    look(state, camera, w, h);
    const air = close ? 1 : 0;
    setLoop("wind", "windLoop", air * gustAt(now) * (1 - scenery.water * 0.6));
    setLoop("waves", "wavesLoop", air * wavesVolume(scenery.water));
  }
  if (now >= nextBird) {
    nextBird = now + 5 + Math.random() * 11;
    const woods = 0.35 + scenery.trees - scenery.town * 0.5 - scenery.water * 0.4;
    if (close && Math.random() < woods) {
      const song = (["birdA", "birdB", "birdC"] as const)[Math.floor(Math.random() * 3)]!;
      const rate = 0.92 + Math.random() * 0.16;
      play(song, { volume: 0.5 + Math.random() * 0.5, pan: Math.random() * 1.6 - 0.8, rate });
    }
  }
  if (now >= nextBell) {
    nextBell = now + 50 + Math.random() * 50;
    if (close && speed > 0 && scenery.town > 0.12) play("churchBell");
  }
}
