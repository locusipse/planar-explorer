/** A planar that answers what the test set. */
import { appendFileSync, readFileSync } from "node:fs";

const folder = process.env.STAND_IN as string;
appendFileSync(
  `${folder}/planar.calls`,
  `${JSON.stringify({ pid: process.pid, args: process.argv.slice(2) })}\n`,
);
const answer: { stdout?: string; stderr?: string; status?: number; delay?: number } = JSON.parse(
  readFileSync(`${folder}/planar.json`, "utf8"),
);
setTimeout(() => {
  process.stdout.write(answer.stdout ?? "");
  process.stderr.write(answer.stderr ?? "");
  process.exitCode = answer.status ?? 0;
}, answer.delay ?? 0);
