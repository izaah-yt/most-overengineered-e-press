import { realtime, staticSchema } from "inngest";

/** The official lesson numbers, 1 to 12. */
export type Primitive = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;
export type Status = "working" | "retrying" | "done" | "stopped";

export type Update = {
  pressId: string;
  primitive: Primitive;
  status: Status;
  text: string;
  /** Moves something in the test place. */
  cue?: Cue;
  runId?: string;
};

export type Cue =
  | { kind: "accepted"; mash: number }
  | { kind: "scouted" }
  | { kind: "crowd"; who: string[] }
  | { kind: "admitted"; who: string; place: string }
  | { kind: "pause"; ms: number }
  | { kind: "approval" }
  | { kind: "approved" }
  | { kind: "strategy"; strategy: string }
  | { kind: "press"; press: number; rehearsal: boolean; opened: boolean }
  | { kind: "opened"; presses: number; seconds: number; strategy: string }
  | { kind: "inspected"; inspector: number }
  | { kind: "ledger"; rows: number }
  | { kind: "scored"; worthIt: boolean }
  | { kind: "ended"; why: "rejected" | "denied" | "expired" | "cancelled" };

/** One private channel per browser session. */
export const pressChannel = realtime.channel({
  name: ({ sessionId }: { sessionId: string }) => `press:${sessionId}`,
  topics: { update: { schema: staticSchema<Update>() } },
});
