// Draws the pictures of the program for both systems from the logo: node icons.mjs   (needs Playwright; run again when the logo changes)
import { createRequire } from "node:module";
import fs from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const svg = fs.readFileSync(new URL("../frontend/public/favicon.svg", import.meta.url), "utf8"), DARK = "#141A16";
const mark = svg.replace(/<rect[^>]*>/, "");
const browser = await chromium.launch(), page = await browser.newPage();
// part: how much of the picture the logo fills; back: colour behind it, or none; round: a circle
async function draw(file, size, { part, back, round }) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>*{margin:0}div{width:100vw;height:100vh;display:grid;place-items:center;background:${back || "transparent"};border-radius:${round ? "50%" : 0}}svg{width:${part * 100}%;height:${part * 100}%}</style><div>${mark}</div>`);
  await page.screenshot({ path: new URL(file, import.meta.url).pathname, omitBackground: true });
}
const RES = "android/app/src/main/res/mipmap-";
for (const [name, k] of [["mdpi", 1], ["hdpi", 1.5], ["xhdpi", 2], ["xxhdpi", 3], ["xxxhdpi", 4]]) {
  await draw(`${RES}${name}/ic_launcher_foreground.png`, 108 * k, { part: 0.56 });
  await draw(`${RES}${name}/ic_launcher.png`, 48 * k, { part: 0.86, back: DARK });
  await draw(`${RES}${name}/ic_launcher_round.png`, 48 * k, { part: 0.72, back: DARK, round: true });
}
const SET = "ios/App/App/Assets.xcassets/";
await draw(`${SET}AppIcon.appiconset/AppIcon-512@2x.png`, 1024, { part: 0.8, back: DARK });
await draw(`${SET}Splash.imageset/splash-2732x2732.png`, 2732, { part: 0.16, back: DARK });
await browser.close();
