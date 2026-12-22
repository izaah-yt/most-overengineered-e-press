import { eventType, staticSchema } from "inngest";

export type Target = "door" | "car" | "painting";
export type Strategy = "direct" | "scout-first";

type Press = { sessionId: string; pressId: string };

/** One per keydown. Mash away. */
export const eMashed = eventType("door/e.mashed", {
  schema: staticSchema<Press & { target: Target; mash: number }>(),
});
/** One per burst of mashing. */
export const pressRequested = eventType("door/press.requested", {
  schema: staticSchema<Press & { target: Target; mash: number }>(),
});
export const pressDecided = eventType("door/press.decided", {
  schema: staticSchema<Press & { approved: boolean }>(),
});
export const pressCancelled = eventType("door/press.cancelled", {
  schema: staticSchema<Press>(),
});
/** Somebody joined the queue at the rope. `place` is the concurrency key. */
export const queueJoined = eventType("door/queue.joined", {
  schema: staticSchema<Press & { place: string; lane: "live" | "lottery"; who: string }>(),
});
export const fingerHired = eventType("door/finger.hired", {
  schema: staticSchema<Press & { press: number; rehearsal: boolean; odds: number }>(),
});
export const inspectionRequested = eventType("door/inspection.requested", {
  schema: staticSchema<Press & { inspector: number; check: string; target: Target }>(),
});
export const inspectionFiled = eventType("door/inspection.filed", {
  schema: staticSchema<Press & { inspector: number; check: string; attempts: number }>(),
});
export const verdictGiven = eventType("door/verdict.given", {
  schema: staticSchema<Press & { worthIt: boolean }>(),
});
