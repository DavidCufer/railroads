/** Cargo pictograms on the map (STYLE §5): a cream badge with a ring in the cargo's colour, drawn once per cargo, shape and size and kept as
 * a small canvas. Round for a place that only ships, square for a works that also buys. Render-only. */
import { CARGO, type CargoType } from "../data/cargo";
import { cargoIconDataUrl } from "../ui/icons";
import { devicePixelRatioNow } from "./pixelSnap";

export const BADGE_COLOR = "#F2E8D5";
/** The palest cargo colours are made for the dark panels; on the cream badge they are drawn darker instead. */
const BADGE_CARGO_COLOR: Partial<Record<CargoType, string>> = {
  passengers: "#2B3A42",
  silverBars: "#66707C",
  enrichedUranium: "#5E7D14",
};

export function badgeColor(cargo: CargoType): string {
  return BADGE_CARGO_COLOR[cargo] ?? CARGO[cargo].color;
}

const images = new Map<CargoType, HTMLImageElement>();

export function cargoImage(cargo: CargoType): HTMLImageElement {
  let img = images.get(cargo);
  if (!img) {
    img = new Image();
    img.src = cargoIconDataUrl(cargo, badgeColor(cargo));
    images.set(cargo, img);
  }
  return img;
}

export type BadgeShape = "round" | "square";

const badges = new Map<string, HTMLCanvasElement>();
/** Room around the badge for its ring and shadow, CSS px. */
const PAD = 2.5;

function badgeCanvas(cargo: CargoType, shape: BadgeShape, r: number): HTMLCanvasElement {
  const dpr = devicePixelRatioNow();
  const key = `${cargo}|${shape}|${r}|${dpr}`;
  const cached = badges.get(key);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = Math.ceil((r + PAD) * 2 * dpr);
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  ctx.scale(dpr, dpr);
  const c = r + PAD;
  const body = (dy: number, grow: number): void => {
    ctx.beginPath();
    const q = r + grow;
    if (shape === "round") ctx.arc(c, c + dy, q, 0, Math.PI * 2);
    else ctx.roundRect(c - q * 0.92, c + dy - q * 0.92, q * 1.84, q * 1.84, q * 0.3);
  };
  ctx.fillStyle = "rgba(20, 16, 10, 0.4)";
  body(0.9, 1);
  ctx.fill();
  ctx.fillStyle = BADGE_COLOR;
  body(0, 0);
  ctx.fill();
  ctx.lineWidth = r >= 7 ? 1.75 : 1.4;
  ctx.strokeStyle = badgeColor(cargo);
  ctx.stroke();
  const img = cargoImage(cargo);
  if (img.complete && img.naturalWidth > 0) {
    const s = r * 1.4;
    ctx.drawImage(img, c - s / 2, c - s / 2, s, s);
    badges.set(key, canvas); // kept once the picture has loaded
  }
  return canvas;
}

export function drawCargoBadge(
  ctx: CanvasRenderingContext2D,
  cargo: CargoType,
  shape: BadgeShape,
  x: number,
  y: number,
  r: number,
): void {
  const size = (r + PAD) * 2;
  ctx.drawImage(badgeCanvas(cargo, shape, r), x - size / 2, y - size / 2, size, size);
}
