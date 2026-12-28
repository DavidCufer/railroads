import { expect, test, type Page } from "@playwright/test";
import "./gameWindow";
import { build, clearArea, lineWithTrain, range, station } from "./p30bHelpers";
import { pickTool } from "./tools";

/** Phase 114, panel polish: the UX faults of docs/explore/ideas-114.md, section 1, that live in the panels. */

const shot = async (page: Page, name: string): Promise<void> => {
  await page.waitForTimeout(400); // the panel slides in
  const kept = ["cars", "engine", "no-shed", "signals", "train"].includes(name);
  const dir = kept ? "docs/screenshots" : "test-results";
  await page.screenshot({ path: `${dir}/phase-114-panels-${name}.png` });
};

const open = (page: Page, button: string): Promise<void> => page.locator(button).click();
const close = (page: Page): Promise<void> => page.locator(".panel-close").first().click();

test("a station without a shed builds it from the footer, then offers Buy train", async ({
  page,
}) => {
  const { a } = await lineWithTrain(page);
  await clearArea(page, 50, 70, 40, 44);
  await build(
    page,
    range(5, (i) => ({ x: 52 + i, y: 42 })),
  );
  await station(page, 52, 42);
  const id = await page.evaluate(() => window.__game!.getStations().slice(-1)[0]!.id);
  expect(id).not.toBe(a);
  await page.evaluate((s) => window.__game!.debugOpenStation(s), id);
  await shot(page, "no-shed");
  const btn = page.locator(".station-build-shed-btn");
  await expect(btn).toContainText("Build Engine Shed · $");
  const cash = await page.evaluate(() => window.__game!.getCash());
  await btn.click();
  await expect(page.locator(".station-buy-train-btn")).toBeEnabled();
  expect(await page.evaluate(() => window.__game!.getCash())).toBeLessThan(cash);
});

