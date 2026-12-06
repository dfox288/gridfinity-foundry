import { expect, test } from "@playwright/test";
import { bin, clickAt, openLayout, setBins, state, toScreen } from "./helpers";

test("the lid picker puts a flat lid on the bin; it is in the print list and the lid file renders", async ({ page }) => {
  await openLayout(page);
  await setBins(page, [bin("a", 2, 1, 6, 0, 0)], "a");
  await expect(page.locator(".card.selected .label-input")).toHaveCount(1);
  await page.getByRole("combobox", { name: "Lid" }).selectOption("flat");
  expect(await state(page, "s.layout.bins[0].lid")).toEqual({ style: "flat" });
  expect(await state(page, "s.layout.parts ?? []")).toEqual([]);   // on the bin, not a loose part
  await expect(page.locator(".lid-line .bom-name", { hasText: "Lid 2×1 flat" })).toBeVisible();
  for (const style of ["flat", "stacking"]) {
    const r = await page.request.get(`/files/bins/lids/print-lid-2x1-${style}.stl`);
    expect(r.status()).toBe(200);
    expect((await r.body()).length).toBeGreaterThan(10_000);
  }
});

test("a hood lid of any height: set in mm or in units, rendered on demand, counted per height", async ({ page }) => {
  await openLayout(page);
  await setBins(page, [bin("a", 1, 1, 3, 0, 0), bin("b", 1, 1, 3, 1, 0)], "a");
  await page.getByRole("combobox", { name: "Lid" }).selectOption("hood-flat");
  expect(await state(page, "s.layout.bins[0].lid")).toEqual({ style: "flat", hood: 7 });
  const height = page.getByRole("spinbutton", { name: "Hood height over the bin's rim" });
  await height.fill("12.34");
  await height.press("Enter");
  expect(await state(page, "s.layout.bins[0].lid")).toEqual({ style: "flat", hood: 12.3 });
  await page.locator(".lid-row .seg button", { hasText: "U" }).click();
  await height.fill("2");
  await height.press("Enter");
  expect(await state(page, "s.layout.bins[0].lid")).toEqual({ style: "flat", hood: 14 });
  await expect(page.locator(".lid-line .bom-name", { hasText: "Hood lid 1×1 · 14 mm flat" })).toBeVisible();
  const r = await page.request.get("/files/bins/lids/hood/print-hood-lid-1x1-14mm-flat.stl");
  expect(r.status()).toBe(200);
  // names the server does not make: below the minimum, more than one decimal, a size without lids
  for (const bad of ["1x1-1mm-flat", "1x1-7.25mm-flat", "1x1-7.0mm-flat", "7x7-7mm-flat"])
    expect((await page.request.get(`/files/bins/lids/hood/print-hood-lid-${bad}.stl`)).status()).toBe(404);
});

test("battery bins: placed with their hood lid, which goes into the print list and the downloads", async ({ page }) => {
  await openLayout(page);
  await page.locator(".library .seg button", { hasText: "batteries" }).click();
  await expect(page.locator(".lib-item", { hasText: /^2×2×3AA × 16$/ })).toBeVisible();
  await page.locator(".lib-item", { hasText: /^2×2×3AA × 16$/ }).click();
  await clickAt(page, await toScreen(page, 1, 1, 5));
  await expect.poll(() => state(page, "s.layout.bins.length")).toBe(1);
  expect(await state(page, "s.layout.bins[0].file")).toBe("cells/print-battery-bin-aa-16-2x2x3.stl");
  expect(await state(page, "s.layout.bins[0].lid")).toEqual({ style: "flat", hood: 28.3 });
  await expect(page.locator(".lid-line .bom-name", { hasText: "Hood lid 2×2 · 28.3 mm flat" })).toBeVisible();
  const zip = await page.request.post("/api/zip", {
    data: { name: "t", bins: [{ file: "cells/print-battery-bin-aa-16-2x2x3.stl", count: 1 }], parts: [{ file: "lids/hood/print-hood-lid-2x2-28.3mm-flat.stl", count: 1 }] },
  });
  expect(zip.status()).toBe(200);
  const body = (await zip.body()).toString("latin1");
  expect(body).toContain("bins/1x_print-battery-bin-aa-16-2x2x3.stl");
  expect(body).toContain("parts/1x_print-hood-lid-2x2-28.3mm-flat.stl");
});
