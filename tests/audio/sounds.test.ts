import { describe, expect, it } from "vitest";
import { isTooSoon } from "../../src/audio/engine";
import { coinSound, engineSound, newsSound } from "../../src/audio/eventSounds";
import {
  MAP_SOUND_MIN_ZOOM,
  GUST_EVERY_S,
  clackInterval,
  gustAt,
  puffInterval,
  screenGain,
  wavesVolume,
} from "../../src/audio/mapSounds";
import { SOUND_NAMES, synthesize } from "../../src/audio/synth";
import type { NewsItem } from "../../src/sim/news";

const RATE = 22050;

describe("synthesised sounds", () => {
  for (const name of SOUND_NAMES) {
    it(`${name} is a clean sample`, () => {
      const x = synthesize(name, RATE);
      const seconds = x.length / RATE;
      expect(seconds).toBeGreaterThan(0.03);
      expect(seconds).toBeLessThan(10);
      let peak = 0;
      let sum = 0;
      let step = 0;
      for (let i = 0; i < x.length; i++) {
        const v = x[i] as number;
        if (!Number.isFinite(v)) throw new Error(`${name}: sample ${i} is ${v}`);
        peak = Math.max(peak, Math.abs(v));
        sum += v;
        if (i > 0) step = Math.max(step, Math.abs(v - (x[i - 1] as number)));
      }
      expect(peak).toBeCloseTo(0.9, 3);
      expect(Math.abs(sum / x.length)).toBeLessThan(0.02);
      const last = x[x.length - 1] as number;
      // A loop runs on from its end into its start; anything else ends in silence.
      if (name.endsWith("Loop"))
        expect(Math.abs(last - (x[0] as number))).toBeLessThanOrEqual(step);
      else expect(Math.abs(last)).toBeLessThan(0.001);
    });
  }

  it("are the same every time", () => {
    expect(synthesize("chuffA", RATE)).toEqual(synthesize("chuffA", RATE));
  });
});

describe("what is heard", () => {
  it("fades to the edge of the view and with the zoom", () => {
    const middle = screenGain(400, 180, 800, 360, 2);
    expect(middle).toBeCloseTo(1);
    expect(screenGain(700, 180, 800, 360, 2)).toBeLessThan(middle);
    expect(screenGain(400, 180, 800, 360, 1)).toBeLessThan(middle);
    expect(screenGain(400, 180, 800, 360, MAP_SOUND_MIN_ZOOM - 0.01)).toBe(0);
    expect(screenGain(900, 180, 800, 360, 2)).toBe(0);
  });

  it("has long quiet between gusts, and waves only at the coast", () => {
    let quiet = 0;
    let loudest = 0;
    for (let s = 0; s < GUST_EVERY_S; s++) {
      if (gustAt(s) === 0) quiet++;
      loudest = Math.max(loudest, gustAt(s));
    }
    expect(quiet / GUST_EVERY_S).toBeGreaterThan(0.75);
    expect(loudest).toBeGreaterThan(0.9);
    expect(wavesVolume(0.2)).toBe(0);
    expect(wavesVolume(0.5)).toBeCloseTo(0.5);
    expect(wavesVolume(1)).toBe(1);
  });

  it("puffs and clacks faster at speed, within limits", () => {
    expect(puffInterval(5)).toBeGreaterThan(puffInterval(60));
    expect(puffInterval(400)).toBeCloseTo(1 / 9);
    expect(clackInterval(30)).toBeGreaterThan(clackInterval(90));
    expect(clackInterval(300)).toBe(0.42);
  });

  it("does not repeat coins or the telegraph too quickly", () => {
    expect(isTooSoon("coin", 10, undefined)).toBe(false);
    expect(isTooSoon("coin", 10, 9.8)).toBe(true);
    expect(isTooSoon("coin", 12, 9.8)).toBe(false);
    expect(isTooSoon("chuffA", 10, 9.99)).toBe(false);
  });

  it("rings for bad news and wires the rest", () => {
    const base = { id: 1, tick: 0 };
    expect(newsSound({ ...base, kind: "washout", tile: 1 } as NewsItem)).toBe("alarm");
    expect(newsSound({ ...base, kind: "cityFounded", cityId: 1 } as NewsItem)).toBe("telegraph");
    expect(
      newsSound({ ...base, kind: "goalCompleted", goalId: "x", tier: "gold" } as NewsItem),
    ).toBeNull();
  });

  it("gives a big payment a fuller coin", () => {
    expect(coinSound(100_000).volume).toBeGreaterThan(coinSound(500).volume);
    expect(coinSound(100_000).rate).toBeLessThan(coinSound(500).rate);
    expect(engineSound("americanStandard")).toBe("steamWhistle");
  });
});
