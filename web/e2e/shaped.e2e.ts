// Shaped pocket bins (2026-12-11): a photo of a wrench on A4 (e2e/fixtures/wrench-a4.jpg, drawn: dark table, white
// sheet, a black wrench) traced in the browser, kept on the server, proposed as a bin with pockets in its shape, placed,
// and its STL rendered by the server (one closed body is checked in server/test_shaped_bin.py).
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { openLayout, state } from "./helpers";

const SHOTS = process.env.SHOTS_DIR;   // set to keep screenshots of the steps

test("a traced wrench becomes a shaped pocket bin in the drawer", async ({ page }) => {
  test.setTimeout(180_000);
  await openLayout(page);
  const c = page.locator(".card", { has: page.locator("h3", { hasText: "Bins for your things" }) });
  await c.getByRole("button", { name: "From a photo…" }).click();
  const tool = page.getByTestId("trace-tool");
  await expect(tool.getByTestId("trace-status")).toContainText("Ready", { timeout: 90_000 });
  await tool.locator('input[type="file"]').setInputFiles(fileURLToPath(new URL("./fixtures/wrench-a4.jpg", import.meta.url)));
  await expect(tool.getByTestId("trace-size")).toBeVisible({ timeout: 60_000 });
  await tool.getByLabel("Name").fill("wrench");
  await tool.getByLabel("Height (mm)").fill("8");
  if (SHOTS) await tool.screenshot({ path: `${SHOTS}/shaped-trace.png` });
  // the 1:1 drawing: the A4 sheet in mm with a 100 mm bar to check the printer's scale
  const dl = page.waitForEvent("download");
  await tool.getByRole("button", { name: "Check on paper, 1:1 (SVG)" }).click();
  const file1 = await dl;
  if (SHOTS) await file1.saveAs(`${SHOTS}/shaped-check-1to1.svg`);
  const svg = await (await file1.createReadStream()).toArray().then((b) => Buffer.concat(b).toString());
  expect(svg).toMatch(/width="21\d(\.\d+)?mm"/);
  expect(svg).toContain("h100");
  expect(svg).toContain("wrench");
  const posted = page.waitForResponse((r) => r.url().endsWith("/api/shapes") && r.request().method() === "POST");
  await tool.getByTestId("trace-shaped").click();
  const rec = await (await posted).json();
  expect(rec.id).toMatch(/^[0-9a-f]{12}$/);
  expect(rec.l).toBeGreaterThan(150);   // the wrench is about 200 mm long on the sheet
  expect(rec.l).toBeLessThan(240);
  await expect(c.locator("textarea")).toHaveValue(new RegExp(`shape:${rec.id}`));
  const best = c.getByTestId("proposal-thing").first().getByTestId("proposal").first();
  await expect(best).toContainText("pocket bin");
  await expect(best).toContainText("traced shape");
  await best.getByRole("button", { name: /Place/ }).click();
  const file = await state<string>(page, "s.layout.bins[0].file");
  expect(file).toMatch(new RegExp(`^pockets/print-shaped-bin-${rec.id}-[\\d.]+x[\\d.]+x\\d+\\.stl$`));
  expect(await state<string>(page, "s.layout.bins[0].label")).toBe("wrench");
  // the server renders it (a binary STL with many triangles)
  const stl = await page.request.get(`/files/bins/${file}`);
  expect(stl.status()).toBe(200);
  const body = await stl.body();
  expect(body.readUInt32LE(80)).toBeGreaterThan(1000);
  if (SHOTS) {
    await page.keyboard.press("F");
    await page.waitForTimeout(4000);
    await page.screenshot({ path: `${SHOTS}/shaped-bin.png` });
  }
});
