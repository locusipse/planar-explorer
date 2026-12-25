/** The only reader of the environment and the command line. */
import { parseArgs } from "node:util";

/** The port used when none is given; a free one is used when it is taken. */
export const USUAL_PORT = 7460;

export const USAGE = `Usage: planar-explorer [--port N] [--no-open]

A local, read-only page over Planar's registry of projects.

  --port N    listen on this port of 127.0.0.1; 0 lets the system pick one
              (default ${USUAL_PORT}, or a free port when that is taken)
  --no-open   print the address and do not open the browser
  --help      show this

Environment:
  PLANAR_EXPLORER_PLANAR   the planar program (default: planar on PATH)
  PLANAR_EXPLORER_FORMA    the forma program (default: forma on PATH)`;

export interface Config {
  help: boolean;
  /** null when --port was not given. */
  port: number | null;
  open: boolean;
  planar: string;
  forma: string;
}

/** The command line cannot be read. */
export class UsageError extends Error {}

/** @throws UsageError when an argument is unknown or the port is not one. */
export function readConfig(args: string[], env: NodeJS.ProcessEnv): Readonly<Config> {
  let values: { port?: string; "no-open"?: boolean; help?: boolean };
  try {
    ({ values } = parseArgs({
      args,
      options: {
        port: { type: "string" },
        "no-open": { type: "boolean" },
        help: { type: "boolean", short: "h" },
      },
    }));
  } catch (error) {
    throw new UsageError(error instanceof Error ? error.message : String(error));
  }
  let port: number | null = null;
  if (values.port !== undefined) {
    port = /^\d{1,5}$/.test(values.port) ? Number(values.port) : Number.NaN;
    if (!(port <= 65535)) throw new UsageError(`--port ${values.port} is not a port (0 to 65535)`);
  }
  return Object.freeze({
    help: values.help === true,
    port,
    open: values["no-open"] !== true,
    planar: env.PLANAR_EXPLORER_PLANAR || "planar",
    forma: env.PLANAR_EXPLORER_FORMA || "forma",
  });
}
