import { experiment, NonRetriableError, RetryAfterError } from "inngest";
import { createScorer } from "inngest/experimental";
import { z } from "zod";
import { type Update, pressChannel } from "./channel.ts";
import { inngest } from "./client.ts";
import {
  eMashed, fingerHired, inspectionFiled, inspectionRequested, pressCancelled,
  pressDecided, pressRequested, queueJoined, type Strategy, verdictGiven,
} from "./events.ts";

const APPROVAL_TIMEOUT = process.env.APPROVAL_TIMEOUT ?? "5m";
const VERDICT_TIMEOUT = process.env.VERDICT_TIMEOUT ?? "1h";
const CHECKS = ["is open", "was closed before", "is a door", "has not become a wall", "squeaks correctly"];

const nap = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Tell the visitor's page what just happened. Losing an update must not fail the workflow. */
async function tell(sessionId: string, update: Update) {
  try {
    await inngest.realtime.publish(pressChannel({ sessionId }).update, update);
  } catch (err) {
    console.error("realtime publish failed", update.primitive, err);
  }
}

/** Day 8, debounce: a burst of E presses becomes one run, using the last one. */
export const calmDown = inngest.createFunction(
  {
    id: "calm-down",
    triggers: [eMashed],
    debounce: { key: "event.data.sessionId", period: "2s", timeout: "10s" },
  },
  async ({ event, step, runId }) => {
    const { sessionId, pressId, target, mash } = event.data;
    await step.run("accept-one-press", () =>
      tell(sessionId, {
        pressId, primitive: 8, status: "done", runId,
        text: `You pressed E ${mash} time${mash === 1 ? "" : "s"}. We heard one.`,
        cue: { kind: "accepted", mash },
      }),
    );
    await step.sendEvent("open-a-case", pressRequested.create({ sessionId, pressId, target, mash }));
  },
);

