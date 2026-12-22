import { subscribe } from "inngest/realtime";
import type { Primitive, Update } from "../src/channel.ts";
import { Place, type Target } from "./place.ts";

/** Sections in the order they usually happen; the number is the official lesson. */
const SECTIONS: [Primitive, string, string][] = [
  [8, "Debounce", "Calm the applicant down"], [2, "Fail fast", "Confirm it is a door"], [1, "Durable steps", "Find the door"],
  [6, "Concurrency keys", "One applicant at a time"], [10, "Priority", "Inspect the pass"], [5, "Sleep and cancel", "Dramatic pause"],
  [4, "Wait for event", "Human signature"], [3, "Invoke", "Hire a finger"], [7, "Throttling", "Rest the E key"],
  [9, "Fan-out", "Send five inspectors"], [11, "Batching", "Write one ledger line"], [12, "Agent evals", "Was it worth it?"],
];
const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const form = $("#form"), desk = $("#desk"), prompt = $<HTMLButtonElement>("#prompt"), targets = $<HTMLFieldSetElement>("#targets");
const sessionId = crypto.randomUUID();
type Phase = "connecting" | "idle" | "mashing" | "running" | "signing" | "opened" | "over";
let phase: Phase = "connecting", pressId = "", mash = 0, startedAt = 0, lastNews = 0, runs = new Set<string>();
let opened: Extract<Update["cue"], { kind: "opened" }> | null = null, ledgerRows = 0, verdict: boolean | null = null, scored = false;

const place = new Place($("#place"), () => {
  const { x, y } = place.promptAt();
  prompt.style.transform = `translate(${Math.round(x - 27)}px, ${Math.round(y - 27)}px)`;
});
const rows = new Map<Primitive, HTMLLIElement>();
for (const [n, name, job] of SECTIONS) {
  const li = document.createElement("li");
  li.innerHTML = `<span class="n">${n}</span><div><strong>${name}</strong><span class="t">${job}</span></div><span class="s"></span>`;
  form.append(li); rows.set(n, li);
}
const setRow = (n: Primitive, status: string, text: string, runId?: string) => {
  const li = rows.get(n)!; li.className = status; li.querySelector(".t")!.textContent = text;
  li.querySelector(".s")!.textContent = { done: "Stamped", stopped: "Refused", retrying: "Retry" }[status] ?? "";
  if (runId) li.title = `Inngest run ${runId}`;
  li.scrollIntoView({ block: "nearest" });
};
function say(html: string, ...buttons: [string, () => void, boolean?][]) {
  desk.innerHTML = `<p>${html}</p><div class="row"></div>`;
  for (const [label, fn, main] of buttons) {
    const b = document.createElement("button"); b.className = main ? "b main" : "b"; b.textContent = label;
    b.onclick = () => { desk.querySelectorAll("button").forEach((x) => (x.disabled = true)); fn(); }; desk.lastElementChild!.append(b);
  }
}
async function act(body: object) {
  const r = await fetch("/api/act", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sessionId, pressId, ...body }) }).catch(() => null);
  if (r?.ok) return true;
  over("The request did not reach Inngest. The door is unaffected."); return false;
}
const label = { door: "Open door", car: "Sit in car", painting: "Open door" } as const;
function idle() {
  phase = "idle"; pressId = ""; mash = 0; runs = new Set(); opened = null; ledgerRows = 0; verdict = null; scored = false;
  place.reset(); targets.disabled = false; prompt.hidden = false; prompt.lastElementChild!.textContent = label[place.target];
  for (const [n, , job] of SECTIONS) setRow(n, "", job); form.scrollTop = 0;
  say(`Press <b>E</b> to ${place.target === "car" ? "sit in the car" : "open the door"}. Press it as many times as you like. ${tally()}`);
}
function over(html: string) { phase = "over"; prompt.hidden = true; say(html, ["Start over", idle, true]); }
const cancel: [string, () => void] = ["Walk away", () => { act({ type: "cancel" }); place.leave(); }];

function pressE() {
  prompt.classList.add("down"); setTimeout(() => prompt.classList.remove("down"), 90);
  if (phase === "idle") {
    phase = "mashing"; pressId = crypto.randomUUID(); startedAt = lastNews = Date.now(); targets.disabled = true; place.approach();
  } else if (phase !== "mashing") return;
  mash++;
  if (mash <= 15) act({ type: "mash", target: place.target, mash });
  setRow(8, "working", `${mash} press${mash === 1 ? "" : "es"} received. Waiting for you to stop.`); place.lamp(8, "working");
  say(`Your request to press <b>E</b> has been received ${mash === 1 ? "once" : `${mash} times`}.`);
}
addEventListener("keydown", (e) => { if (e.key.toLowerCase() === "e" && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) pressE(); });
prompt.addEventListener("pointerdown", (e) => { e.preventDefault(); pressE(); });
prompt.addEventListener("click", (e) => { if (e.detail === 0) pressE(); }); // keyboard activation
targets.addEventListener("change", (e) => { place.target = (e.target as HTMLInputElement).value as Target; if (phase === "idle") idle(); });

