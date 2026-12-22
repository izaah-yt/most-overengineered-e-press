/** Plays the page in a headless browser and saves a picture at each stage. */
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
const APP = process.env.APP_URL ?? "http://localhost:3000";
const fail = async (e: unknown) => { await page.screenshot({ path: `proof/shots/FAIL-${target}-${w}.png` }); console.log(target, w, "FAILED", String(e).split("\n")[0], "| desk:", await page.locator("#desk").innerText(), "|", errors.slice(0, 3)); await browser.close(); process.exit(1); };
const target = process.argv[2] ?? "door", [w, h] = (process.argv[3] ?? "1440x860").split("x").map(Number);
mkdirSync("proof/shots", { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: { width: w, height: h } });
const errors: string[] = []; page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
const frames: { at: number; body: string }[] = []; page.on("websocket", (ws) => ws.on("framereceived", (f) => frames.push({ at: Date.now(), body: String(f.payload) })));
/** Every update the page received, with its run id, as evidence for a run on Inngest Cloud. */
process.on("exit", () => { if (process.env.FRAMES) writeFileSync(process.env.FRAMES, frames.map((f) => `${new Date(f.at).toISOString()} ${f.body}`).join("\n") + "\n"); });
const shot = (n: string) => page.screenshot({ path: `proof/shots/${target}-${w}-${n}.png` });
try {
await page.goto(APP); await page.getByText("Press it as many times").waitFor({ timeout: 20000 });
await page.waitForTimeout(700); await shot("1-idle");
if (target !== "door") await page.locator(`input[value=${target}]`).check({ force: true });
for (let i = 0; i < 5; i++) { await page.keyboard.press("e"); await page.waitForTimeout(120); }
if (target === "painting") { await page.getByText("Application rejected").waitFor({ timeout: 30000 }); await shot("2-rejected"); }
else {
  await page.getByText(/live-game pass/).waitFor({ timeout: 30000 }); await page.waitForTimeout(900); await shot("2-queue");
  if (process.argv[4] === "walk") { await page.getByRole("button", { name: "Walk away" }).click(); await page.getByText("Cancelled while asleep").waitFor({ timeout: 20000 }); console.log("walk away ok"); await browser.close(); process.exit(0); }
  if (process.argv[4] === "refuse") { await page.getByRole("button", { name: "Refuse" }).click({ timeout: 40000 }); await page.getByText("refused yourself").waitFor({ timeout: 20000 }); console.log("refuse ok"); await page.getByRole("button", { name: "Start over" }).click(); await page.getByText("Press it as many times").waitFor(); console.log("start over ok"); await browser.close(); process.exit(0); }
  await page.getByRole("button", { name: "Sign here" }).click({ timeout: 40000 });
  await page.getByText(/rehearsal|Press 1/).first().waitFor({ timeout: 30000 }); await shot("3-finger");
    await page.getByRole("button", { name: "Worth it", exact: true }).waitFor({ timeout: 60000 }); await page.waitForTimeout(1200); await shot("4-verdict");
  await page.getByRole("button", { name: "Worth it", exact: true }).click();
  await page.getByText("on the record").waitFor({ timeout: 20000 }); await shot("5-end");
}
} catch (e) { await fail(e); }
console.log(target, w, "ok; page errors:", errors.length, errors.slice(0, 3)); await browser.close(); process.exit(errors.length ? 1 : 0);