/** The parent workflow. Everything below exists so this can press one key. */
export const pressE = inngest.createFunction(
  {
    id: "press-e",
    triggers: [pressRequested],
    retries: 4,
    // Day 5: walking away cancels the run, even while it sleeps.
    cancelOn: [{ event: pressCancelled, match: "data.pressId" }],
    // Day 2: when a step refuses to retry, say so once and stop.
    onFailure: async ({ event, error, step }) => {
      const { sessionId, pressId } = event.data.event.data as { sessionId: string; pressId: string };
      await step.run("close-the-case", () =>
        tell(sessionId, {
          pressId, primitive: 2, status: "stopped", text: error.message,
          cue: { kind: "ended", why: "rejected" }, runId: event.data.run_id,
        }),
      );
    },
  },
  async ({ event, step, group, defer, attempt, runId }) => {
    const { sessionId, pressId, target } = event.data;
    const ids = { sessionId, pressId };
    const say = (u: Omit<Update, "pressId" | "runId">) => tell(sessionId, { ...u, pressId, runId });

    // Day 2, fail fast: a painting will not become a door on the fourth try.
    await step.run("confirm-it-is-a-door", async () => {
      if (target === "painting") {
        throw new NonRetriableError("That is a painting of a door. Zero retries were attempted.");
      }
      await say({
        primitive: 2, status: "done",
        text: target === "car" ? "Car doors count as doors. Precedent noted." : "Confirmed: it is a door.",
      });
    });

    // Day 1, durable steps: the scout drops its map once. Only this step runs again.
    const scouted = await step.run("scout-the-door", async () => {
      // The first look always fails, on purpose, so there is a retry to see.
      if (attempt === 0) {
        await say({ primitive: 1, status: "retrying", text: "The scout dropped the map. Retrying only this step." });
        throw new RetryAfterError("The scout dropped the map", "1s");
      }
      const studs = 12 + Math.floor(Math.random() * 30);
      await say({ primitive: 1, status: "done", text: `${target === "car" ? "Car" : "Door"} located, ${studs} studs away.`, cue: { kind: "scouted" } });
      return { studs };
    });

    // Days 6 and 10: join a queue that already has other people in it.
    await step.sendEvent("a-crowd-forms", [
      ...["Builderman's cousin", "Guest 1337", "Noob #4"].map((who) =>
        queueJoined.create({ ...ids, who, lane: "lottery", place: `${sessionId}/this-place` })),
      ...["Diver A", "Diver B"].map((who) =>
        queueJoined.create({ ...ids, who, lane: "lottery", place: `${sessionId}/next-door` })),
    ]);
    await step.run("announce-the-queue", () =>
      say({
        primitive: 10, status: "working", text: "Three people were here first. You have a live-game pass.",
        cue: { kind: "crowd", who: ["Builderman's cousin", "Guest 1337", "Noob #4"] },
      }),
    );
    await step.invoke("wait-at-the-rope", {
      function: velvetRope,
      data: { ...ids, who: "You", lane: "live", place: `${sessionId}/this-place` },
      timeout: "2m",
    });

    // Day 5, sleep: the press is scheduled, and can still be called off.
    await step.run("announce-the-pause", () =>
      say({ primitive: 5, status: "working", text: "Holding for dramatic effect. You may still walk away.", cue: { kind: "pause", ms: 5000 } }),
    );
    await step.sleep("dramatic-pause", "5s");
    await step.run("ask-for-a-signature", async () => {
      await say({ primitive: 5, status: "done", text: "Paused for 5 seconds. Used no compute." });
      await say({ primitive: 4, status: "working", text: "Waiting for a human to sign.", cue: { kind: "approval" } });
    });

    // Day 4, wait for event: nothing is pressed until somebody signs.
    const decision = await step.waitForEvent("wait-for-signature", {
      event: pressDecided, match: "data.pressId", timeout: APPROVAL_TIMEOUT,
    });
    if (!decision?.data.approved) {
      const why = decision ? "denied" : "expired";
      await step.run("file-the-refusal", () =>
        say({
          primitive: 4, status: "stopped", cue: { kind: "ended", why },
          text: decision ? "Permission denied. E remains unpressed." : "Nobody signed in time. E remains unpressed.",
        }),
      );
      return { status: why };
    }
    await step.run("file-the-signature", () =>
      say({ primitive: 4, status: "done", text: "Signed. The press may proceed.", cue: { kind: "approved" } }),
    );

    // Day 12, evals: two ways to press a key, assigned at random.
    const pressUntilOpen = async (strategy: Strategy) => {
      const startedAt = await step.run(`${strategy}-start-the-clock`, async () => {
        await say({
          primitive: 12, status: "working", cue: { kind: "strategy", strategy },
          text: strategy === "direct" ? "Strategy drawn: just press it." : "Strategy drawn: line up first, then press.",
        });
        return Date.now();
      });
      if (strategy === "scout-first") {
        await step.run("scout-first-line-up", () => nap(1200));
      }
      // Lining up helps. So does pressing it again: by the fourth press the door gives in.
      const odds = strategy === "direct" ? 0.55 : 0.85;
      // Day 3, invoke: the finger is its own function with its own retries.
      await step.invoke(`${strategy}-rehearsal`, {
        function: finger, data: { ...ids, press: 0, rehearsal: true, odds }, timeout: "2m",
      });
      let presses = 0;
      let opened = false;
      while (!opened) {
        presses++;
        ({ opened } = await step.invoke(`${strategy}-press-${presses}`, {
          function: finger, data: { ...ids, press: presses, rehearsal: false, odds: odds + (presses - 1) * 0.15 }, timeout: "2m",
        }));
      }
      return step.run(`${strategy}-stop-the-clock`, async () => {
        const seconds = Math.round((Date.now() - startedAt) / 100) / 10;
        await say({ primitive: 3, status: "done", text: `The finger was invoked ${presses + 1} times and has been released.` });
        await say({ primitive: 7, status: "done", text: "The E key was given time to recover between presses.", cue: { kind: "opened", presses, seconds, strategy } });
        return { presses, seconds };
      });
    };
    const { result, variant, experimentRef } = await group.experiment("press-strategy", {
      variants: {
        direct: () => pressUntilOpen("direct"),
        "scout-first": () => pressUntilOpen("scout-first"),
      },
      select: experiment.weighted({ direct: 50, "scout-first": 50 }),
    });

    // The outcome that matters arrives later, so its scorer waits on its own.
    defer("score-the-verdict", { function: verdictScorer, data: ids, experiment: experimentRef });

    // Day 9, fan-out: one event per inspector, each with its own run and retries.
    await step.sendEvent("dispatch-inspectors",
      CHECKS.map((check, inspector) => inspectionRequested.create({ ...ids, inspector, check, target })));

    // After the last step, so a replay cannot send these twice.
    await inngest.score.experiment({ name: "opened-on-first-press", value: result.presses === 1, experiment: experimentRef });
    await inngest.score.experiment({ name: "presses-needed", value: result.presses, experiment: experimentRef });
    await inngest.score.experiment({ name: "seconds-to-open", value: result.seconds, experiment: experimentRef });
    return { status: "opened", strategy: variant, studs: scouted.studs, ...result };
  },
);

/** Days 6 and 10: one admission at a time per place, live-game passes first. */
export const velvetRope = inngest.createFunction(
  {
    id: "velvet-rope",
    triggers: [queueJoined],
    concurrency: { key: "event.data.place", limit: 1 },
    priority: { run: "event.data.lane == 'live' ? 120 : 0" },
  },
  async ({ event, step, runId }) => {
    const { sessionId, pressId, who, place } = event.data;
    const you = who === "You";
    await step.run("check-the-list", async () => {
      await nap(1200);
      const mine = place.endsWith("/this-place");
      await tell(sessionId, {
        pressId, runId, primitive: you ? 10 : 6, status: "done",
        text: you ? "Your live-game pass moved you up the queue."
          : mine ? `${who} admitted. One at a time in this place.`
          : `${who} admitted next door, in a separate lane.`,
        cue: { kind: "admitted", who, place: mine ? "here" : "next door" },
      });
    });
    return { who };
  },
);

