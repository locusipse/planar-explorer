/** The built command, run as a person runs it. */
import { type ChildProcess, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

export const COMMAND = fileURLToPath(new URL("../../src/main.js", import.meta.url));

export interface Running {
  url: string;
  port: number;
  child: ChildProcess;
  stderr(): string;
  /** The exit status, once it has ended. */
  ended: Promise<number | null>;
  stop(signal?: NodeJS.Signals): Promise<number | null>;
}

export function start(env: NodeJS.ProcessEnv, args = ["--port", "0", "--no-open"]) {
  const child = spawn(process.execPath, [COMMAND, ...args], {
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stdout = "";
  let stderr = "";
  const ended = new Promise<number | null>((resolve) => child.once("exit", resolve));
  child.stderr.setEncoding("utf8").on("data", (part: string) => {
    stderr += part;
  });
  return new Promise<Running>((resolve, reject) => {
    child.stdout.setEncoding("utf8").on("data", (part: string) => {
      stdout += part;
      const found = /serving at (http:\/\/127\.0\.0\.1:(\d+)\/)/.exec(stdout);
      if (!found) return;
      resolve({
        url: found[1] as string,
        port: Number(found[2]),
        child,
        stderr: () => stderr,
        ended,
        stop(signal = "SIGINT") {
          child.kill(signal);
          return ended;
        },
      });
    });
    void ended.then((status) => reject(new Error(`planar-explorer ended (${status}): ${stderr}`)));
  });
}

export const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

/** Waits until a check holds, and fails when it does not in time. */
export async function until(check: () => boolean | Promise<boolean>, what: string, ms = 10_000) {
  const late = Date.now() + ms;
  while (!(await check())) {
    if (Date.now() > late) throw new Error(`timed out waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
}
