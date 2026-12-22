/**
 * Drives the real app over HTTP, then checks every primitive against run
 * records from the Inngest Dev Server. Needs `npm run dev` and `npm run inngest`.
 */
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { subscribe } from "inngest/realtime";
import type { Update } from "../src/channel.ts";
import { inngest } from "../src/client.ts";
import { pressChannel } from "../src/channel.ts";

const APP = process.env.APP_URL ?? "http://localhost:3000";
const DEV = process.env.INNGEST_BASE_URL || "http://localhost:8288";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const log: string[] = [];
const say = (s: string) => { console.log(s); log.push(s); };
let failed = 0;
const check = (name: string, ok: boolean, detail: string) => { if (!ok) failed++; say(`${ok ? "PASS" : "FAIL"}  ${name}  |  ${detail}`); };

type Seen = Update & { at: number };
async function visitor() {
  const sessionId = randomUUID();
  const seen: Seen[] = [];
  const sub = await subscribe({
    app: inngest, channel: pressChannel({ sessionId }), topics: ["update"],
    onMessage: (m: any) => { if (m.topic === "update") seen.push({ ...m.data, at: Date.now() }); },
  });
  const act = async (body: object) => {
    const r = await fetch(`${APP}/api/act`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sessionId, ...body }) });
    if (r.status !== 202) throw new Error(`act ${r.status} ${await r.text()}`);
    return ((await r.json()) as { eventId: string }).eventId;
  };
  const until = async (what: string, ok: (u: Seen) => boolean, ms = 60_000) => {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) { const hit = seen.find(ok); if (hit) return hit; }
    throw new Error(`timed out waiting for ${what}; saw ${JSON.stringify(seen.map((s) => [s.primitive, s.status, s.cue?.kind]))}`);
  };
  return { sessionId, seen, act, until, close: () => sub.close() };
}
const cue = (k: string) => (u: Seen) => u.cue?.kind === k;

async function gql(query: string, variables: object = {}) {
  const r = await fetch(`${DEV}/v0/gql`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query, variables }) });
  const j: any = await r.json();
  if (j.errors) throw new Error(JSON.stringify(j.errors));
  return j.data;
}
const run = async (id: string) => (await gql(
  `query($id:String!){run(runID:$id){id status startedAt endedAt function{name slug} trace{name status childrenSpans{name status attempts stepOp childrenSpans{name status attempts}}}}}`, { id })).run;

