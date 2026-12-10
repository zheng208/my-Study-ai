import { chromium } from "@playwright/test";
import { pathToFileURL } from "node:url";
import path from "node:path";

const source = path.resolve("docs/assets/submission/答辩雷达-P0功能流程图.svg");
const output = path.resolve("docs/assets/submission/答辩雷达-P0功能流程图.png");
const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({
  viewport: { width: 2400, height: 1400 },
  deviceScaleFactor: 1,
});

try {
  await page.goto(pathToFileURL(source).href, { waitUntil: "load" });
  await page.evaluate(() => {
    document.documentElement.style.margin = "0";
    document.documentElement.style.overflow = "hidden";
  });
  await page.screenshot({
    path: output,
    fullPage: false,
    animations: "disabled",
    timeout: 120_000,
  });
} finally {
  await browser.close();
}
