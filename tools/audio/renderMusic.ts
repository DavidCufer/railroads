/**
 * Renders every piece of the soundtrack to WAV through the game's own instruments and mix:
 *   npx tsx tools/audio/renderMusic.ts <folder> [piece ...]
 * With "effects" among the names it also writes the game's effects at their in-game loudness ("Normal"), to compare against.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { arrange } from "../../src/audio/music/arrange";
import { renderPiece } from "../../src/audio/music/mix";
import { PIECE_IDS, PIECES, type PieceId } from "../../src/audio/music/pieces";
import { synthesize, type SoundName } from "../../src/audio/synth";

/** `engine.ts`'s gains times its "Normal" master, for a few typical effects. */
const EFFECTS: Partial<Record<SoundName, number>> = {
  build: 0.29 * 1.8,
  station: 0.19 * 1.8,
  fanfare: 0.24 * 1.8,
  alarm: 0.19 * 1.8,
  coin: 0.09 * 1.8,
  steamWhistle: 0.22 * 1.8,
  chuffA: 0.28 * 1.8,
  click: 0.05 * 1.8,
};

function wav(channels: Float32Array[], rate: number): Buffer {
  const frames = (channels[0] as Float32Array).length;
  const bytes = frames * channels.length * 2;
  const out = Buffer.alloc(44 + bytes);
  out.write("RIFF", 0);
  out.writeUInt32LE(36 + bytes, 4);
  out.write("WAVEfmt ", 8);
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(channels.length, 22);
  out.writeUInt32LE(rate, 24);
  out.writeUInt32LE(rate * channels.length * 2, 28);
  out.writeUInt16LE(channels.length * 2, 32);
  out.writeUInt16LE(16, 34);
  out.write("data", 36);
  out.writeUInt32LE(bytes, 40);
  let at = 44;
  for (let i = 0; i < frames; i++)
    for (const c of channels) {
      out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, c[i] as number)) * 32767), at);
      at += 2;
    }
  return out;
}

const [folder, ...names] = process.argv.slice(2);
if (!folder) throw new Error("usage: npx tsx tools/audio/renderMusic.ts <folder> [piece ...]");
mkdirSync(folder, { recursive: true });
const wanted = names.filter((n) => n !== "effects") as PieceId[];
const samples = new Map<string, Float32Array>();
for (const id of wanted.length ? wanted : names.length ? [] : PIECE_IDS) {
  const started = performance.now();
  const arrangement = arrange(PIECES[id]);
  const { left, right, rate } = renderPiece(arrangement, PIECES[id].trim, 44100, samples);
  writeFileSync(join(folder, `${id}.wav`), wav([left, right], rate));
  let peak = 0;
  let jump = 0;
  for (const c of [left, right])
    for (let i = 1; i < c.length; i++) {
      peak = Math.max(peak, Math.abs(c[i] as number));
      jump = Math.max(jump, Math.abs((c[i] as number) - (c[i - 1] as number)));
    }
  console.log(
    `${id}: "${PIECES[id].title}" ${arrangement.length.toFixed(0)} s, ${arrangement.notes.length} notes, ` +
      `peak ${peak.toFixed(3)}, largest step ${jump.toFixed(3)}, ${((performance.now() - started) / 1000).toFixed(1)} s to render`,
  );
}
if (names.includes("effects"))
  for (const [name, gain] of Object.entries(EFFECTS) as Array<[SoundName, number]>) {
    const x = synthesize(name, 44100).map((v) => v * gain * Math.SQRT1_2);
    writeFileSync(join(folder, `fx-${name}.wav`), wav([x, x], 44100));
  }
