#!/usr/bin/env node
/** planar-explorer: reads the configuration, serves the page, ends cleanly. */
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { type Config, readConfig, USAGE, USUAL_PORT, UsageError } from "./config.js";
import { mapReader } from "./domain/read.js";
import { viewers } from "./domain/viewers.js";
import { openBrowser } from "./libs/browser.js";
import { createExplorer } from "./routes/server.js";
import { loadAssets } from "./routes/static.js";

const HOST = "127.0.0.1";

function listen(server: Server, port: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const failed = (error: Error) => reject(error);
    server.once("error", failed);
    server.listen(port, HOST, () => {
      server.off("error", failed);
      resolve((server.address() as AddressInfo).port);
    });
  });
}

async function start(config: Readonly<Config>): Promise<void> {
  const reading = new AbortController();
  const forma = viewers(config.forma);
  const server = createExplorer({
    assets: loadAssets(fileURLToPath(new URL("../web", import.meta.url))),
    read: mapReader(config.planar, reading.signal),
    viewers: forma,
  });

  // The viewers end with the explorer, however it ends that can be caught.
  process.on("exit", () => forma.kill());
  process.on("uncaughtException", (error) => {
    console.error("planar-explorer:", error);
    process.exit(1);
  });
  let ending = false;
  const end = () => {
    // A second signal does not wait.
    if (ending) process.exit(1);
    ending = true;
    reading.abort();
    server.close();
    server.closeAllConnections();
    void forma.close().then(() => process.exit(0));
  };
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP", "SIGQUIT", "SIGUSR2"] as const) {
    process.on(signal, end);
  }
  // A terminal that has gone takes the output with it; the ending still runs.
  process.stdout.on("error", () => {});
  process.stderr.on("error", () => {});

  let port: number;
  try {
    port = await listen(server, config.port ?? USUAL_PORT);
  } catch (error) {
    const taken = (error as NodeJS.ErrnoException).code === "EADDRINUSE";
    if (!taken || config.port !== null) throw error;
    port = await listen(server, 0);
  }
  const url = `http://${HOST}:${port}/`;
  console.log(`planar-explorer: serving at ${url} (Ctrl-C stops it)`);
  if (config.open) {
    openBrowser(url, (why) =>
      console.error(`planar-explorer: could not open the browser (${why}); open ${url} yourself`),
    );
  }
}

try {
  const config = readConfig(process.argv.slice(2), process.env);
  if (config.help) console.log(USAGE);
  else await start(config);
} catch (error) {
  console.error(`planar-explorer: ${error instanceof Error ? error.message : String(error)}`);
  if (error instanceof UsageError) console.error(USAGE);
  process.exitCode = error instanceof UsageError ? 2 : 1;
}
