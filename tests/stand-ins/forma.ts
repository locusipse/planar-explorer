/** A forma whose viewer is a page saying which folder it shows. */
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

const folder = process.env.STAND_IN as string;
const args = process.argv.slice(2);
appendFileSync(`${folder}/forma.calls`, `${JSON.stringify({ pid: process.pid, args })}\n`);
const mode: string = existsSync(`${folder}/forma.json`)
  ? JSON.parse(readFileSync(`${folder}/forma.json`, "utf8")).mode
  : "serve";

if (mode === "fail") {
  console.error(`forma: no graph: expected a graph/ folder or a folder of node folders`);
  process.exitCode = 2;
} else if (mode === "silent") {
  setInterval(() => {}, 1_000);
} else {
  if (mode === "stubborn") process.on("SIGTERM", () => {});
  const server = createServer((_, response) => response.end(`viewer of ${args.at(-1)}`));
  server.listen(0, "127.0.0.1", () => {
    const { port } = server.address() as AddressInfo;
    console.log(`forma: serving at http://127.0.0.1:${port}/ (Ctrl-C stops it)`);
  });
}