async function happyPath() {
  const v = await visitor(); const pressId = randomUUID();
  for (let i = 1; i <= 7; i++) await v.act({ type: "mash", pressId, target: "door", mash: i });
  const accepted = await v.until("debounce", cue("accepted"));
  const main = await v.until("the press run", (u) => u.primitive === 2);
  const asked = await v.until("the signature request", cue("approval"));
  await sleep(3000);
  const before = v.seen.some(cue("press"));
  await v.act({ type: "decide", pressId, approved: true });
  const end = await v.until("the door", cue("opened"));
  const seen = v.seen;
  check("08 debounce", accepted.cue?.kind === "accepted" && accepted.cue.mash === 7 && seen.filter(cue("accepted")).length === 1, `7 E events -> ${seen.filter(cue("accepted")).length} run ${accepted.runId}`);
  const r = await run(main.runId!);
  const spans: any[] = r.trace.childrenSpans ?? [];
  const names = spans.map((s) => `${s.name}:${s.status}${s.attempts > 1 ? `x${s.attempts}` : ""}`);
  const tries = spans.filter((s) => s.name === "scout-the-door").map((s) => s.status), scoutId = seen.filter((u) => u.primitive === 1);
  check("01 durable steps", tries.includes("FAILED") && tries.includes("COMPLETED") && scoutId.length === 2 && seen.filter((u) => u.primitive === 2 && u.status === "done").length === 1, `scout-the-door failed once, then completed; the step before it ran once and was not repeated`);
  const invoked = spans.filter((s) => /rehearsal|press-\d/.test(s.name));
  check("03 invoke", invoked.length >= 2, `run ${r.id} invoked finger ${invoked.length}x: ${invoked.map((s) => s.name).join(", ")}`);
  check("04 wait for event", !before && seen.some(cue("approved")), `asked at ${new Date(asked.at).toISOString().slice(11, 19)}, no finger run until it was signed`);
  const order = seen.filter(cue("admitted")).map((u) => u.cue as any);
  const here = order.filter((c) => c.place === "here").map((c) => c.who);
  check("10 priority", here.length === 4 && here.indexOf("You") >= 0 && here.indexOf("You") <= 1, `joined last of four; admitted order: ${here.join(" > ")}`);
  const hereAt = seen.filter((u) => u.cue?.kind === "admitted" && u.cue.place === "here").map((u) => u.at);
  const gaps = hereAt.slice(1).map((t, i) => t - hereAt[i]);
  const nextAt = seen.filter((u) => u.cue?.kind === "admitted" && u.cue.place === "next door").map((u) => u.at);
  const overlap = Math.min(...hereAt.flatMap((a) => nextAt.map((b) => Math.abs(a - b))));
  check("06 concurrency key", gaps.every((g) => g >= 1000) && overlap < 1000, `gaps in this place ${gaps.join(", ")}ms (one at a time); next door overlapped to within ${overlap}ms`);
  const presses = seen.filter(cue("press")).map((u) => u.at);
  const pg = presses.slice(1).map((t, i) => t - presses[i]);
  check("07 throttle", pg.length > 0 && pg.every((g) => g >= 2000), `gaps between finger runs ${pg.join(", ")}ms (limit 1 per 3s)`);
  await v.until("ledger", cue("ledger"));
  const insp = seen.filter(cue("inspected")), runs = new Set(insp.map((u) => u.runId));
  const ledger = seen.filter(cue("ledger"));
  const total = ledger.reduce((n, u) => n + (u.cue as any).rows, 0);
  check("09 fan-out", runs.size === 5 && seen.some((u) => u.primitive === 9 && u.status === "retrying"), `${runs.size} separate inspector runs; one retried alone`);
  check("11 batching", ledger.length === 1 && total === 5, `${total} reports -> ${ledger.length} bookkeeper run ${ledger[0].runId}`);
  await sleep(2500);
  await v.act({ type: "verdict", pressId, worthIt: true });
  const scored = await v.until("score", cue("scored"));
  await sleep(1500);
  const s = await run(scored.runId!);
  check("12 agent evals", spans.some((x) => x.name === "press-strategy") && s.status === "COMPLETED", `experiment press-strategy drew ${(end.cue as any).strategy}; deferred scorer ${s.id} ${s.status}`);
  say(`      trace: ${names.join(" -> ")}`);
  v.close();
}
async function failFast() {
  const v = await visitor(); const pressId = randomUUID();
  await v.act({ type: "mash", pressId, target: "painting", mash: 1 });
  const end = await v.until("rejection", cue("ended")); await sleep(1500);
  const r = await run(end.runId!);
  const tries = (r.trace.childrenSpans ?? []).filter((s: any) => s.name === "confirm-it-is-a-door").length;
  check("02 fail fast", r.status === "FAILED" && tries === 1 && !v.seen.some((u) => u.primitive === 1), `painting: run ${r.id} ${r.status} after ${tries} attempt of 5 allowed`);
  v.close();
}
async function cancel() {
  const v = await visitor(); const pressId = randomUUID();
  await v.act({ type: "mash", pressId, target: "door", mash: 1 });
  const main = await v.until("the press run", (u) => u.primitive === 2);
  await v.until("pause", cue("pause")); await sleep(1000);
  await v.act({ type: "cancel", pressId });
  await v.until("sweep-up", (u) => u.cue?.kind === "ended" && u.cue.why === "cancelled"); await sleep(6000);
  const r = await run(main.runId!);
  check("05 sleep and cancel", r.status === "CANCELLED" && !v.seen.some(cue("approval")), `run ${r.id} ${r.status} while asleep; never reached the signature`);
  v.close();
}
async function deny() {
  const v = await visitor(); const pressId = randomUUID();
  await v.act({ type: "mash", pressId, target: "car", mash: 1 });
  await v.until("approval", cue("approval")); await sleep(1000);
  await v.act({ type: "decide", pressId, approved: false });
  await v.until("denied", (u) => u.cue?.kind === "ended" && u.cue.why === "denied"); await sleep(3000);
  check("04b denial", !v.seen.some(cue("press")), "denied: E was never pressed"); v.close();
}
say(`# proof run ${new Date().toISOString()}  app ${APP}  dev server ${DEV}`);
const results = await Promise.allSettled([happyPath(), failFast(), cancel(), deny()]);
for (const r of results) if (r.status === "rejected") { failed++; say(`FAIL  ${r.reason}`); }
const ran = log.filter((l) => /^(PASS|FAIL) /.test(l)).length;
if (ran < 13) failed++;
say(failed ? `FAILED (${ran} of 13 checks ran)` : `ALL PASS (${ran} of 13 checks ran)`);
mkdirSync("proof", { recursive: true });
writeFileSync(`proof/${process.env.PROOF_NAME ?? "prove"}-${new Date().toISOString().replace(/[:.]/g, "-")}.txt`, log.join("\n") + "\n");
process.exit(failed ? 1 : 0);
