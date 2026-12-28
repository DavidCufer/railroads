/**
 * The rival railway on the map (Phase 113): its line as far as it is built, the survey pegs beyond, its stations and its trains, all in purple.
 * Its trains only exist here: where they are follows from the clock.
 */
import { LOCO_LENGTH_TILES, TICKS_PER_TILE_DIVISOR } from "../data/trains";
import { carsOfLine, engineOfLine } from "../sim/rival/economy";
import type { RivalLine, RivalState } from "../sim/rival/types";
import type { GameState } from "../sim/state";
import { calendarFromTicks } from "../sim/time";
import { drawCarCached, drawLocoCached } from "./art/spriteCache";
import { eraBucket } from "./art/livery";
import { Camera, TILE_SIZE } from "./camera";
import { GHOST_CASING_COLOR, RIVAL_BALLAST, rivalColors, TIE_COLOR } from "./palette";
import { CAR_DRAW_LEN_TILES, spriteDpr, VEHICLE_GAP_TILES, VEHICLE_WIDTH_TILES } from "./trains";

const LOCO_LEN = LOCO_LENGTH_TILES;
const CAR_LEN = CAR_DRAW_LEN_TILES;
const GAP = VEHICLE_GAP_TILES;
const WIDTH = VEHICLE_WIDTH_TILES;
/** Under this zoom a train is a dot. */
const SPRITE_ZOOM = 0.35;
/** A train runs at this part of its engine's top speed, and stands so long (tiles of travel) at the end of the line. */
const CRUISE = 0.7;
const STAND_TILES = 6;

interface Curve {
  xs: number[];
  ys: number[];
  /** Tiles from the start. */
  at: number[];
}

/** A smooth line through the middle of a path of tiles, sampled. */
function curveOf(path: readonly number[], w: number): Curve {
  const p = path.map((t) => [(t % w) + 0.5, Math.floor(t / w) + 0.5] as const);
  const pts: Array<readonly [number, number]> = [p[0]!];
  for (let i = 1; i < p.length - 1; i++) {
    const [a, b, c] = [p[i - 1]!, p[i]!, p[i + 1]!];
    const m0 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as const;
    const m1 = [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2] as const;
    const straight = b[0] - a[0] === c[0] - b[0] && b[1] - a[1] === c[1] - b[1];
    for (const u of straight ? [0.5] : [0, 0.2, 0.4, 0.6, 0.8, 1]) {
      const v = 1 - u;
      pts.push([
        v * v * m0[0] + 2 * u * v * b[0] + u * u * m1[0],
        v * v * m0[1] + 2 * u * v * b[1] + u * u * m1[1],
      ]);
    }
  }
  if (p.length > 1) pts.push(p[p.length - 1]!);
  const out: Curve = { xs: [], ys: [], at: [] };
  for (const [x, y] of pts) {
    const n = out.xs.length;
    const d = n === 0 ? 0 : Math.hypot(x - out.xs[n - 1]!, y - out.ys[n - 1]!);
    out.xs.push(x);
    out.ys.push(y);
    out.at.push((out.at[n - 1] ?? 0) + d);
  }
  return out;
}
const lengthOf = (c: Curve): number => c.at[c.at.length - 1]!;
function pointAt(c: Curve, s: number): { x: number; y: number; angle: number } {
  let [lo, hi] = [0, c.at.length - 1];
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (c.at[mid]! <= s) lo = mid;
    else hi = mid;
  }
  const span = c.at[hi]! - c.at[lo]!;
  const u = span > 0 ? Math.min(1, Math.max(0, (s - c.at[lo]!) / span)) : 0;
  const [dx, dy] = [c.xs[hi]! - c.xs[lo]!, c.ys[hi]! - c.ys[lo]!];
  return { x: c.xs[lo]! + dx * u, y: c.ys[lo]! + dy * u, angle: Math.atan2(dy, dx) };
}

function pathOf(tiles: readonly number[], w: number): Path2D {
  const path = new Path2D();
  if (tiles.length < 2) return path;
  const c = curveOf(tiles, w);
  c.xs.forEach((x, i) => (i === 0 ? path.moveTo(x, c.ys[i]!) : path.lineTo(x, c.ys[i]!)));
  return path;
}

