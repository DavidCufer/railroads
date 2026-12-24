import { expect, test, type Page } from "@playwright/test";
import "./gameWindow";
import { build, centerOn, clearArea, setup, station } from "./p30bHelpers";

/** Phase 104: undo, a build bar that hides nothing, one station price, Finance captions. */
test.use({ deviceScaleFactor: 2 });
const shot = (name: string): string => `docs/screenshots/phase-104-${name}.png`;
const cash = (page: Page): Promise<number> => page.evaluate(() => window.__game!.getCash());
const edges = (page: Page): Promise<number> =>
  page.evaluate(() => window.__game!.getTrackEdges().length);
/** Screen point of a tile's middle, with tile (50, 34) in the middle of the phone view at zoom 1. */
const at = (x: number, y: number): { x: number; y: number } => ({
  x: 400 + (x - 50) * 32,
  y: 180 + (y - 34) * 32,
});

async function drag(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  const a = at(...from);
  const b = at(...to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 6 });
  await page.mouse.move(b.x, b.y, { steps: 6 });
  await page.mouse.up();
}

test("the end of a line is not left under the build bar, and the build can be undone", async ({
  page,
}) => {
  await setup(page);
  await clearArea(page, 20, 80, 20, 60);
  await page.getByRole("button", { name: "Track", exact: true }).click();
  await centerOn(page, 50, 34, 1);
  const undo = page.locator(".undo-build");
  await expect(undo).toBeHidden();
  const money = await cash(page);
  const before = await edges(page);

  // the line ends right where the bar opens
  await drag(page, [50, 30], [50, 38]);
  await expect(page.locator(".confirm-bar-build")).toBeVisible();
  await expect
    .poll(async () => {
      const end = await page.evaluate(() => window.__game!.tileScreenPoint(50, 38));
      const bar = (await page.locator(".confirm-bar").boundingBox())!;
      return bar.y - end.y;
    })
    .toBeGreaterThan(20);
  await page.screenshot({ path: shot("bar") });

  await page.locator(".confirm-bar-build").click();
  expect(await edges(page)).toBe(before + 8);
  const price = money - (await cash(page));
  expect(price).toBeGreaterThan(0);
  await expect(undo).toHaveText(/^Undo \+\$\d/);
  await page.screenshot({ path: shot("undo") });
  await undo.click();
  expect(await edges(page)).toBe(before);
  expect(await cash(page)).toBeCloseTo(money, 2);
  await expect(undo).toBeHidden();
});

test("a new station shows one price, land included, and can be undone", async ({ page }) => {
  await setup(page);
  await clearArea(page, 20, 80, 20, 50);
  await build(
    page,
    Array.from({ length: 21 }, (_, i) => ({ x: 40 + i, y: 34 })),
  );
  await page.getByRole("button", { name: "Station", exact: true }).click();
  await centerOn(page, 50, 34, 1);
  await page.mouse.click(at(44, 34).x, at(44, 34).y);
  await page
    .locator(".chooser-option, .chooser button", { hasText: "Station" })
    .first()
    .click({ timeout: 1500 })
    .catch(() => undefined);
  await expect(page.locator(".panel-title")).toHaveText("New Station");
  for (const type of ["Depot", "Station", "Terminal"]) {
    const btn = page.locator(".station-type-btn", { hasText: type });
    await btn.click();
    const price = await btn.locator(".cost").innerText();
    await expect(page.locator(".panel-action-build")).toHaveText(`Build · ${price}`);
  }
  await expect(page.getByTestId("station-land")).toHaveText(/^\$\d+k of it is land$/);
  await page.screenshot({ path: shot("station") });
  const money = await cash(page);
  await page.locator(".panel-action-build").click();
  expect(await page.evaluate(() => window.__game!.getStations().length)).toBe(1);
  await page.waitForTimeout(400);
  await page.screenshot({ path: shot("sign") });
  await page.locator(".undo-build").click();
  expect(await page.evaluate(() => window.__game!.getStations().length)).toBe(0);
  expect(await cash(page)).toBeCloseTo(money, 2);
});

test("Finance tiles, the train panel and station results say what their numbers are", async ({
  page,
}) => {
  await setup(page);
  await clearArea(page, 20, 80, 20, 50);
  await build(
    page,
    Array.from({ length: 21 }, (_, i) => ({ x: 40 + i, y: 34 })),
  );
  await station(page, 42, 34);
  await station(page, 58, 34);
  const ids = await page.evaluate(() => {
    const g = window.__game!;
    const map = g.getMap() as unknown as { width: number; cityId: Int16Array };
    const state = g.getState() as unknown as { cities: unknown[]; mapContentVersion: number };
    const towns = [
      { name: "Venice", x: 42, population: 40000 },
      { name: "Ljubljana", x: 58, population: 30000 },
    ];
    state.cities.splice(
      0,
      state.cities.length,
      ...towns.map((t, id) => {
        const tiles = Array.from(
          { length: 49 },
          (_, i) => (31 + Math.floor(i / 7)) * map.width + t.x - 3 + (i % 7),
        );
        for (const tile of tiles) map.cityId[tile] = id;
        return { ...t, id, tier: "city", anchorX: t.x, anchorY: 34, coastal: false, tiles };
      }),
    );
    state.mapContentVersion++;
    const [from, to] = g.getStations();
    const r = g.buyTrain(from!.id, "atlantic-4-4-2", ["passengers", "passengers", "passengers"]);
    if (!r.ok) throw new Error(r.reason);
    g.setOrders(r.trainId!, [
      { stationId: from!.id, rule: "auto" },
      { stationId: to!.id, rule: "auto" },
    ]);
    g.runDays(120);
    return { train: r.trainId!, station: from!.id };
  });
  await page.locator(".top-bar button", { hasText: "$" }).first().click();
  await expect(page.locator(".panel-title")).toHaveText("Finance");
  await expect(page.locator(".stat-caption")).toHaveText(["Cash", "Net worth"]);
  await expect(page.locator(".credit-row")).toHaveText(/^Debt\$0 \/ \$\d+k$/);
  await page.waitForTimeout(400);
  await page.screenshot({ path: shot("finance") });
  await page.locator(".panel-close, [aria-label='Close']").first().click();

  await page.evaluate((id) => window.__game!.debugOpenTrain(id), ids.train);
  await expect(page.locator(".train-hero")).toBeVisible();
  await expect(page.getByTestId("route-train")).toHaveText(/^Carries \d+\/\d+$/);
  await page.waitForTimeout(400);
  await page.screenshot({ path: shot("train-route") });
  await page.locator(".tab", { hasText: "Stats" }).click();
  await expect(page.locator(".train-hero")).toHaveCount(0);
  await expect(page.getByTestId("route-train")).toHaveText(
    /Carries \d+ of \d+ a month(: full|, one more train \+\d+)/,
  );
  await page.waitForTimeout(400);
  await page.screenshot({ path: shot("train-stats") });

  await page.evaluate((id) => window.__game!.debugOpenStation(id), ids.station);
  const row = page.locator(".flow-row", { hasText: "Passengers" });
  await expect(page.locator(".flow-head")).toHaveText("SentFaresDelivered");
  await expect(row.locator(".flow-cell")).toHaveText([/^\d+$/, /^\$/, /^\d+$/]);
  await row.scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  await page.screenshot({ path: shot("results") });
});
