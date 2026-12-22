import { serve } from "inngest/edge";
import { getSubscriptionToken } from "inngest/realtime";
import { z } from "zod";
import { pressChannel } from "./channel.ts";
import { inngest } from "./client.ts";
import { eMashed, pressCancelled, pressDecided, verdictGiven } from "./events.ts";
import { functions } from "./functions.ts";

const inngestHandler = serve({ client: inngest, functions, servePath: "/api/inngest" });

const ids = { sessionId: z.uuid(), pressId: z.uuid() };
/** The only things a visitor may do. Everything else is a 400. */
const Action = z.discriminatedUnion("type", [
  z.object({ type: z.literal("mash"), ...ids, target: z.enum(["door", "car", "painting"]), mash: z.int().min(1).max(999) }),
  z.object({ type: z.literal("decide"), ...ids, approved: z.boolean() }),
  z.object({ type: z.literal("cancel"), ...ids }),
  z.object({ type: z.literal("verdict"), ...ids, worthIt: z.boolean() }),
]);

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });

export async function handleApi(req: Request): Promise<Response> {
  const url = new URL(req.url);
  if (url.pathname === "/api/inngest") return inngestHandler(req);
  try {
    if (url.pathname === "/api/token" && req.method === "GET") {
      const sessionId = z.uuid().safeParse(url.searchParams.get("session"));
      if (!sessionId.success) return json({ error: "bad session" }, 400);
      const { key, apiBaseUrl } = await getSubscriptionToken(inngest, {
        channel: pressChannel({ sessionId: sessionId.data }), topics: ["update"],
      });
      return json({ key, apiBaseUrl });
    }
    if (url.pathname === "/api/act" && req.method === "POST") {
      const parsed = Action.safeParse(await req.json().catch(() => null));
      if (!parsed.success) return json({ error: "bad action" }, 400);
      const { type, ...data } = parsed.data;
      const event =
        parsed.data.type === "mash" ? eMashed.create(data as never)
        : parsed.data.type === "decide" ? pressDecided.create(data as never)
        : parsed.data.type === "cancel" ? pressCancelled.create(data as never)
        : verdictGiven.create(data as never);
      const { ids: eventIds } = await inngest.send(event);
      return json({ eventId: eventIds[0] }, 202);
    }
    return json({ error: "no such door" }, 404);
  } catch (err) {
    console.error(url.pathname, err);
    return json({ error: "Inngest did not answer. Try again in a moment." }, 502);
  }
}
