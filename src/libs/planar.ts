/** The planar program. It is the only source of what the page shows. */
import { execFile } from "node:child_process";

/** A busy database is waited for by planar for up to 15 seconds. */
const TIMEOUT = 60_000;
const MOST_OUTPUT = 256 * 1024 * 1024;

/** How one run of planar ended. */
export interface Run {
  /** The exit status, or null when it did not run or was ended. */
  status: number | null;
  stdout: string;
  stderr: string;
  /** The system's code when it could not be started or was ended, such as ENOENT. */
  failure: string | null;
}

/** Runs `planar map --json`, without a shell. It never rejects. */
export function runMap(program: string, signal: AbortSignal): Promise<Run> {
  return new Promise((resolve) => {
    execFile(
      program,
      ["map", "--json"],
      { timeout: TIMEOUT, maxBuffer: MOST_OUTPUT, signal, encoding: "utf8" },
      (error, stdout, stderr) => {
        if (!error) return resolve({ status: 0, stdout, stderr, failure: null });
        const code: unknown = error.code;
        resolve({
          status: typeof code === "number" ? code : null,
          stdout,
          stderr,
          failure: typeof code === "number" ? null : typeof code === "string" ? code : "ended",
        });
      },
    );
  });
}
