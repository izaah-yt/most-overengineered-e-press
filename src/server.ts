/** Plain Node server: local development, and any host that runs a process. */
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { nodeApi } from "./node.ts";

const PORT = Number(process.env.PORT ?? 3000);
const ROOT = join(import.meta.dirname, "..", "public");
const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript" };

createServer(async (req, res) => {
  const { pathname } = new URL(req.url ?? "/", "http://localhost");
  if (pathname.startsWith("/api/")) return nodeApi(req, res);
  try {
    const path = normalize(pathname === "/" ? "/index.html" : pathname);
    const file = await readFile(join(ROOT, path));
    res.writeHead(200, { "content-type": TYPES[extname(path)] ?? "application/octet-stream" }).end(file);
  } catch {
    res.writeHead(404).end("No such door.");
  }
}).listen(PORT, () => console.log(`E-Press on http://localhost:${PORT}`));
