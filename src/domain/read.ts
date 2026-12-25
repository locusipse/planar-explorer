/** One reading of the map from planar. */
import { type Run, runMap } from "../libs/planar.js";
import { OtherVersion, type PlanarMap, parseMap, ShapeError, TooOld } from "./map.js";

const MOST_SAID = 4_000;

/** The map could not be read. */
export class ReadFailed extends Error {
  /** @param said planar's own words, or "" */
  constructor(
    message: string,
    readonly said = "",
  ) {
    super(message);
  }
}

const words = (run: Run): string => (run.stderr.trim() || run.stdout.trim()).slice(0, MOST_SAID);

/**
 * Turns one run of planar into the map.
 * @throws ReadFailed when planar is missing, too old, failed or answered
 * something else.
 */
export function mapOfRun(program: string, run: Run): PlanarMap {
  const old = `The planar at "${program}" is too old for this page: it needs "planar map --json" to answer the whole map. Install a newer planar, or set PLANAR_EXPLORER_PLANAR to one.`;
  if (run.failure === "ENOENT") {
    throw new ReadFailed(
      `planar was not found as "${program}". Install Planar, or set PLANAR_EXPLORER_PLANAR to the program.`,
    );
  }
  if (run.failure === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER") {
    throw new ReadFailed("planar's answer is larger than this page reads.");
  }
  if (run.failure !== null) {
    throw new ReadFailed(`planar did not finish (${run.failure}).`, words(run));
  }
  if (run.status === 2) throw new ReadFailed(old, words(run));
  if (run.status !== 0) throw new ReadFailed("planar could not read the map.", words(run));
  let value: unknown;
  try {
    value = JSON.parse(run.stdout);
  } catch {
    throw new ReadFailed("planar's answer is not JSON.", words(run));
  }
  try {
    return parseMap(value);
  } catch (error) {
    if (error instanceof TooOld) throw new ReadFailed(old);
    if (error instanceof OtherVersion) {
      throw new ReadFailed(
        `planar answers version ${String(error.version).slice(0, 20)} of the map; this page reads version 1. Update planar-explorer.`,
      );
    }
    if (error instanceof ShapeError) throw new ReadFailed(`${error.message}.`);
    throw error;
  }
}

/**
 * A reader that never runs planar twice at once: a request that arrives while a
 * reading is under way gets that reading.
 */
export function mapReader(program: string, signal: AbortSignal): () => Promise<PlanarMap> {
  let current: Promise<PlanarMap> | null = null;
  return () => {
    current ??= runMap(program, signal)
      .then((run) => mapOfRun(program, run))
      .finally(() => {
        current = null;
      });
    return current;
  };
}
