/** Phase 114: a front page stops the game and gives it back, a train is named, the record book, and the Charter's end. */
import { expect, test, type Page } from "@playwright/test";
import "./gameWindow";

const PHONE = { width: 800, height: 360 };

/** American West, a line between the two best neighbours and one train on it. Returns after `days`. */
async function firstLine(page: Page, query: string, charter: boolean, days: number): Promise<void> {
  await page.setViewportSize(PHONE);
  await page.addInitScript(() => localStorage.setItem("railroads.hintsSeen", "1"));
  await page.goto(`/?debug=1&debugHud=0${query}`);
  await page.waitForFunction(() => window.__game !== undefined);
  await page.evaluate(
    ([withCharter, n]) => {
      const g = window.__game!;
      g.regenerate({
        seed: 1,
        region: "us-west",
        difficulty: "normal",
        ...(withCharter ? { charter: true } : {}),
      });
      g.setSpeed(0);
      const towns = g.getCities().filter((c) => c.tiles.length > 0);
      const w = g.getMap().width;
      const game = g as unknown as {
        debugSetCash: (n: number) => void;
        findBuildPath: (a: number, b: number) => number[] | null;
        buildTrackPath: (p: number[]) => { ok: boolean };
        buildStation: (t: number, type: string) => unknown;
        getStations: () => Array<{ id: number }>;
        buyTrain: (s: number, l: string, c: string[]) => { trainId: number };
        setOrders: (t: number, o: unknown[]) => unknown;
      };
      game.debugSetCash(5_000_000);
      const pairs: Array<{ a: number; b: number; score: number }> = [];
      for (const a of towns)
        for (const b of towns) {
          const A = a.tiles[a.tiles.length >> 1]!;
          const B = b.tiles[b.tiles.length >> 1]!;
          const d = Math.max(
            Math.abs((A % w) - (B % w)),
            Math.abs(Math.floor(A / w) - Math.floor(B / w)),
          );
          if (a.id < b.id && d >= 22 && d <= 60)
            pairs.push({ a: A, b: B, score: (a.population * b.population) / d });
        }
      // the best pair whose line can be laid as found
      for (const p of pairs.sort((x, y) => y.score - x.score)) {
        const path = game.findBuildPath(p.a, p.b);
        if (!path || !game.buildTrackPath(path).ok) continue;
        game.buildStation(path[0]!, "station");
        game.buildStation(path[path.length - 1]!, "station");
        break;
      }
      const [s1, s2] = game.getStations();
      const train = game.buyTrain(s1!.id, "american-4-4-0", [
        "passengers",
        "passengers",
        "passengers",
        "mail",
      ]);
      game.setOrders(train.trainId, [
        { stationId: s1!.id, rule: "auto" },
        { stationId: s2!.id, rule: "auto" },
      ]);
      g.runDays(n as number);
    },
    [charter, days] as const,
  );
}

async function engineCardAway(page: Page): Promise<void> {
  const ok = page.locator(".new-engine-ok");
  if (await ok.isVisible()) await ok.click();
}

async function onScreen(page: Page, testId: string): Promise<void> {
  // the page slides in: measure where it comes to rest
  await page.getByTestId(testId).evaluate((el) =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => (a.effect as KeyframeEffect).target?.contains(el))
        .map((a) => a.finished),
    ),
  );
  const box = (await page.getByTestId(testId).boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width);
  expect(box.y + box.height).toBeLessThanOrEqual(PHONE.height);
  expect(box.height).toBeGreaterThanOrEqual(44);
}

test("the first arrival stops the game with a front page and gives the speed back", async ({
  page,
}) => {
  await firstLine(page, "&frontPages=1", false, 0);
  await page.evaluate(() => window.__game!.setSpeed(2));
  await page.evaluate(() => window.__game!.runDays(120));
  await expect(page.getByTestId("front-page")).toBeVisible();
  await expect(page.locator(".front-head")).toContainText("First train steams into");
  expect(await page.evaluate(() => window.__game!.getSpeed())).toBe(0);
  await onScreen(page, "front-close");
  await page.waitForTimeout(800);
  await page.screenshot({ path: "test-results/phase114-front.png" });
  await page.getByTestId("front-close").click();
  await expect(page.getByTestId("front-page")).toBeHidden();
  expect(await page.evaluate(() => window.__game!.getSpeed())).toBe(2);
});

