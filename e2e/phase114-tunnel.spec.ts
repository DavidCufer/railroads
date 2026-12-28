import { expect, test } from "@playwright/test";
import "./gameWindow";

/** Phase 114: drawing over a ridge offers a tunnel; choosing it bores one, and a train goes through. */
test.use({ deviceScaleFactor: 2 });

test("the build bar offers a tunnel through a ridge", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 360 });
  await page.addInitScript(() => window.localStorage.setItem("railroads.hintsSeen", "1"));
  await page.goto("/?debug=1&debugHud=0");
  await page.waitForFunction(() => window.__game !== undefined);
  await page.evaluate(() => {
    const game = window.__game!;
    game.regenerate({ seed: 1, region: "central-eu", startYear: 1900 });
    game.setSpeed(0);
    game.debugSetCash(20_000_000);
    const map = game.getMap() as unknown as {
      width: number;
      terrain: Uint8Array;
      elevation: Uint8Array;
      elevationRaw: Float32Array;
      riverNext: Int32Array;
      riverFlow: Uint16Array;
      industryId: Int16Array;
      cityId: Int16Array;
    };
    // flat ground with a ridge running north-south across it
    for (let y = 36; y < 66; y++)
      for (let x = 26; x < 76; x++) {
        const i = y * map.width + x;
        const height = x < 44 || x > 55 ? 1 : x <= 49 ? x - 42 : 57 - x;
        map.riverNext[i] = -1;
        map.riverFlow[i] = 0;
        map.industryId[i] = -1;
        map.cityId[i] = -1;
        map.elevation[i] = height;
        map.elevationRaw[i] = height / 9;
        map.terrain[i] = height >= 5 ? 3 : height >= 2 ? 2 : 0;
      }
    game.camera.setZoom(0.6);
    game.camera.setCenter(50.5 * 32, 50.5 * 32);
  });
  await page.locator('.toolbar button[aria-label="Track"]').click();
  const [from, to] = await page.evaluate(() =>
    [38, 62].map((x) => window.__game!.tileScreenPoint(x, 49)),
  );
  await page.mouse.move(from!.x, from!.y);
  await page.mouse.down();
  await page.mouse.move(to!.x, to!.y, { steps: 8 });
  await page.mouse.up();

  const over = page.getByTestId("way-over");
  const through = page.getByTestId("way-through");
  await expect(over).toHaveAttribute("aria-pressed", "true");
  await expect(through).toContainText("Tunnel $");
  expect((await through.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  // the ridge ends a few tiles north of the drag, so the drawn line goes round its end
  await expect(over).toHaveText("Round");
  await page.screenshot({ path: "docs/screenshots/phase-114-tunnel-round.png" });
  await through.click();
  await expect(page.getByTestId("tunnel-note")).toContainText("goods trains");
  await page.screenshot({ path: "docs/screenshots/phase-114-tunnel-offer.png" });
  await page.locator(".confirm-bar-build").click();

  const bored = await page.evaluate(() => {
    const state = window.__game!.getState() as {
      trackGraph: { allEdges: () => Array<{ tunnel?: unknown }> };
    };
    return state.trackGraph.allEdges().filter((e) => e.tunnel).length;
  });
  expect(bored).toBeGreaterThanOrEqual(8);
});