const drawn = new WeakMap<RivalLine, { step: number; done: Path2D; ahead: Path2D }>();
function shapes(line: RivalLine, w: number) {
  const step = Math.floor(line.built);
  let known = drawn.get(line);
  if (known?.step !== step) {
    known = {
      step,
      done: pathOf(line.path.slice(0, step + 1), w),
      ahead: pathOf(line.path.slice(step), w),
    };
    drawn.set(line, known);
  }
  return known!;
}
const routes = new WeakMap<RivalLine, Curve>();
function routeOf(line: RivalLine, w: number): Curve {
  let c = routes.get(line);
  if (!c) routes.set(line, (c = curveOf(line.route ?? line.path, w)));
  return c;
}

const running = (state: GameState): RivalState | undefined =>
  state.rival?.status === "running" ? state.rival : undefined;

/** Lines and stations, under the player's trains. */
export function drawRivalTrack(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  viewportW: number,
  viewportH: number,
  state: GameState,
): void {
  const rival = running(state);
  if (!rival) return;
  const paint = rivalColors(rival.who);
  const w = state.map.width;
  const size = TILE_SIZE * camera.zoom;
  const origin = camera.worldToScreen(0, 0, viewportW, viewportH);
  const near = size >= 20;
  ctx.save();
  ctx.translate(origin.x, origin.y);
  ctx.scale(size, size);
  ctx.lineJoin = "round";
  const line = (path: Path2D, color: string, width: number, dash: number[] = []): void => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    ctx.stroke(path);
  };
  /** At least so many screen pixels wide. */
  const px = (tiles: number, least: number): number => Math.max(tiles, least / size);
  for (const l of rival.lines) {
    const { done, ahead } = shapes(l, w);
    if (l.openedTick === undefined) {
      line(ahead, GHOST_CASING_COLOR, px(0.16, 4), [0.35, 0.35]);
      line(ahead, paint.light, px(0.09, 2.2), [0.35, 0.35]);
    }
    if (near) {
      line(done, TIE_COLOR, 0.4, [0.07, 0.13]);
      line(done, paint.color, 0.26);
      line(done, RIVAL_BALLAST, 0.15);
      line(done, TIE_COLOR, 0.15, [0.07, 0.13]);
    } else {
      line(done, GHOST_CASING_COLOR, px(0.2, 4));
      line(done, paint.color, px(0.14, 2.6));
    }
  }
  ctx.setLineDash([]);
  const stations = rival.towns
    .filter((town) =>
      rival.lines.some(
        (l) => l.openedTick !== undefined && (l.a === town.cityId || l.b === town.cityId),
      ),
    )
    .map((town) => town.tile);
  for (const l of rival.lines)
    if (l.freight && l.openedTick !== undefined)
      stations.push(l.freight.fromTile, l.freight.toTile);
  for (const tile of stations) {
    const x = (tile % w) + 0.5;
    const y = Math.floor(tile / w) + 0.5;
    if (!near) {
      const r = px(0.3, 4);
      ctx.fillStyle = GHOST_CASING_COLOR;
      ctx.fillRect(x - r - 1 / size, y - r - 1 / size, 2 * r + 2 / size, 2 * r + 2 / size);
      ctx.fillStyle = paint.color;
      ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
      continue;
    }
    stationHouse(ctx, x, y, paint);
  }
  ctx.restore();
}

/** A small timber depot with a roof of its colour and a flag, on the tile above the rails. */
function stationHouse(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  paint: ReturnType<typeof rivalColors>,
): void {
  const box = (dx: number, dy: number, bw: number, bh: number, color: string): void => {
    ctx.fillStyle = color;
    ctx.fillRect(x + dx, y + dy, bw, bh);
  };
  box(-0.42, -0.36, 0.86, 0.32, "rgba(20, 15, 10, 0.3)");
  box(-0.46, -0.16, 0.92, 0.09, "#C9B48F");
  box(-0.36, -0.42, 0.72, 0.26, "#EFE3C8");
  box(-0.3, -0.29, 0.1, 0.13, "#4A3A2C");
  box(-0.08, -0.29, 0.16, 0.08, "#6E8AA0");
  box(0.18, -0.29, 0.1, 0.13, "#4A3A2C");
  box(-0.42, -0.54, 0.84, 0.11, paint.roof);
  box(-0.42, -0.45, 0.84, 0.09, paint.color);
  box(0.24, -0.84, 0.03, 0.32, "#3B3430");
  ctx.fillStyle = paint.color;
  ctx.beginPath();
  ctx.moveTo(x + 0.27, y - 0.84);
  ctx.lineTo(x + 0.52, y - 0.76);
  ctx.lineTo(x + 0.27, y - 0.68);
  ctx.fill();
}

