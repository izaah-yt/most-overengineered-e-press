/** Writes Vercel's Build Output API folder: static page plus one Node function. */
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { build } from "esbuild";
const out = ".vercel/output", fn = `${out}/functions/api.func`;
rmSync(out, { recursive: true, force: true });
mkdirSync(fn, { recursive: true });
cpSync("public", `${out}/static`, { recursive: true });
await build({
  entryPoints: ["src/vercel.ts"], outfile: `${fn}/index.mjs`, bundle: true, platform: "node", format: "esm", target: "node22",
  banner: { js: 'import{createRequire}from"node:module";const require=createRequire(import.meta.url);' },
});
writeFileSync(`${fn}/.vc-config.json`, JSON.stringify({ runtime: "nodejs22.x", handler: "index.mjs", launcherType: "Nodejs", shouldAddHelpers: false, maxDuration: 60 }));
writeFileSync(`${out}/config.json`, JSON.stringify({ version: 3, routes: [{ handle: "filesystem" }, { src: "/api/.*", dest: "/api" }] }));
