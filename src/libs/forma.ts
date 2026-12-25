/** The forma program, run as the viewer of one folder. */
import { type ChildProcess, spawn } from "node:child_process";

const ADDRESS = /^forma: serving at (http:\/\/127\.0\.0\.1:\d{1,5}\/)/m;
const MOST_KEPT = 4_000;

/** A viewer process: it is running until `exited` resolves. */
export interface Viewer {
  /** Resolves with the address once the viewer says it serves; rejects when it ends first. */
  address: Promise<string>;
  /** Resolves when the process has ended, or could not be started. */
  exited: Promise<void>;
  /** Asks it to end, or ends it at once. */
  end(force: boolean): void;
}

/** forma ended, or could not be started, before it gave an address. */
export class NoViewer extends Error {
  constructor(
    message: string,
    readonly said = "",
  ) {
    super(message);
  }
}

/**
 * Starts `forma explorer` on a folder, without a browser, on a free port and
 * without a shell.
 * @param folder an absolute path, so that it is never read as a flag
 */
export function startViewer(program: string, folder: string, wait: number): Viewer {
  const child: ChildProcess = spawn(program, ["explorer", "--no-open", "--port", "0", folder], {
    stdio: ["ignore", "pipe", "pipe"],
    // A group of its own, so that ending it reaches what a wrapper script runs.
    detached: true,
  });
  const signal = (name: NodeJS.Signals) => {
    if (child.pid === undefined) return;
    try {
      process.kill(-child.pid, name);
    } catch {
      // No such group: it has ended, or the system has none.
      child.kill(name);
    }
  };
  let stdout = "";
  let stderr = "";
  // "close" waits for whatever still holds the streams, a wrapper's child too.
  const exited = new Promise<void>((resolve) => {
    child.once("close", () => resolve());
    child.once("error", () => resolve());
  });
  const address = new Promise<string>((resolve, reject) => {
    const late = setTimeout(() => {
      reject(new NoViewer("forma gave no address in time.", stderr.trim()));
      signal("SIGKILL");
    }, wait);
    const fail = (error: Error) => {
      clearTimeout(late);
      reject(error);
    };
    // Both streams are read to the end, so that forma never waits on a full pipe.
    child.stdout?.setEncoding("utf8").on("data", (part: string) => {
      stdout = (stdout + part).slice(-MOST_KEPT);
      const found = ADDRESS.exec(stdout)?.[1];
      if (found !== undefined) {
        clearTimeout(late);
        resolve(found);
      }
    });
    child.stderr?.setEncoding("utf8").on("data", (part: string) => {
      stderr = (stderr + part).slice(-MOST_KEPT);
    });
    child.once("error", (error: NodeJS.ErrnoException) => {
      fail(
        new NoViewer(
          error.code === "ENOENT"
            ? `forma was not found as "${program}". Install Forma, or set PLANAR_EXPLORER_FORMA to the program.`
            : `forma could not be started (${error.code ?? error.message}).`,
        ),
      );
    });
    // "close" comes after the streams have ended, so forma's words are whole.
    child.once("close", (code, signal) => {
      fail(
        new NoViewer(
          `forma ended before it served (${signal ?? `exit ${code}`}).`,
          stderr.trim() || stdout.trim(),
        ),
      );
    });
  });
  return {
    address,
    exited,
    end: (force) => {
      signal(force ? "SIGKILL" : "SIGTERM");
      if (!force) return;
      // What left the group may still hold the streams: it is not waited for.
      child.stdout?.destroy();
      child.stderr?.destroy();
    },
  };
}
