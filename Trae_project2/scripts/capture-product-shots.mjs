import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";

const baseUrl = "https://37oh0vlb2ukleg6m2nl.traesite.cn";
const outputDir = "docs/assets/submission/screenshots";
await mkdir(outputDir, { recursive: true });

const browser = await chromium.launch({ channel: "chrome", headless: true });
const context = await browser.newContext({
  viewport: { width: 1440, height: 1024 },
  deviceScaleFactor: 1,
  reducedMotion: "reduce",
});
const page = await context.newPage();

async function open(route, width = 1440, height = 1024) {
  await page.setViewportSize({ width, height });
  await page.goto(`${baseUrl}${route}`, {
    waitUntil: "networkidle",
    timeout: 60_000,
  });
  await page.evaluate(() => document.fonts.ready);
}

async function shot(name) {
  await page.screenshot({
    path: `${outputDir}/${name}.png`,
    fullPage: false,
  });
}

try {
  await open("/");
  await shot("01-首页-新练习-桌面");

  await open("/", 390, 844);
  await shot("02-首页-新练习-移动");

  await open("/practice");
  await shot("03-模拟答辩-桌面");
  await page.getByRole("button", { name: /提交回答/ }).click();
  await page.waitForTimeout(800);
  await shot("04-证据追问-桌面");

  await open("/practice", 390, 844);
  await shot("05-模拟答辩-移动");

  await open("/report");
  await shot("06-答辩报告-桌面");

  await open("/report", 390, 844);
  await shot("07-答辩报告-移动");

  await open("/compare");
  await shot("08-二轮对比-桌面");

  await open("/compare", 390, 844);
  await shot("09-二轮对比-移动");

  await open("/settings");
  await shot("10-数据与反馈-桌面");

  await open("/privacy");
  await shot("11-隐私与数据-桌面");
} finally {
  await browser.close();
}
