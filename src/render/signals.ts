/**
 * Signals and junction works on the map (Phase 114): semaphore arms (colour lights from 1930) at signal boxes, passing
 * loops and station exits showing whether a train is held there, the signal cabin, the flyover deck, and the marks
 * where trains lose time. Read-only.
 */
import { DIRS8 } from "../sim/map/grid";
import type { GameState } from "../sim/state";
import type { Train } from "../sim/trains/types";
import { nodeClearance } from "../sim/track/conflicts";
import { legDirection } from "../sim/track/routes";
import { TILE_SIZE, type Camera } from "./camera";

export const SIGNAL_MIN_ZOOM = 0.7;
const COLOUR_LIGHTS_FROM = 1930;

interface View {
  ctx: CanvasRenderingContext2D;
  camera: Camera;
  w: number;
  h: number;
  mapWidth: number;
}

/** Screen position of a tile's centre, moved by (dx, dy) tiles. */
function screen(v: View, tile: number, dx = 0, dy = 0): { x: number; y: number } {
  return v.camera.worldToScreen(
    ((tile % v.mapWidth) + 0.5 + dx) * TILE_SIZE,
    (Math.floor(tile / v.mapWidth) + 0.5 + dy) * TILE_SIZE,
    v.w,
    v.h,
  );
}

function off(v: View, p: { x: number; y: number }): boolean {
  return p.x < -60 || p.y < -60 || p.x > v.w + 60 || p.y > v.h + 60;
}

function unit(dir: number): [number, number] {
  const [x, y] = DIRS8[dir] as readonly [number, number];
  const len = Math.hypot(x, y);
  return [x / len, y / len];
}

/** One signal at screen point (x, y): post, then an arm (level and red = stop, raised and green = clear) or a lamp. */
function drawSignal(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  stop: boolean,
  lights: boolean,
): void {
  const post = size * 0.36;
  const colour = stop ? "#c0342b" : "#2e9d55";
  ctx.lineCap = "round";
  ctx.strokeStyle = "#f3ead2";
  ctx.lineWidth = Math.max(2.4, size * 0.085);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y - post);
  ctx.stroke();
  ctx.strokeStyle = "#26231d";
  ctx.lineWidth = Math.max(1.2, size * 0.04);
  ctx.stroke();
  if (lights) {
    ctx.fillStyle = "#26231d";
    ctx.beginPath();
    ctx.arc(x, y - post, Math.max(3, size * 0.11), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = stop ? "#ff4b3e" : "#4be07c";
    ctx.beginPath();
    ctx.arc(x, y - post, Math.max(1.9, size * 0.07), 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  const angle = stop ? 0 : -Math.PI / 4;
  const arm = size * 0.26;
  const ex = x + Math.cos(angle) * arm;
  const ey = y - post + Math.sin(angle) * arm;
  ctx.lineCap = "butt";
  for (const [style, width] of [
    ["#f3ead2", Math.max(4.4, size * 0.15)],
    [colour, Math.max(3, size * 0.1)],
  ] as const) {
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x, y - post);
    ctx.lineTo(ex, ey);
    ctx.stroke();
  }
}

/** True if a train stands at junction `node` waiting to come in from leg `from`. */
function heldAtJunction(trains: readonly Train[], node: number, from: number): boolean {
  return trains.some((t) => {
    if (t.crossingWait?.node !== node || t.speed >= 5) return false;
    const i = t.route.indexOf(node, t.routeIndex);
    return i > 0 && t.route[i - 1] === from;
  });
}

/** True if a train stands at the station on `tile` waiting to leave towards `to`. */
function heldAtStation(trains: readonly Train[], tile: number, to: number): boolean {
  return trains.some(
    (t) =>
      (t.status === "waitingForBlock" || t.status === "stuck") &&
      t.waitingOn !== undefined &&
      t.waitingOn.kind !== "platform" &&
      t.route[t.routeIndex] === tile &&
      t.route[t.routeIndex + 1] === to,
  );
}

export function drawSignals(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  viewportW: number,
  viewportH: number,
  state: GameState,
  year: number,
): void {
  if (camera.zoom < SIGNAL_MIN_ZOOM) return;
  const v: View = { ctx, camera, w: viewportW, h: viewportH, mapWidth: state.map.width };
  const size = TILE_SIZE * camera.zoom;
  const graph = state.trackGraph;
  const lights = year >= COLOUR_LIGHTS_FROM;
  ctx.save();
  for (const station of state.stations) {
    if (off(v, screen(v, station.tile))) continue;
    for (const n of graph.neighborsOf(station.tile)) {
      const [ux, uy] = unit(legDirection(graph, station.tile, n));
      const side = graph.getEdge(station.tile, n)?.double ? 0.46 : 0.34;
      // to the right of a train leaving this way
      const p = screen(v, station.tile, ux * 0.8 - uy * side, uy * 0.8 + ux * side);
      drawSignal(ctx, p.x, p.y, size, heldAtStation(state.trains, station.tile, n), lights);
    }
  }
  for (const works of state.interlockings ?? []) {
    if (works.kind !== "box" || off(v, screen(v, works.node))) continue;
    const reach = nodeClearance(graph, works.node) + 0.15;
    for (const n of graph.neighborsOf(works.node)) {
      const [ux, uy] = unit(legDirection(graph, works.node, n));
      const side = graph.getEdge(works.node, n)?.double ? 0.44 : 0.32;
      // to the right of a train coming in from this leg
      const p = screen(v, works.node, ux * reach + uy * side, uy * reach - ux * side);
      drawSignal(ctx, p.x, p.y, size, heldAtJunction(state.trains, works.node, n), lights);
    }
  }
  ctx.restore();
}

/** The direction from `node` that points furthest away from every leg. */
function freeSide(state: GameState, node: number): [number, number] {
  const legs = state.trackGraph
    .neighborsOf(node)
    .map((n) => unit(legDirection(state.trackGraph, node, n)));
  let best: [number, number] = [0, -1];
  let bestScore = Infinity;
  // upper side first, where nothing hides it
  for (let k = 0; k < 16; k++) {
    const a = -Math.PI / 2 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 8);
    const c: [number, number] = [Math.cos(a), Math.sin(a)];
    const score = Math.max(...legs.map(([x, y]) => x * c[0] + y * c[1]));
    if (score < bestScore - 0.01) {
      bestScore = score;
      best = c;
    }
  }
  return best;
}

