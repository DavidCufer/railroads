/**
 * Phase 114: the picture on a front page, printed like a wood engraving: hatched sky and hills, a town skyline and the actual
 * engine and cars from the side-view art, all in one ink on newsprint.
 */
import { type CargoType } from "../data/cargo";
import { locomotiveById } from "../data/trains";
import {
  ART_HEIGHT_UNITS,
  carWidthUnits,
  drawCarSide,
  drawLocoSide,
  eraBucket,
  locoWidthUnits,
} from "../render/art";
import { hash01 } from "../render/art/draw";

export interface EngravingSpec {
  width: number;
  height: number;
  year: number;
  seed: number;
  locoId?: string;
  cars?: readonly CargoType[];
  /** 0 open country, 1 village, 2 town, 3 city. */
  town: 0 | 1 | 2 | 3;
  townName?: string;
}

const INK = "#2a2118";
const PAPER = "#efe4c9";
const ink = (a: number): string => `rgba(42, 33, 24, ${a})`;

type Ctx = CanvasRenderingContext2D;

function path(ctx: Ctx, points: ReadonlyArray<readonly [number, number]>): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
}

/** Parallel strokes inside the current clip; `slope` is rise per run. */
function hatch(ctx: Ctx, w: number, h: number, gap: number, slope: number, alpha: number): void {
  ctx.strokeStyle = ink(alpha);
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  const reach = Math.abs(slope) * w;
  for (let y = -reach; y < h + reach; y += gap) {
    ctx.moveTo(0, y);
    ctx.lineTo(w, y + slope * w);
  }
  ctx.stroke();
}

/** A filled, outlined shape with optional hatching. */
function block(
  ctx: Ctx,
  w: number,
  h: number,
  points: ReadonlyArray<readonly [number, number]>,
  gap = 0,
  slope = 0,
  alpha = 0.6,
): void {
  path(ctx, points);
  ctx.fillStyle = PAPER;
  ctx.fill();
  if (gap) {
    ctx.save();
    ctx.clip();
    hatch(ctx, w, h, gap, slope, alpha);
    ctx.restore();
    path(ctx, points);
  }
  ctx.strokeStyle = ink(0.85);
  ctx.lineWidth = 0.9;
  ctx.stroke();
}

