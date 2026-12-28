import { mkdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseThemeFile } from "../website/.vitepress/theme/theme-file";

async function main() {
  const [command, file, previewUrl, output] = process.argv.slice(2);
  if (!file || (command !== "validate" && command !== "preview")) {
    throw new Error("Usage: theme-tool.ts validate <theme.json> | preview <theme.json> <Theme Builder URL> <output folder>");
  }
  const theme = parseThemeFile(await readFile(file, "utf8"));
  if (command === "validate") {
    console.log("Valid Wallet Kit theme v1.");
    return;
  }
  if (!previewUrl || !output) throw new Error("Preview requires a Theme Builder URL and an output folder.");
  const modulePath = process.env.PLAYWRIGHT_MODULE_PATH;
  const { chromium } = await import(modulePath ? pathToFileURL(resolve(modulePath)).href : "playwright");
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH });
  try {
    await mkdir(output, { recursive: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    await page.goto(previewUrl, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => {
      const root = document.querySelector(".tb-root");
      return root && getComputedStyle(root).position === "fixed";
    }, undefined, { timeout: 10_000 }).catch(() => {
      throw new Error("Theme Builder styles did not load. Rebuild the website and reload the preview.");
    });
    for (const mode of ["light", "dark"]) {
      await page.getByLabel("Import theme").setInputFiles({
        name: "preview.theme.json", mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify({ version: 1, theme: { ...theme, mode } })),
      });
      await page.getByText("Theme imported.", { exact: true }).waitFor();
      for (const device of ["Desktop", "Mobile"]) {
        await page.getByRole("button", { name: device, exact: true }).click();
        for (const state of ["wallets", "otp", "payment", "error"]) {
          await page.locator("[data-theme-preview=" + state + "]").click();
          await page.locator(".tb-mount .xwk-modal").waitFor({ state: "visible" });
          if (state === "otp") await page.locator(".tb-mount .xwk-code-cells").waitFor();
          if (state === "payment") await page.locator(".tb-mount").getByText("1.25 XRP", { exact: true }).waitFor();
          await page.evaluate(() => new Promise<void>(ready => requestAnimationFrame(() => requestAnimationFrame(() => ready()))));
          const frame = device === "Mobile" ? ".tb-preview-outer .tb-phone" : ".tb-preview-outer .tb-preview-frame";
          await page.locator(frame).screenshot({ path: resolve(output, `${mode}-${device.toLowerCase()}-${state}.png`), animations: "disabled" });
        }
      }
    }
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