/** Signal cabins: a small brick box with a row of windows beside the junction, shown from farther out too. */
export function drawSignalBoxes(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  viewportW: number,
  viewportH: number,
  state: GameState,
): void {
  if (camera.zoom < 0.4) return;
  const v: View = { ctx, camera, w: viewportW, h: viewportH, mapWidth: state.map.width };
  const size = TILE_SIZE * camera.zoom;
  ctx.save();
  for (const works of state.interlockings ?? []) {
    if (works.kind !== "box") continue;
    const [sx, sy] = freeSide(state, works.node);
    const p = screen(v, works.node, sx * 0.85, sy * 0.85);
    if (off(v, p)) continue;
    const w = size * 0.56;
    const h = size * 0.34;
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.fillRect(p.x - w / 2 + size * 0.07, p.y - h / 2 + size * 0.07, w, h);
    ctx.fillStyle = "#8f4a34";
    ctx.fillRect(p.x - w / 2, p.y - h / 2, w, h);
    ctx.fillStyle = "#f3e6bd";
    for (let i = 0; i < 4; i++)
      ctx.fillRect(p.x - w / 2 + w * (0.06 + i * 0.235), p.y - h * 0.2, w * 0.17, h * 0.34);
    ctx.fillStyle = "#2f4a3c";
    ctx.beginPath();
    ctx.moveTo(p.x - w * 0.6, p.y - h / 2);
    ctx.lineTo(p.x, p.y - h);
    ctx.lineTo(p.x + w * 0.6, p.y - h / 2);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/** Flyovers, drawn over the trains: the deck carries one line (`upper` draws the trains on it again, clipped). */
export function drawFlyovers(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  viewportW: number,
  viewportH: number,
  state: GameState,
  drawTrainsOnDeck: (trains: readonly Train[]) => void,
): void {
  const v: View = { ctx, camera, w: viewportW, h: viewportH, mapWidth: state.map.width };
  const size = TILE_SIZE * camera.zoom;
  const graph = state.trackGraph;
  for (const works of state.interlockings ?? []) {
    if (works.kind !== "flyover") continue;
    const node = works.node;
    const c = screen(v, node);
    if (off(v, c)) continue;
    const legs = graph.neighborsOf(node);
    if (legs.length !== 4) continue;
    const line = legDirection(graph, node, legs[0] as number) % 4;
    const upper = legs.filter((n) => legDirection(graph, node, n) % 4 === line);
    const double = upper.some((n) => graph.getEdge(node, n)?.double);
    const [ux, uy] = unit(line);
    const angle = Math.atan2(uy, ux);
    const long = size * 2;
    const wide = size * (double ? 0.72 : 0.46);
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(angle);
    ctx.fillStyle = "rgba(0,0,0,0.3)";
    ctx.fillRect(-long * 0.36, -wide / 2 + size * 0.14, long * 0.72, wide);
    ctx.fillStyle = "#b3a78f";
    ctx.fillRect(-long / 2, -wide / 2, long, wide);
    ctx.strokeStyle = "#5b4f3f";
    ctx.lineWidth = Math.max(1, size * 0.04);
    for (let x = -long / 2 + size * 0.1; x < long / 2; x += size * 0.18) {
      ctx.beginPath();
      ctx.moveTo(x, -wide * 0.24);
      ctx.lineTo(x, wide * 0.24);
      ctx.stroke();
    }
    ctx.strokeStyle = "#4a4a50";
    for (const lane of double ? [-0.19, 0.19] : [0])
      for (const rail of [-0.07, 0.07]) {
        const y = (lane + rail) * size;
        ctx.beginPath();
        ctx.moveTo(-long / 2, y);
        ctx.lineTo(long / 2, y);
        ctx.stroke();
      }
    ctx.strokeStyle = "#5e5445";
    ctx.lineWidth = Math.max(2, size * 0.1);
    for (const y of [-wide / 2, wide / 2]) {
      ctx.beginPath();
      ctx.moveTo(-long * 0.4, y);
      ctx.lineTo(long * 0.4, y);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.rect(-long / 2, -wide * 0.46, long, wide * 0.92);
    ctx.clip();
    ctx.rotate(-angle);
    ctx.translate(-c.x, -c.y);
    drawTrainsOnDeck(
      state.trains.filter((t) => {
        const i = t.route.indexOf(node, Math.max(0, t.routeIndex - 8));
        return (
          i >= 0 &&
          i <= t.routeIndex + 8 &&
          (upper.includes(t.route[i - 1] as number) || upper.includes(t.route[i + 1] as number))
        );
      }),
    );
    ctx.restore();
  }
}

export interface WaitMark {
  tile: number;
  /** Train-hours a month. */
  hours: number;
  /** Text under the ring (the Signals tool); empty for the plain warning mark. */
  label: string;
}

/** Rings where trains lose time (red: badly), or a small warning disc when there is no label. */
export function drawWaitMarks(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  viewportW: number,
  viewportH: number,
  mapWidth: number,
  marks: readonly WaitMark[],
  jamHours: number,
): void {
  const v: View = { ctx, camera, w: viewportW, h: viewportH, mapWidth };
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "600 12px system-ui, sans-serif";
  for (const mark of marks) {
    const p = screen(v, mark.tile);
    if (off(v, p)) continue;
    const colour = mark.hours >= jamHours ? "#c0342b" : "#c98a1c";
    if (!mark.label) {
      ctx.fillStyle = colour;
      ctx.strokeStyle = "#f3ead2";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y - 16, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#fff";
      ctx.fillText("!", p.x, p.y - 15.5);
      continue;
    }
    ctx.strokeStyle = "#f3ead2";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 17, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = colour;
    ctx.lineWidth = 3.5;
    ctx.stroke();
    const width = ctx.measureText(mark.label).width + 12;
    ctx.fillStyle = colour;
    ctx.fillRect(p.x - width / 2, p.y + 21, width, 18);
    ctx.fillStyle = "#fff";
    ctx.fillText(mark.label, p.x, p.y + 30);
  }
  ctx.restore();
}