function onUpdate(u: Update) {
  if (u.pressId !== pressId || phase === "over") return;
  lastNews = Date.now(); if (u.runId) runs.add(u.runId);
  // Section 6 finishes only when the whole queue has been through.
  setRow(u.primitive, u.status, u.text, u.runId); place.lamp(u.primitive, u.status);
  const c = u.cue; if (!c) return;
  switch (c.kind) {
    case "accepted": phase = "running"; prompt.hidden = true; say("Case opened. Processing has begun on your key press.", cancel); break;
    case "crowd": place.crowdArrives(); break;
    case "admitted": if (c.place === "here") place.admit(c.who); break;
    case "approval": phase = "signing"; say("<b>Signature required.</b> Do you authorize one press of the E key?", ["Sign here", () => act({ type: "decide", approved: true }), true], ["Refuse", () => act({ type: "decide", approved: false })], cancel); break;
    case "approved": phase = "running"; say("Signed. A finger is being hired."); break;
    case "press": place.press(c.opened, c.rehearsal); break;
    case "opened": opened = c; phase = "opened"; setTimeout(() => place.open(), 500); remember(c); say(place.target === "car" ? "<b>You are seated.</b> Inspectors are on the way to confirm this." : "<b>The door is open.</b> There is nothing behind it. Inspectors are on the way."); break;
    case "inspected": place.inspect(c.inspector); break;
    case "ledger": ledgerRows += c.rows; if (verdict === null && ledgerRows >= 5) askVerdict(); break;
    case "scored": scored = true; finish(); break;
    case "ended":
      if (c.why === "cancelled" || c.why === "denied" || c.why === "expired") place.leave();
      over({ rejected: "Application rejected. A painting is not a door, and asking again will not help.", denied: "You refused yourself permission. The system works.", expired: "Nobody signed in time. The E key was never touched.", cancelled: "Cancelled while asleep. The E key was never touched." }[c.why]);
  }
}
function askVerdict() {
  const secs = Math.round((Date.now() - startedAt) / 1000);
  const give = (worthIt: boolean) => { verdict = worthIt; sendVerdict(3); };
  say(`One press of E took <b>${secs} seconds</b> and <b>${runs.size} Inngest runs</b>. Was it worth it?`, ["Worth it", () => give(true), true], ["Not worth it", () => give(false)]);
}
/** The scorer only hears a verdict once it is listening, so repeat until it answers. */
async function sendVerdict(tries: number) {
  const mine = pressId; if (scored || pressId !== mine || !(await act({ type: "verdict", worthIt: verdict }))) return;
  setTimeout(() => { if (scored || pressId !== mine) return; if (tries > 1) sendVerdict(tries - 1); else over("The door is open, but the scorer never confirmed your verdict."); }, 5000);
}
function finish() { over(`${verdict ? "Worth it" : "Not worth it"}, on the record. ${tally()}`); }

type Tally = Record<string, { n: number; presses: number }>;
const load = (): Tally => { try { return JSON.parse(localStorage.getItem("e-press") ?? "{}"); } catch { return {}; } };
function remember(c: { strategy: string; presses: number }) {
  const t = load(), s = (t[c.strategy] ??= { n: 0, presses: 0 }); s.n++; s.presses += c.presses;
  try { localStorage.setItem("e-press", JSON.stringify(t)); } catch { /* private window: no tally */ }
}
function tally() {
  const t = load(), d = t.direct, s = t["scout-first"]; const f = (x: { n: number; presses: number }) => (x.presses / x.n).toFixed(1);
  return d && s ? `In this browser, just pressing it averages ${f(d)} presses and lining up first averages ${f(s)}.` : "";
}
setInterval(() => {
  if ((phase === "running" || phase === "mashing" || (phase === "opened" && ledgerRows < 5)) && Date.now() - lastNews > 45_000)
    over("Nothing has been heard from the workflow for 45 seconds.");
}, 2000);

async function listen() {
  for (let wait = 1000; ; wait = Math.min(wait * 2, 15_000)) {
    try {
      const r = await fetch(`/api/token?session=${sessionId}`); if (!r.ok) throw new Error(`token ${r.status}`);
      const stream = await subscribe({ ...(await r.json()), channel: `press:${sessionId}`, topics: ["update"] });
      if (phase === "connecting") idle(); wait = 1000;
      for (const reader = stream.getReader(); ; ) { const { done, value } = await reader.read(); if (done) break; if (value.topic === "update") onUpdate(value.data as Update); }
    } catch (err) { console.error("realtime", err); if (phase === "connecting") say("Trying to reach Inngest. The door will wait."); }
    await new Promise((r) => setTimeout(r, wait));
  }
}
say("Opening the office."); prompt.hidden = true; listen();
