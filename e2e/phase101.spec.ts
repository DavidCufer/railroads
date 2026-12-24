import { expect, test } from "@playwright/test";
import "./gameWindow";
import { build, centerOn, clearArea, setup, station } from "./p30bHelpers";

/** Phase 101: a works that needs two inputs says so before the track is paid for (track bar, mine panel, new station). */
test.use({ deviceScaleFactor: 2 });
const shot = (name: string): string => `docs/screenshots/phase-101-${name}.png`;

test("coal to a steel mill: the missing iron ore shows before the line is built", async ({
  page,
}) => {
  await setup(page);
  await clearArea(page, 20, 80, 20, 50);
  await page.evaluate(() => {
    const g = window.__game!;
    const w = g.getMap().width;
    g.debugPlaceIndustry(32 * w + 44, "coalMine");
    g.debugPlaceIndustry(32 * w + 56, "steelMill");
  });
  await centerOn(page, 50, 34, 1);

  // The mine: its nearest buyer is the mill
  await page.getByRole("button", { name: "Info", exact: true }).click();
  const at = (x: number, y: number): { x: number; y: number } => ({
    x: 400 + (x - 50) * 32,
    y: 180 + (y - 34) * 32,
  });
  await page.mouse.click(at(44, 32).x, at(44, 32).y);
  await expect(page.locator(".panel-title")).toHaveText("Coal Mine");
  await expect(page.getByTestId("missing-input")).toHaveText(
    "Steel Mill stops buying without iron ore",
  );
  await page.getByTestId("missing-input").scrollIntoViewIfNeeded();
  await page.screenshot({ path: shot("mine") });
  await page.locator(".panel-close, [aria-label='Close']").first().click();

  // The track bar, before the money is spent
  await page.getByRole("button", { name: "Track", exact: true }).click();
  await centerOn(page, 50, 34, 1);
  await page.mouse.move(at(44, 33).x, at(44, 33).y);
  await page.mouse.down();
  await page.mouse.move(at(50, 33).x, at(50, 33).y, { steps: 6 });
  await page.mouse.move(at(56, 33).x, at(56, 33).y, { steps: 6 });
  await page.mouse.up();
  await expect(page.locator(".confirm-bar-build")).toBeVisible();
  await expect(page.getByTestId("missing-input")).toHaveText(
    "Steel Mill stops buying without iron ore",
  );
  await page.screenshot({ path: shot("track") });
  await page.locator(".confirm-bar-cancel").click();
  await expect(page.getByTestId("missing-input")).toHaveCount(0);

  // A track that ends nowhere near the works says nothing
  await page.mouse.move(at(44, 37).x, at(44, 37).y);
  await page.mouse.down();
  await page.mouse.move(at(54, 37).x, at(54, 37).y, { steps: 6 });
  await page.mouse.up();
  await expect(page.locator(".confirm-bar-build")).toBeVisible();
  await expect(page.getByTestId("missing-input")).toHaveCount(0);
  await page.locator(".confirm-bar-cancel").click();
});

test("the new-station sheet by a mill names both inputs, and nothing once trains bring them", async ({
  page,
}) => {
  await setup(page);
  await clearArea(page, 20, 80, 20, 50);
  await page.evaluate(() => {
    const g = window.__game!;
    const w = g.getMap().width;
    g.debugPlaceIndustry(32 * w + 44, "coalMine");
    g.debugPlaceIndustry(34 * w + 44, "ironMine");
    g.debugPlaceIndustry(32 * w + 56, "steelMill");
  });
  await build(
    page,
    Array.from({ length: 21 }, (_, i) => ({ x: 44 + i, y: 33 })),
  );
  await centerOn(page, 56, 33, 1);
  await page.getByRole("button", { name: "Station", exact: true }).click();
  const place = async (): Promise<void> => {
    await page.mouse.click(400, 180);
    const chooser = page.locator('[data-testid="chooser"]'); // plain straight track: station or passing loop
    await chooser.getByText("Station", { exact: true }).click();
  };
  await place();
  await expect(page.getByTestId("missing-input")).toHaveText(
    "Steel Mill needs both coal and iron ore",
  );
  await page.waitForTimeout(400); // the sheet slides in
  await page.getByTestId("missing-input").scrollIntoViewIfNeeded();
  await page.screenshot({ path: shot("station") });
  await page.locator(".panel-action-cancel").click();

  await station(page, 44, 33);
  await station(page, 57, 33);
  await page.evaluate(() => {
    const g = window.__game!;
    const st = g.getStations();
    const r = g.buyTrain(st[0]!.id, "atlantic-4-4-2", ["coal", "ironOre"]);
    if (!r.ok) throw new Error(String(r.reason));
    g.setOrders(r.trainId!, [
      { stationId: st[0]!.id, rule: "auto" },
      { stationId: st[1]!.id, rule: "auto" },
    ]);
  });
  await centerOn(page, 55, 33, 1);
  await place();
  await expect(page.locator(".station-economy")).toBeVisible();
  await expect(page.getByTestId("missing-input")).toHaveCount(0);
});