test("train panel, car tiles, engine words and the Lines list", async ({ page }) => {
  const { a, trainId } = await lineWithTrain(page);
  await page.evaluate(() => window.__game!.runDays(40));
  await page.evaluate(() => window.__game!.setSpeed(0));
  await page.evaluate((id) => window.__game!.debugOpenTrain(id), trainId);
  await shot(page, "train");
  // stops come before the car strip
  const stops = await page.locator(".route-timeline").boundingBox();
  const hero = await page.locator(".train-hero").boundingBox();
  expect(stops!.y).toBeLessThan(hero!.y);
  const layUp = page.locator(".train-layup-btn");
  await expect(layUp).toHaveText("Lay up");
  expect((await layUp.boundingBox())!.height).toBeGreaterThanOrEqual(44);

  await page.locator(".train-edit-btn").click();
  await expect(page.locator('.car-tile[data-cargo="passengers"] .car-tile-cap')).toHaveText(
    /^\d+ seats · \$[\d.]+k$/,
  );
  await shot(page, "cars");
  await page.locator(".sheet .sheet-close").first().click();
  await close(page);

  await open(page, ".train-list-button");
  await page.getByTestId("list-sort-lines").click();
  const meta = page.locator(".line-row .card-meta").first();
  expect(await meta.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
  await shot(page, "lines");
  await close(page);

  await page.evaluate((id) => window.__game!.debugOpenStation(id), a);
  await page.locator(".station-buy-train-btn").click();
  await expect(page.locator(".eng-stat-label").first()).toHaveText("speed");
  await expect(page.locator(".eng-stat-label")).toHaveCount(5);
  await shot(page, "engine");
});

test("a losing train says why, in Finance's words", async ({ page }) => {
  const { trainId } = await lineWithTrain(page);
  await page.evaluate(() => window.__game!.runDays(400));
  await page.evaluate(() => window.__game!.setSpeed(0));
  await page.evaluate((id) => {
    const s = window.__game!.getState() as unknown as {
      trains: Array<{ id: number; profit: { thisYear: { revenue: number; repairs: number } } }>;
    };
    const t = s.trains.find((x) => x.id === id)!;
    t.profit.thisYear.repairs += 5_000_000;
  }, trainId);
  await open(page, ".train-list-button");
  await expect(page.getByTestId("train-why")).not.toBeEmpty();
  await shot(page, "losing");
});

test("a queue warning opens the station's upgrade", async ({ page }) => {
  await lineWithTrain(page);
  await page.evaluate(() => {
    const g = window.__game!;
    const w = g.getMap().width;
    const path = Array.from({ length: 13 }, (_, i) => 35 * w + 52 + i);
    g.upgradeTrackPath(path);
    const s = g.getState() as unknown as {
      ticks: number;
      nextNewsId: number;
      news: unknown[];
      trains: Array<{ route: number[] }>;
    };
    const first = s.trains[0]!;
    first.route = path;
    s.trains.push({ ...first, route: path });
    s.news.push({ id: s.nextNewsId++, tick: s.ticks, kind: "trafficJam", tile: 35 * w + 62 });
  });
  await open(page, ".news-button");
  const row = page.locator(".news-item", { hasText: "queue near" });
  await expect(row).toContainText("add platforms");
  await row.click();
  await expect(page.locator(".station-upgrade-btn")).toBeVisible();
  await expect(page.locator(".station-upgrade-btn")).toContainText("Terminal");
  await shot(page, "upgrade");
});

test("contract offers, late goals and the works switch say what they mean", async ({ page }) => {
  await lineWithTrain(page);
  await page.evaluate(() => window.__game!.runDays(200));
  await page.evaluate(() => window.__game!.setSpeed(0));
  await page.evaluate(() => {
    const g = window.__game!;
    const w = g.getMap().width;
    const cityId = g.debugPlaceCity([49 + 35 * w, 50 + 35 * w], 9_000);
    const s = g.getState() as unknown as {
      ticks: number;
      contracts: { nextId: number; offers: unknown[] };
    };
    s.contracts.offers.push({
      id: s.contracts.nextId++,
      kind: "delivery",
      cityId,
      cargo: "goods",
      target: 300,
      reward: 85_000,
      progress: 0,
      offeredTick: s.ticks,
      expiresTick: s.ticks + 30 * 24,
      durationTicks: 360 * 24,
    });
  });
  await open(page, ".contracts-button");
  await expect(page.locator(".contract-meta").first()).toContainText(/\d+ days? to accept/);
  await shot(page, "contracts");
  await close(page);

  await page.evaluate(() => {
    const s = window.__game!.getState() as unknown as {
      goals: Array<{ def: { byYear?: number; withinYear?: number } }>;
    };
    const def = s.goals[0]!.def;
    if (def.withinYear !== undefined) def.withinYear = 1890;
    else def.byYear = 1890;
  });
  await open(page, ".goals-button");
  await shot(page, "goals");
  await expect(page.locator(".goal-overdue")).toHaveText("Late, still pays");
  await expect(page.locator(".goal-reward").first()).toContainText("land");
  await close(page);

  await pickTool(page, "Signals");
  await expect(page.locator(".signals-explain")).toHaveText(
    "Builds loops and signals where trains queue",
  );
  await shot(page, "signals");
});

test("the cash screen counts the same 12 months as the Money tab", async ({ page }) => {
  await lineWithTrain(page);
  // a town at each end, so that there is money coming in
  await page.evaluate(() => {
    const g = window.__game!;
    const w = g.getMap().width;
    for (const x of [49, 66])
      g.debugPlaceCity(
        [x + 35 * w, x + 1 + 35 * w, x + 34 * w, x + 1 + 34 * w],
        x < 55 ? 24_000 : 9_000,
      );
  });
  await page.evaluate(() => window.__game!.runDays(500));
  await page.evaluate(() => window.__game!.setSpeed(0));
  await open(page, ".top-bar .cash");
  const income = await page.locator(".fin-panel .panel-body").innerText();
  const money = /Money in\s+\+(\$[\d.]+[kM]?)/.exec(income)![1]!;
  await page.getByTestId("fin-cash").click();
  const flow = page.getByTestId("fin-cashflow");
  await expect(flow).toContainText(`Money in+${money}`);
  await expect(flow).toContainText("This month so far");
  await shot(page, "cash");
});

test("Load Game from the in-game menu", async ({ page }) => {
  await lineWithTrain(page);
  await open(page, "[aria-label='Menu']");
  await page.locator(".card-row", { hasText: "Save Game" }).click();
  await page.locator(".save-slot-btn-primary").first().click();
  await page.locator(".text-prompt button", { hasText: "Save" }).click();
  await expect(page.locator(".save-slot-detail").first()).toBeVisible();
  await page.locator(".new-game-back-arrow").first().click();
  await page.evaluate(() => window.__game!.debugSetCash(1234));
  await shot(page, "menu");
  await page.getByTestId("menu-load").click();
  await page.locator(".save-slot-btn-primary").first().click();
  await expect.poll(() => page.evaluate(() => window.__game!.getCash())).toBeGreaterThan(1_000_000);
});
