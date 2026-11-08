import { expect, test } from "@playwright/test";
import { bin, openLayout, setBins, state } from "./helpers";

test("+ Lid adds the flat lid of the bin's footprint; the lid file renders", async ({ page }) => {
  await openLayout(page);
  await setBins(page, [bin("a", 2, 1, 6, 0, 0)], "a");
  await page.getByRole("button", { name: "+ Lid" }).click();
  const parts = await state<{ file: string; count: number }[]>(page, "s.layout.parts");
  expect(parts).toEqual([expect.objectContaining({ file: "lids/print-lid-2x1-flat.stl", count: 1 })]);
  await expect(page.locator(".bom-name", { hasText: "Lid 2×1 flat" })).toBeVisible();
  for (const style of ["flat", "stacking"]) {
    const r = await page.request.get(`/files/bins/lids/print-lid-2x1-${style}.stl`);
    expect(r.status()).toBe(200);
    expect((await r.body()).length).toBeGreaterThan(10_000);
  }
});
