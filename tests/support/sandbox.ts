/** A machine of its own for a test: its home, and stand-ins for the programs. */
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export interface Sandbox {
  folder: string;
  env: NodeJS.ProcessEnv;
  planar: string;
  forma: string;
  /** Sets what the stand-in planar does from now on. */
  planarAnswers(answer: {
    stdout?: string;
    stderr?: string;
    status?: number;
    delay?: number;
  }): void;
  /** Sets how the stand-in forma behaves from now on. */
  formaDoes(mode: "serve" | "fail" | "silent" | "stubborn"): void;
  calls(program: "planar" | "forma"): { pid: number; args: string[] }[];
  remove(): void;
}

/** Writes an executable that runs a built stand-in with this Node. */
function command(folder: string, name: string): string {
  const script = fileURLToPath(new URL(`../stand-ins/${name}.js`, import.meta.url));
  const path = join(folder, name);
  writeFileSync(path, `#!/bin/sh\nexec "${process.execPath}" "${script}" "$@"\n`);
  chmodSync(path, 0o755);
  return path;
}

export function sandbox(): Sandbox {
  const folder = mkdtempSync(join(tmpdir(), "pe-"));
  const planar = command(folder, "planar");
  const forma = command(folder, "forma");
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    HOME: folder,
    PLANAR_HOME: join(folder, "planar-home"),
    FORMA_HOME: join(folder, "forma-home"),
    STAND_IN: folder,
    PLANAR_EXPLORER_PLANAR: planar,
    PLANAR_EXPLORER_FORMA: forma,
  };
  delete env.PLANAR_LEDGER;
  const set = (name: string, value: unknown) =>
    writeFileSync(join(folder, `${name}.json`), JSON.stringify(value));
  return {
    folder,
    env,
    planar,
    forma,
    planarAnswers: (answer) => set("planar", answer),
    formaDoes: (mode) => set("forma", { mode }),
    calls(program) {
      const file = join(folder, `${program}.calls`);
      if (!existsSync(file)) return [];
      return readFileSync(file, "utf8")
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line));
    },
    remove: () => rmSync(folder, { recursive: true, force: true }),
  };
}