/** Where a train's head is, and which way it goes, after `tiles` of travel up and down a line. */
export function shuttle(
  tiles: number,
  length: number,
  train: number,
): { head: number; back: boolean } {
  const run = Math.max(0, length - train);
  const cycle = 2 * (run + STAND_TILES);
  const at = ((tiles % cycle) + cycle) % cycle;
  const back = at >= cycle / 2;
  const s = Math.min(run, back ? at - cycle / 2 : at);
  // the engine runs round its train at the end: the train stands on the same rails, headed the other way
  return back ? { head: length - train - s, back } : { head: train + s, back };
}

export function drawRivalTrains(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  viewportW: number,
  viewportH: number,
  state: GameState,
  alpha: number,
): void {
  const rival = running(state);
  if (!rival) return;
  const { year } = calendarFromTicks(state.startYear, state.ticks);
  const paint = rivalColors(rival.who);
  const size = TILE_SIZE * camera.zoom;
  const era = eraBucket(year);
  for (const line of rival.lines) {
    if (line.openedTick === undefined) continue;
    const engine = engineOfLine(state, line);
    const cars = carsOfLine(line);
    const consist = LOCO_LEN + cars.length * (CAR_LEN + GAP);
    const travelled =
      ((state.ticks + alpha) * engine.maxSpeedKmh * CRUISE) / TICKS_PER_TILE_DIVISOR;
    const margin = size * (consist + 1);
    const curve = routeOf(line, state.map.width);
    const length = lengthOf(curve);
    const cycle = 2 * (Math.max(0, length - consist) + STAND_TILES);
    for (let i = 0; i < line.trains; i++) {
      const { head, back } = shuttle(travelled + (i / line.trains) * cycle, length, consist);
      const place = (behind: number) => {
        const p = pointAt(curve, Math.min(length, Math.max(0, head + (back ? behind : -behind))));
        const s = camera.worldToScreen(p.x * TILE_SIZE, p.y * TILE_SIZE, viewportW, viewportH);
        return { x: s.x, y: s.y, angle: back ? p.angle + Math.PI : p.angle };
      };
      const h = place(LOCO_LEN / 2);
      if (h.x < -margin || h.y < -margin || h.x > viewportW + margin || h.y > viewportH + margin)
        continue;
      if (camera.zoom < SPRITE_ZOOM) {
        ctx.beginPath();
        ctx.arc(h.x, h.y, 3.5, 0, Math.PI * 2);
        ctx.fillStyle = paint.light;
        ctx.fill();
        ctx.strokeStyle = paint.color;
        ctx.lineWidth = 2;
        ctx.stroke();
        continue;
      }
      for (let c = cars.length - 1; c >= 0; c--) {
        const v = place(LOCO_LEN + GAP + c * (CAR_LEN + GAP) + CAR_LEN / 2);
        drawCarCached(
          ctx,
          v.x,
          v.y,
          v.angle,
          size,
          CAR_LEN,
          WIDTH,
          cars[c]!,
          era,
          true,
          spriteDpr(),
        );
        ctx.save();
        ctx.translate(v.x, v.y);
        ctx.rotate(v.angle);
        ctx.fillStyle = paint.color;
        ctx.globalAlpha = 0.95;
        ctx.fillRect(-0.11 * size, -0.035 * size, 0.22 * size, 0.07 * size);
        ctx.restore();
      }
      drawLocoCached(ctx, h.x, h.y, h.angle, size, LOCO_LEN, WIDTH, engine, spriteDpr());
    }
  }
}

/** The town it is on its way to, for its pennant. */
export function rivalTargets(state: GameState): Array<{ x: number; y: number }> {
  const line = running(state)?.lines.find((l) => l.openedTick === undefined);
  const city = line && state.cities[line.b];
  return city ? [{ x: city.anchorX, y: city.anchorY }] : [];
}