function sky(ctx: Ctx, w: number, h: number, horizon: number): void {
  // ruled sky, darkest at the top
  for (let y = 3; y < horizon - 4; y += 3.2) {
    ctx.strokeStyle = ink(0.34 * (1 - y / horizon) + 0.04);
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  // a low sun with rays, and two clouds cut out of the ruling
  const sx = w * 0.16;
  const sy = horizon * 0.5;
  ctx.strokeStyle = ink(0.35);
  for (let i = 0; i <= 18; i++) {
    const a = Math.PI + (i / 18) * Math.PI;
    ctx.beginPath();
    ctx.moveTo(sx + Math.cos(a) * 24, sy + Math.sin(a) * 24);
    ctx.lineTo(sx + Math.cos(a) * (i % 2 ? 40 : 54), sy + Math.sin(a) * (i % 2 ? 40 : 54));
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(sx, sy, 19, 0, Math.PI * 2);
  ctx.fillStyle = PAPER;
  ctx.fill();
  ctx.stroke();
  cloud(ctx, w * 0.34, h * 0.13, 0.9);
  cloud(ctx, w * 0.83, h * 0.1, 0.65);
}

function cloud(ctx: Ctx, x: number, y: number, k: number): void {
  const puffs = [
    [-30, 4, 10],
    [-14, -2, 14],
    [6, -6, 16],
    [25, 0, 12],
    [38, 5, 8],
  ] as const;
  ctx.fillStyle = PAPER;
  ctx.strokeStyle = ink(0.45);
  ctx.lineWidth = 0.7;
  for (const [dx, dy, r] of puffs) {
    ctx.beginPath();
    ctx.arc(x + dx * k, y + dy * k, r * k, Math.PI, 0);
    ctx.fill();
    ctx.stroke();
  }
  ctx.fillRect(x - 40 * k, y + 2 * k, 86 * k, 7 * k);
}

function hills(ctx: Ctx, w: number, h: number, base: number, seed: number): void {
  const range = (top: number, step: number, salt: number, gap: number, alpha: number): void => {
    const pts: Array<[number, number]> = [[0, base]];
    for (let i = 0, x = 0; x <= w + step; i++, x += step)
      pts.push([x, top + hash01(seed * 31 + salt + i) * 26 - (i % 2) * 10]);
    pts.push([w, base]);
    block(ctx, w, h, pts, gap, 2.2, alpha);
  };
  range(base - 46, 70, 1, 5, 0.28);
  range(base - 26, 52, 17, 3.6, 0.42);
}

function windows(ctx: Ctx, x: number, y: number, w: number, h: number): void {
  ctx.fillStyle = ink(0.8);
  for (let wy = y + 4; wy < y + h - 6; wy += 8)
    for (let wx = x + 3; wx < x + w - 4; wx += 7) ctx.fillRect(wx, wy, 2.6, 4);
}

function house(
  ctx: Ctx,
  w: number,
  h: number,
  x: number,
  base: number,
  bw: number,
  bh: number,
): void {
  block(ctx, w, h, [
    [x, base],
    [x, base - bh],
    [x + bw, base - bh],
    [x + bw, base],
  ]);
  block(
    ctx,
    w,
    h,
    [
      [x - 2, base - bh],
      [x + bw * 0.5, base - bh - bw * 0.36],
      [x + bw + 2, base - bh],
    ],
    2.2,
    0.7,
    0.75,
  );
  windows(ctx, x, base - bh, bw, bh);
}

function church(ctx: Ctx, w: number, h: number, x: number, base: number): void {
  house(ctx, w, h, x + 14, base, 30, 24);
  block(
    ctx,
    w,
    h,
    [
      [x, base],
      [x, base - 48],
      [x + 15, base - 48],
      [x + 15, base],
    ],
    2.6,
    1.6,
    0.4,
  );
  block(
    ctx,
    w,
    h,
    [
      [x - 1, base - 48],
      [x + 7.5, base - 80],
      [x + 16, base - 48],
    ],
    2,
    -1.4,
    0.7,
  );
  ctx.strokeStyle = ink(0.9);
  ctx.beginPath();
  ctx.moveTo(x + 7.5, base - 80);
  ctx.lineTo(x + 7.5, base - 88);
  ctx.moveTo(x + 4.5, base - 85);
  ctx.lineTo(x + 10.5, base - 85);
  ctx.stroke();
}

function chimney(ctx: Ctx, w: number, h: number, x: number, base: number, seed: number): void {
  house(ctx, w, h, x - 26, base, 26, 22);
  block(
    ctx,
    w,
    h,
    [
      [x, base],
      [x + 2, base - 62],
      [x + 9, base - 62],
      [x + 11, base],
    ],
    2.4,
    0,
    0.45,
  );
  puffs(ctx, x + 6, base - 68, 1, seed, 0.7);
}

/** Smoke drifting back from a chimney. */
function puffs(ctx: Ctx, x: number, y: number, dir: number, seed: number, k: number): void {
  for (let i = 0; i < 6; i++) {
    const r = (4 + i * 2.1) * k;
    const px = x - dir * i * i * 2.4 * k - dir * i * 5 * k;
    const py = y - Math.sqrt(i) * 9 * k + hash01(seed + i) * 4;
    for (let j = 0; j < 3; j++) {
      ctx.beginPath();
      ctx.arc(
        px + (j - 1) * r * 0.7,
        py + hash01(seed + i * 7 + j) * r * 0.5,
        r * 0.75,
        0,
        Math.PI * 2,
      );
      ctx.fillStyle = PAPER;
      ctx.fill();
      ctx.strokeStyle = ink(0.55 - i * 0.05);
      ctx.lineWidth = 0.7;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(px + (j - 1) * r * 0.7, py, r * 0.48, 0.2, 2);
      ctx.stroke();
    }
  }
}

function skyline(ctx: Ctx, w: number, h: number, base: number, spec: EngravingSpec): void {
  if (spec.town === 0) {
    // a telegraph line across the open country
    ctx.strokeStyle = ink(0.8);
    ctx.lineWidth = 1;
    for (let x = 40; x < w; x += 110) {
      ctx.beginPath();
      ctx.moveTo(x, base);
      ctx.lineTo(x, base - 46);
      ctx.moveTo(x - 7, base - 43);
      ctx.lineTo(x + 7, base - 43);
      ctx.moveTo(x, base - 43);
      ctx.quadraticCurveTo(x + 55, base - 33, x + 110, base - 43);
      ctx.stroke();
    }
    return;
  }
  const count = [0, 8, 13, 19][spec.town]!;
  for (let i = 0; i < count; i++) {
    const r = hash01(spec.seed * 13 + i);
    const x = (i + 0.2 + r * 0.5) * (w / count);
    const tall = spec.town === 3 ? 30 : spec.town === 2 ? 22 : 15;
    house(ctx, w, h, x, base - (i % 3) * 3, 18 + r * 18, 12 + hash01(i + spec.seed) * tall);
  }
  church(ctx, w, h, w * (0.58 + hash01(spec.seed) * 0.1), base);
  if (spec.town >= 2) chimney(ctx, w, h, w * 0.1, base, spec.seed + 3);
  if (spec.town === 3) {
    chimney(ctx, w, h, w * 0.92, base, spec.seed + 9);
    church(ctx, w, h, w * 0.79, base);
  }
}

/** The station building with its name over the door. */
function depot(ctx: Ctx, w: number, h: number, base: number, name: string): void {
  ctx.font = "700 14px 'Playfair Display', Georgia, serif";
  const bw = Math.min(230, Math.max(110, ctx.measureText(name.toUpperCase()).width + 36));
  const x = w * 0.35 - bw / 2;
  const top = base - 46;
  block(ctx, w, h, [
    [x, base],
    [x, top],
    [x + bw, top],
    [x + bw, base],
  ]);
  block(
    ctx,
    w,
    h,
    [
      [x - 10, top],
      [x + 14, top - 17],
      [x + bw - 14, top - 17],
      [x + bw + 10, top],
    ],
    2.4,
    0.8,
    0.75,
  );
  // the name board
  ctx.fillStyle = INK;
  ctx.fillRect(x + 6, top + 4, bw - 12, 18);
  ctx.fillStyle = PAPER;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(name.toUpperCase(), x + bw / 2, top + 14);
  for (let ax = x + 9; ax + 12 < x + bw; ax += 20) {
    ctx.beginPath();
    ctx.moveTo(ax, base);
    ctx.lineTo(ax, base - 14);
    ctx.arc(ax + 6, base - 14, 6, Math.PI, 0);
    ctx.lineTo(ax + 12, base);
    ctx.fillStyle = ink(0.7);
    ctx.fill();
  }
}

function track(ctx: Ctx, w: number, h: number, rail: number, seed: number): void {
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, rail, w, h - rail);
  ctx.strokeStyle = ink(0.9);
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, rail);
  ctx.lineTo(w, rail);
  ctx.stroke();
  ctx.fillStyle = ink(0.75);
  for (let x = 3; x < w; x += 11) ctx.fillRect(x, rail + 2, 6, 3);
  // ballast and grass as short engraved strokes
  ctx.strokeStyle = ink(0.5);
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  for (let i = 0; i < 420; i++) {
    const x = hash01(seed + i * 3) * w;
    const y = rail + 7 + hash01(seed + i * 3 + 1) ** 0.8 * (h - rail - 8);
    const len = 2 + (y - rail) * 0.35;
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y - (hash01(i) - 0.5) * 2);
  }
  ctx.stroke();
}

