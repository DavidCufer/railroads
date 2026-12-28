import { expect, test, type Page } from "@playwright/test";
import "./gameWindow";
import { lineWithTrain } from "./p30bHelpers";

/** Phase 114: the finance screens at 800×360 — three blocks, drill-down and back, winners and losers, statement. */

/** Every control of the finance panel is at least 44 px high (the three blocks' rows are not controls of their own). */
async function tallEnough(page: Page): Promise<void> {
  const small = await page
    .locator(":is(.panel-body, .fin-nav) button, .panel-back")
    .evaluateAll((els) =>
      els
        .filter((e) => e.getBoundingClientRect().height < 43.5)
        .map((e) => `${e.className}: ${e.textContent}`),
    );
  expect(small).toEqual([]);
}

/** A line that earns, then 14 months of it. */
async function setup(page: Page): Promise<void> {
  await lineWithTrain(page);
  await page.evaluate(() => {
    const g = window.__game!;
    g.runDays(420);
    g.setSpeed(0);
  });
  for (const x of await page.locator(".new-engine-ok").all())
    if (await x.isVisible()) await x.click();
}

test("headline, three blocks, a cost opened level by level, and back again", async ({ page }) => {
  await setup(page);
  await expect(page.locator(".top-bar .cash-trend")).toContainText("/mo");
  await page.locator(".top-bar .cash").click();

  // What do I earn from, and where does it go: no tap needed.
  await expect(page.locator(".operating-value")).toContainText(/You (earn|lose) \$.* a year/);
  await expect(page.locator(".fin-block")).toHaveCount(3);
  await expect(page.locator(".fin-block").first()).toContainText("Money in");
  const above = await page.locator(".fin-blocks").evaluate((el) => {
    const body = el.closest(".panel-body")!.getBoundingClientRect();
    return el.getBoundingClientRect().bottom - body.bottom;
  });
  expect(above).toBeLessThanOrEqual(2);
  await tallEnough(page);

  // Fuel this year against last year: two taps.
  await page.getByTestId("fin-block-running").click();
  await page.getByRole("button", { name: /^Fuel & servicing/ }).click();
  await expect(page.locator(".panel-title")).toHaveText("Fuel & servicing");
  await expect(page.getByTestId("fin-compare-year")).toContainText("$");
  await expect(page.getByTestId("fin-compare-lastYear")).toContainText("$");
  await expect(page.locator(".fin-advice")).toBeVisible();
  await tallEnough(page);
  await page.screenshot({ path: "docs/screenshots/phase-114-finance-fuel.png" });

  await page.locator(".panel-back").click();
  await expect(page.locator(".panel-title")).toHaveText("Running costs");
  await page.locator(".panel-back").click();
  await expect(page.locator(".panel-title")).toHaveText("Finance");

  // Where did my cash go: start + flows = now.
  await page.getByTestId("fin-cash").click();
  await expect(page.getByTestId("fin-cashflow")).toContainText("Cash before");
  await expect(page.getByTestId("fin-cashflow")).toContainText("Cash now");
  await expect(page.getByTestId("fin-cashflow")).not.toContainText("Not recorded");
});

test("winners and losers, and the statement's table and chart", async ({ page }) => {
  await setup(page);
  await page.locator(".top-bar .cash").click();
  await page.getByRole("tab", { name: "Winners & losers" }).click();
  await expect(page.getByTestId("fin-line")).toHaveCount(1);
  await tallEnough(page);
  await page.screenshot({ path: "docs/screenshots/phase-114-finance-winners.png" });
  await page.getByTestId("fin-line").click();
  await expect(page.locator(".operating-value")).toContainText("This line");
  await page.locator(".panel-back").click();

  await page.getByRole("tab", { name: "Statement" }).click();
  await expect(page.locator(".fin-table")).toContainText("Money in");
  await page.locator(".fin-table-wrap").evaluate((el) => (el.scrollLeft = 120));
  // the scroll survives a live refresh
  await page.evaluate(() => window.__game!.runDays(2));
  await page.waitForTimeout(1100);
  expect(await page.locator(".fin-table-wrap").evaluate((el) => el.scrollLeft)).toBe(120);
  await page.getByRole("tab", { name: "Chart" }).click();
  await expect(page.locator(".fin-chart")).toBeVisible();
  await tallEnough(page);
  await page.screenshot({ path: "docs/screenshots/phase-114-finance-chart.png" });
  await page.getByRole("tab", { name: "Money", exact: true }).click();
  await page.screenshot({ path: "docs/screenshots/phase-114-finance-money.png" });
});
