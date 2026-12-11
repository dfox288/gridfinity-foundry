// Print time and filament cost under the print list's filament total (lib/filament.ts printMinutes, cost): a rough
// time from the solid volume, the cost at a price per kg the page keeps; the plates counted per drawer (lib/platePieces.ts).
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

test("print time counts each drawer's own baseplate pieces", async ({ page }) => {
  await openLayout(page);
  await setBins(page, [bin("a", 2, 2, 3, 0, 0)]);
  // a second, big drawer (800 x 500 mm: 4 x 2 pieces on the 256 mm bed), not rendered: its pieces are estimated
  await page.evaluate(() => {
    const s = (window as any).studio.getState();
    const big = { id: "big", name: "Big", layout: { ...s.layout, plate: { plate_size: [800, 500] }, bins: [{ id: "c", file: "groove/print-bin-groove_hex-2x2x3.stl", x: 0, y: 0, rot: 0 }] } };
    s.set({ drawers: [{ ...s.drawers[0], layout: s.layout }, big] });
  });
  await expect(page.locator(".drawer .hint")).toContainText(/\d+ plate pieces/, { timeout: 60_000 });
  const pieces = Number((await page.locator(".drawer .hint").innerText()).match(/(\d+) plate pieces/)?.[1]);
  const plates = async () => {
    await expect(page.getByTestId("print-time")).not.toContainText("…", { timeout: 60_000 });
    return Number((await page.getByTestId("print-time").getAttribute("title"))!.match(/about (\d+) plates/)![1]);
  };
  const one = await plates();
  await page.locator(".scope button", { hasText: "All drawers" }).click();
  const all = await plates();
  expect(pieces).toBeGreaterThan(0);
  expect(pieces).not.toBe(8);
  expect(all - one).toBe(8);   // the big drawer's 8, not this drawer's count again
});
