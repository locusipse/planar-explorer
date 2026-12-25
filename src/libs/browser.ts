/** Opening the person's browser. */
import { spawn } from "node:child_process";

/** The system's program that opens a URL. */
export const opener = process.platform === "darwin" ? "open" : "xdg-open";

/** Opens a URL, and calls `failed` when the opener cannot. Nothing waits for it. */
export function openBrowser(url: string, failed: (why: string) => void, program = opener): void {
  // Its own group: Ctrl-C ends the explorer, not a browser this started.
  const child = spawn(program, [url], { detached: true, stdio: "ignore" });
  child.once("error", (error) => failed(error.message));
  child.once("exit", (code) => {
    if (code !== 0) failed(`${program} ended with ${code}`);
  });
  child.unref();
}