test("a train is named from its panel and stands in the record book", async ({ page }) => {
  await firstLine(page, "", false, 400);
  await engineCardAway(page);
  await page.locator(".top-bar .menu-btn").click();
  await page.getByText("Company history").click();
  const plaque = page.getByTestId("record-fastestRun");
  await expect(plaque).toContainText("Train 1");
  await plaque.click();
  await page.getByTestId("train-rename").click();
  const idea = page.locator(".train-name-idea").first();
  const name = (await idea.textContent())!;
  expect((await idea.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await page.screenshot({ path: "test-results/phase114-name.png" });
  await idea.click();
  await expect(page.locator(".panel-title")).toContainText(name);
  await page.getByRole("tab", { name: "Stats" }).click();
  await expect(page.getByTestId("career")).toContainText("Arrivals");
  await expect(page.getByTestId("career")).not.toContainText("undefined");
});

test("the Charter is chosen, counted down and closed", async ({ page }) => {
  await firstLine(page, "", true, 30);
  await engineCardAway(page);
  await expect(page.locator(".top-bar .date")).toContainText("15 y left");
  await page.locator(".goals-button").click();
  await expect(page.getByTestId("charter-card")).toContainText("Towns linked");
  await page.screenshot({ path: "test-results/phase114-charter-card.png" });
  await page.locator(".panel-close").click();
  // fifteen years; the sim is driven directly
  for (let i = 0; i < 15; i++) await page.evaluate(() => window.__game!.runDays(360));
  await expect(page.getByTestId("charter-end")).toBeVisible();
  await expect(page.getByTestId("charter-stamp")).toHaveCount(3);
  await onScreen(page, "charter-play-on");
  await onScreen(page, "charter-new-game");
  expect(await page.evaluate(() => window.__game!.getSpeed())).toBe(0);
  await page.screenshot({ path: "test-results/phase114-charter-end.png" });
  await page.getByTestId("charter-play-on").click();
  await expect(page.getByTestId("charter-end")).toBeHidden();
  await page.evaluate(() => window.__game!.runDays(360));
  await expect(page.getByTestId("charter-end")).toBeHidden();
});

test("New Game offers the Charter and still fits", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.goto("/?debug=1&debugHud=0");
  await page.waitForFunction(() => window.__game !== undefined);
  await page.locator(".top-bar .menu-btn").click();
  await page.getByText("Main menu").click();
  await page.locator(".title-screen .title-btn-primary").first().click();
  for (const tab of [0, 1]) {
    await page.locator(".new-game-tab").nth(tab).click();
    await page.getByTestId("charter-on").click();
    await onScreen(page, "charter-on");
    const start = (await page.locator(".new-game-start-btn").boundingBox())!;
    expect(start.x + start.width).toBeLessThanOrEqual(PHONE.width);
    await page.screenshot({ path: `test-results/phase114-newgame-${tab}.png` });
  }
});

test("a page waits while a panel is open, a tap outside closes it, and it can be turned off", async ({
  page,
}) => {
  await firstLine(page, "&frontPages=1", false, 0);
  await engineCardAway(page);
  await page.locator(".goals-button").click();
  await page.evaluate(() => window.__game!.runDays(120));
  await page.waitForTimeout(300);
  await expect(page.getByTestId("front-page")).toBeHidden();
  await page.locator(".panel-close").click();
  await expect(page.getByTestId("front-page")).toBeVisible();
  await page.waitForTimeout(600);
  await page.mouse.click(20, 180);
  await expect(page.getByTestId("front-page")).toBeHidden();
  await page.evaluate(() => {
    localStorage.setItem("railroads.settings", JSON.stringify({ frontPages: false }));
    const s = window.__game!.getState() as unknown as { pendingMoments: unknown[] };
    s.pendingMoments.push({ kind: "million", year: 1860, amount: 1_000_000 });
  });
  await page.waitForTimeout(400);
  await expect(page.getByTestId("front-page")).toBeHidden();
});
