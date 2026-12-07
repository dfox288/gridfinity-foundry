import { expect, test } from "@playwright/test";
import { bin, clickAt, openLayout, planView, setBins, state, toScreen } from "./helpers";

const plateTop = 0.25;   // mm above the bins' bottom where the plate's top is (top - SEAT)
const tallest = async (page: import("@playwright/test").Page) => {
  const s = (await page.locator(".height-note").textContent()) ?? "";
  return Number(/(\d+) mm/.exec(s)?.[1] ?? NaN);
};

test("a bin stands on a stacking lid (and higher on a stacking hood); the height check counts it", async ({ page }) => {
  await openLayout(page);
  await setBins(page, [bin("a", 1, 1, 3, 0, 0), { ...bin("t", 1, 1, 3, 0, 0, { label: "On top" }), z: 1 }], "a");
  await expect.poll(() => tallest(page)).toBeGreaterThan(40);
  const bare = await tallest(page);   // 7 mm per unit without a lid, as before
  await page.getByRole("combobox", { name: "Lid" }).selectOption("stacking");
  await expect.poll(async () => Math.abs((await tallest(page)) - (bare + 5.2)) <= 1).toBe(true);
  await expect(page.locator(".drawer .hint .bad")).toHaveCount(0);
  await page.getByRole("combobox", { name: "Lid" }).selectOption("hood-stacking");
  const height = page.getByRole("spinbutton", { name: "Hood height over the bin's rim" });
  await height.fill("20");
  await height.press("Enter");
  expect(await state(page, "s.layout.bins[0].lid")).toEqual({ style: "stacking", hood: 20 });
  await expect.poll(async () => Math.abs((await tallest(page)) - (bare + 25.2)) <= 1).toBe(true);
});

test("a bin can be placed on a stacking lid with a click on layer 2", async ({ page }) => {
  await openLayout(page);
  await setBins(page, [{ ...bin("a", 2, 1, 3, 0, 0), lid: { style: "stacking" } }]);
  await planView(page);
  await page.locator(".layers button", { hasText: "2" }).click();
  await page.locator(".lib-item", { hasText: /^2×1$/ }).first().click();
  await clickAt(page, await toScreen(page, 1, 0.5, plateTop + 21 + 5.2));
  await expect.poll(() => state<number>(page, "s.layout.bins.length")).toBe(2);
  expect(await state(page, "s.layout.bins[1].z")).toBe(1);
});

test("a flat lid carries no bin: placing is refused, and a flat lid under a stack flags it", async ({ page }) => {
  await openLayout(page);
  await setBins(page, [{ ...bin("a", 2, 1, 3, 0, 0), lid: { style: "flat", hood: 10 } }]);
  await planView(page);
  await page.locator(".layers button", { hasText: "2" }).click();
  await page.locator(".lib-item", { hasText: /^2×1$/ }).first().click();
  await clickAt(page, await toScreen(page, 1, 0.5, plateTop + 21));
  await expect(page.locator(".toast")).toContainText("A flat lid carries no bin");
  expect(await state<number>(page, "s.layout.bins.length")).toBe(1);
  // a stack that stood on a stacking lid: the lid turned flat leaves it flagged
  await setBins(page, [{ ...bin("a", 2, 1, 3, 0, 0), lid: { style: "stacking" } }, { ...bin("t", 2, 1, 3, 0, 0), z: 1 }], "a");
  await expect(page.locator(".drawer .hint .bad")).toHaveCount(0);
  await page.getByRole("combobox", { name: "Lid" }).selectOption("flat");
  await expect(page.locator(".drawer .hint .bad")).toContainText("1 stacked bins stand on a flat lid");
});

test("hood lids are loose parts too: any height, rendered on demand", async ({ page }) => {
  await openLayout(page);
  await page.getByRole("combobox", { name: "Parts" }).selectOption("Hood lid");
  const h = page.getByRole("spinbutton", { name: "Hood height", exact: true });
  await h.fill("12.5");
  await h.press("Enter");
  await page.locator(".part-item", { hasText: "Hood lid 2×1 · 12.5 mm stacking" }).click();
  expect(await state(page, "s.layout.parts.map(p => p.file)")).toEqual(["lids/hood/print-hood-lid-2x1-12.5mm-stacking.stl"]);
  await expect(page.locator(".bom-row .bom-name", { hasText: "Hood lid 2×1 · 12.5 mm stacking" })).toBeVisible();
  expect((await page.request.get("/files/bins/lids/hood/print-hood-lid-2x1-12.5mm-stacking.stl")).status()).toBe(200);
});

test("the drawer map marks the lids: a hood with its height", async ({ page }) => {
  await openLayout(page);
  await setBins(page, [
    { ...bin("a", 2, 1, 3, 0, 0, { label: "Screws" }), lid: { style: "flat" } },
    { ...bin("b", 1, 1, 3, 2, 0), lid: { style: "stacking", hood: 28.3 } },
    bin("c", 1, 1, 3, 3, 0),
  ]);
  const [map] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: "Drawer map to print" }).click()]);
  await map.waitForLoadState();
  await expect(map.locator(".lid-mark")).toHaveCount(2);
  await expect(map.locator(".lid-mark text").nth(1)).toHaveText("Hood 28.3 mm");
  await map.close();
});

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

test("the AA 22 option bin is placed with its 33.3 mm flat hood", async ({ page }) => {
  await openLayout(page);
  await page.locator(".library .seg button", { hasText: "batteries" }).click();
  const item = page.locator(".lib-item", { hasText: /^2×2×3AA × 22$/ });
  await expect(item).toBeVisible();
  await item.click();
  await clickAt(page, await toScreen(page, 1, 1, 5));
  await expect.poll(() => state(page, "s.layout.bins.length")).toBe(1);
  expect(await state(page, "s.layout.bins[0].file")).toBe("cells/print-battery-bin-aa-22-2x2x3.stl");
  expect(await state(page, "s.layout.bins[0].lid")).toEqual({ style: "flat", hood: 33.3 });
  await expect(page.locator(".lid-line .bom-name", { hasText: "Hood lid 2×2 · 33.3 mm flat" })).toBeVisible();
  expect((await page.request.get("/files/bins/cells/print-battery-bin-aa-22-2x2x3.stl")).status()).toBe(200);
  expect((await page.request.get("/files/bins/lids/hood/print-hood-lid-2x2-33.3mm-flat.stl")).status()).toBe(200);
});
