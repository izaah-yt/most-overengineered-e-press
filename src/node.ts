import type { IncomingMessage, ServerResponse } from "node:http";
import { Readable } from "node:stream";
import { handleApi } from "./app.ts";

/** Node request in, Node response out. Shared by the local server and Vercel. */
export async function nodeApi(req: IncomingMessage, res: ServerResponse) {
  const proto = String(req.headers["x-forwarded-proto"] ?? "http").split(",")[0];
  const url = new URL(req.url ?? "/", `${proto}://${req.headers.host ?? "localhost"}`);
  const hasBody = req.method !== "GET" && req.method !== "HEAD";
  const response = await handleApi(new Request(url, {
    method: req.method,
    headers: Object.entries(req.headers).flatMap(([k, v]) => (v === undefined ? [] : [[k, String(v)] as [string, string]])),
    ...(hasBody ? { body: Readable.toWeb(req) as ReadableStream, duplex: "half" } : {}),
  } as RequestInit));
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}