/** The slope below the town, down to the track. */
function bank(ctx: Ctx, w: number, h: number, top: number, rail: number): void {
  block(
    ctx,
    w,
    h,
    [
      [-2, rail],
      [-2, top],
      [w + 2, top],
      [w + 2, rail],
    ],
    4.5,
    -0.55,
    0.22,
  );
}

/** The train in one ink: its own colours become tones of the ink, ruled with fine lines where they are light. */
function printTrain(spec: EngravingSpec, trainH: number, dpr: number): HTMLCanvasElement | null {
  const def = spec.locoId ? locomotiveById(spec.locoId) : undefined;
  if (!def) return null;
  const u = trainH / ART_HEIGHT_UNITS;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(spec.width * dpr);
  canvas.height = Math.round(trainH * dpr);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.scale(dpr, dpr);
  const era = eraBucket(spec.year);
  // the engine stands to the right; the cars run back and, if long, out of the picture
  let x = spec.width * 0.9 - locoWidthUnits(def) * u;
  drawLocoSide(ctx, def, x, 0, trainH, { ground: false });
  for (const cargo of spec.cars ?? []) {
    const cw = carWidthUnits(cargo, era) * u;
    x -= cw + 1.2 * u;
    if (x + cw < 0) break;
    drawCarSide(ctx, cargo, era, 1, x, 0, trainH, { ground: false });
    ctx.fillStyle = INK;
    ctx.fillRect(x + cw - 1, trainH * (20 / 24), 1.2 * u + 2, Math.max(1.5, 0.6 * u));
  }
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = image.data;
  const dark = [42, 33, 24];
  const light = [239, 228, 201];
  const line = Math.max(2, Math.round(2.2 * dpr));
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    const lum = (0.3 * d[i]! + 0.59 * d[i + 1]! + 0.11 * d[i + 2]!) / 255;
    const row = Math.floor(i / 4 / canvas.width);
    const col = (i / 4) % canvas.width;
    // contrast, then ruled lines through the middle tones
    let t = Math.max(0, Math.min(1, (lum - 0.16) * 1.55));
    if (t > 0.18 && t < 0.82 && (row + Math.floor(col / (9 * dpr))) % line === 0) t -= 0.34;
    t = Math.max(0, t);
    for (let k = 0; k < 3; k++) d[i + k] = dark[k]! + (light[k]! - dark[k]!) * t;
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

export function drawEngraving(spec: EngravingSpec): HTMLCanvasElement {
  const { width: w, height: h } = spec;
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  ctx.scale(dpr, dpr);
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, w, h);
  const rail = h - 22;
  const trainH = Math.round(h * (spec.town ? 0.42 : 0.52));
  // the town stands on a terrace, so that it shows above the roofs of the train
  const terrace = spec.town ? rail - Math.round(trainH * 0.82) : rail - 8;
  sky(ctx, w, h, terrace);
  hills(ctx, w, h, terrace, spec.seed);
  skyline(ctx, w, h, terrace, spec);
  if (spec.townName) depot(ctx, w, h, terrace + 2, spec.townName);
  if (spec.town) bank(ctx, w, h, terrace, rail);
  track(ctx, w, h, rail, spec.seed);
  const train = printTrain(spec, trainH, dpr);
  if (train) {
    const def = locomotiveById(spec.locoId!)!;
    const u = trainH / ART_HEIGHT_UNITS;
    ctx.drawImage(train, 0, rail - trainH * (23 / 24), w, trainH);
    if (def.type === "steam")
      puffs(
        ctx,
        w * 0.9 - locoWidthUnits(def) * u * 0.2,
        rail - trainH * 0.98,
        1,
        spec.seed + 5,
        trainH / 70,
      );
  }
  return canvas;
}