/** Days 3 and 7: a contractor who presses E, at most once every 3 seconds. */
export const finger = inngest.createFunction(
  {
    id: "finger",
    triggers: [fingerHired],
    retries: 6,
    throttle: { key: "event.data.sessionId", limit: 1, period: "3s" },
  },
  async ({ event, step, attempt, runId }) => {
    const { sessionId, pressId, press, rehearsal, odds } = event.data;
    return step.run("press-e", async () => {
      if (!rehearsal && attempt < 2 && Math.random() < 0.25) {
        await tell(sessionId, { pressId, runId, primitive: 3, status: "retrying", text: "The finger slipped off the key. The finger is retrying itself." });
        throw new RetryAfterError("The finger slipped", "1s");
      }
      const opened = !rehearsal && Math.random() < odds;
      await tell(sessionId, {
        pressId, runId, primitive: 3, status: "working",
        text: rehearsal ? "Mandatory rehearsal press complete." : opened ? `Press ${press} worked.` : `Press ${press} did nothing.`,
        cue: { kind: "press", press, rehearsal, opened },
      });
      if (!opened) {
        await tell(sessionId, { pressId, runId, primitive: 7, status: "working", text: "One press per 3 seconds. The E key is resting." });
      }
      return { opened };
    });
  },
);

/** Day 9: five of these run at once. One failing does not bother the other four. */
export const inspector = inngest.createFunction(
  { id: "inspector", triggers: [inspectionRequested], retries: 3 },
  async ({ event, step, attempt, runId }) => {
    const { sessionId, pressId, inspector: n, check, target } = event.data;
    const attempts = await step.run("inspect", async () => {
      await nap(400 + n * 250);
      if (n === 3 && attempt === 0) {
        await tell(sessionId, { pressId, runId, primitive: 9, status: "retrying", text: "Inspector 4 lost a clipboard. The other four carry on." });
        throw new RetryAfterError("Clipboard lost", "1s");
      }
      await tell(sessionId, {
        pressId, runId, primitive: 9, status: "done", cue: { kind: "inspected", inspector: n },
        text: `Inspector ${n + 1}: the ${target} ${target === "car" && n === 2 ? "is technically a door" : check}.`,
      });
      return attempt + 1;
    });
    await step.sendEvent("file-report", inspectionFiled.create({ sessionId, pressId, inspector: n, check, attempts }));
  },
);

/** Day 11: five reports, one line in the ledger. */
export const bookkeeper = inngest.createFunction(
  {
    id: "bookkeeper",
    triggers: [inspectionFiled],
    batchEvents: { maxSize: 5, timeout: "15s", key: "event.data.pressId" },
  },
  async ({ events, step, runId }) => {
    const { sessionId, pressId } = events[0].data;
    return step.run("write-one-line", async () => {
      const rows = events.length;
      await tell(sessionId, {
        pressId, runId, primitive: 11, status: "done", cue: { kind: "ledger", rows },
        text: `${rows} report${rows === 1 ? "" : "s"}, 1 ledger entry.`,
      });
      return { pressId, rows, inspectors: events.map((e) => e.data.inspector + 1) };
    });
  },
);

/** Day 12: the real score is whether a human thinks any of this was worth it. */
export const verdictScorer = createScorer(
  inngest,
  { id: "verdict-scorer", schema: z.object({ sessionId: z.string(), pressId: z.string() }) },
  async ({ event, step, runId }) => {
    const verdict = await step.waitForEvent("wait-for-verdict", {
      event: verdictGiven, match: "data.pressId", timeout: VERDICT_TIMEOUT,
    });
    if (!verdict) return null; // No answer is unknown, not a bad score.
    const { worthIt } = verdict.data;
    await step.run("thank-the-human", () =>
      tell(event.data.sessionId, {
        pressId: event.data.pressId, runId, primitive: 12, status: "done", cue: { kind: "scored", worthIt },
        text: worthIt ? "Scored: worth it. The strategy gets the credit." : "Scored: not worth it. The strategy takes the blame.",
      }),
    );
    return { name: "worth-it", value: worthIt };
  },
);

/** Day 5, the other half: tidy up after a cancelled run. */
export const sweepUp = inngest.createFunction(
  {
    id: "sweep-up",
    triggers: [{ event: "inngest/function.cancelled", if: "event.data.function_id == 'e-press-press-e'" }],
  },
  async ({ event, step }) => {
    const { sessionId, pressId } = (event.data as any).event.data as { sessionId: string; pressId: string };
    await step.run("close-the-case", () =>
      tell(sessionId, {
        pressId, primitive: 5, status: "stopped", runId: (event.data as any).run_id,
        text: "You walked away. The scheduled press was cancelled.", cue: { kind: "ended", why: "cancelled" },
      }),
    );
  },
);

export const functions = [calmDown, pressE, velvetRope, finger, inspector, bookkeeper, verdictScorer, sweepUp];
