/** Phase 111: the board meeting and the town events, from the announcement to the choice. */
import { expect, test, type Page } from "@playwright/test";
import "./gameWindow";
import { lineWithTrain } from "./p30bHelpers";

const PHONE = { width: 800, height: 360 };

interface Board {
  nextYear: number;
  offer: string[];
  course?: string;
}
const board = (page: Page): Promise<Board> =>
  page.evaluate(() => (window.__game!.getState() as unknown as { board: Board }).board);

test("the board offers three courses at New Year; one is chosen in two taps and shown in Finance", async ({
  page,
}) => {
  await page.setViewportSize(PHONE);
  await lineWithTrain(page);
  await page.evaluate(() => {
    const g = window.__game!;
    g.setSpeed(0);
    const s = g.getState() as unknown as { board: { nextYear: number } };
    s.board.nextYear = g.getCalendar().year + 1;
    for (let i = 0; i < 13 && g.getCalendar().year < s.board.nextYear; i++) g.runDays(30);
  });
  const { offer } = await board(page);
  expect(offer).toHaveLength(3);
  await page.locator(".toast", { hasText: "Board meeting" }).click();
  const cards = page.locator(".course-card");
  await expect(cards).toHaveCount(3);
  // all three on screen at once on a phone, each with a gain and a price
  for (let i = 0; i < 3; i++) {
    await expect(cards.nth(i)).toBeInViewport({ ratio: 1 });
    await expect(cards.nth(i).locator(".tone-go")).not.toHaveCount(0);
    await expect(cards.nth(i).locator(".tone-signal")).not.toHaveCount(0);
  }
  await cards.nth(1).click();
  expect((await board(page)).course).toBeUndefined();
  const choose = cards.nth(1).getByRole("button", { name: /^Choose/ });
  expect((await choose.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await page.screenshot({ path: "docs/screenshots/phase-111-board.png" });
  await choose.click();
  const after = await board(page);
  expect(after.course).toBe(offer[1]);
  await page.evaluate(() => window.__game!.setSpeed(0));
  await page.locator(".cash").click();
  await expect(page.getByTestId("board-row")).toContainText(`until ${after.nextYear}`);
});

test("a fair is announced, marked on the map and listed with the contracts", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.goto("/?debug=1");
  await page.waitForFunction(() => window.__game !== undefined);
  await page.evaluate(() => window.__game!.setSpeed(0));
  const town = await page.evaluate(() => {
    const s = window.__game!.getState() as unknown as {
      ticks: number;
      cities: Array<{ id: number; name: string; tiles: number[]; population: number }>;
      townEvents: { current?: unknown };
      news: unknown[];
      nextNewsId: number;
    };
    const city = [...s.cities]
      .filter((c) => c.tiles.length > 0)
      .sort((a, b) => b.population - a.population)[0]!;
    const month = 30 * 24;
    const event = {
      kind: "fair",
      cityId: city.id,
      startTick: s.ticks + 6 * month,
      endTick: s.ticks + 12 * month,
    };
    s.townEvents.current = event;
    s.news.push({ kind: "townEvent", phase: "ahead", event, id: s.nextNewsId++, tick: s.ticks });
    return city.name;
  });
  await page.locator(".contracts-button").click();
  const row = page.getByTestId("town-event");
  await expect(row).toContainText(`${town} holds a great fair`);
  await row.getByRole("button").click();
  await expect(page.locator(".panel-open")).toHaveCount(0);
  await page.waitForTimeout(500);
  await page.screenshot({ path: "docs/screenshots/phase-111-fair.png" });
  await page.locator(".news-button").click();
  await expect(page.locator(".news-item").first()).toContainText("great fair");
});
