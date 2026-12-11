// Print time and filament cost under the print list's filament total (lib/filament.ts printMinutes, cost): a rough
// time from the solid volume, the cost at a price per kg the page keeps.
import { expect, test } from "@playwright/test";
import { bin, openLayout, setBins } from "./helpers";

test("print time and cost follow the bins and the price per kg", async ({ page }) => {
  await openLayout(page);
  await setBins(page, [bin("a", 2, 2, 3, 0, 0), bin("b", 1, 1, 6, 2, 0)]);
  const time = page.getByTestId("print-time"), money = page.getByTestId("print-cost");
  await expect(time).toContainText(/\d+ (h|min)/, { timeout: 60_000 });
  await expect(time).not.toContainText("…", { timeout: 60_000 });
  const price = money.getByLabel("Price per kg");
  await expect(price).toHaveValue("20");
  const at20 = Number((await money.locator("b").innerText()).replace(/[^\d.]/g, ""));
  expect(at20).toBeGreaterThan(0.5);
  await price.fill("40");
  await expect.poll(async () => Number((await money.locator("b").innerText()).replace(/[^\d.]/g, ""))).toBeCloseTo(2 * at20, 1);
  // the price is kept
  await page.reload();
  await page.locator("nav.tabs button").nth(1).click();
  await setBins(page, [bin("a", 2, 2, 3, 0, 0)]);
  await expect(page.getByTestId("print-cost").getByLabel("Price per kg")).toHaveValue("40");
});
