/** The page's one way to its server. */
import type { Problem } from "../../domain/api.js";

/** The server refused or failed, or could not be reached. */
export class Failed extends Error {
  constructor(
    message: string,
    readonly said = "",
  ) {
    super(message);
  }
}

const isProblem = (value: unknown): value is Problem =>
  typeof value === "object" &&
  value !== null &&
  "message" in value &&
  typeof value.message === "string" &&
  "said" in value &&
  typeof value.said === "string";

async function ask(path: string, init?: RequestInit): Promise<string> {
  let response: Response;
  let body: string;
  try {
    response = await fetch(path, { signal: AbortSignal.timeout(90_000), ...init });
    body = await response.text();
  } catch {
    throw new Failed("The explorer did not answer. Is planar-explorer still running?");
  }
  if (response.ok) return body;
  let problem: unknown;
  try {
    problem = JSON.parse(body);
  } catch {
    problem = null;
  }
  if (isProblem(problem)) throw new Failed(problem.message, problem.said);
  throw new Failed(`The explorer answered ${response.status}.`);
}

/** The map's document as text, so that an unchanged one is not drawn again. */
export const readMap = (): Promise<string> => ask("/api/map");

/** Asks for the viewer of a project and gives its address. */
export async function openProject(id: string): Promise<string> {
  const body = await ask("/api/open", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ project: id }),
  });
  const value: unknown = JSON.parse(body);
  const url = typeof value === "object" && value !== null && "url" in value ? value.url : undefined;
  if (typeof url !== "string" || !/^http:\/\/127\.0\.0\.1:\d{1,5}\/$/.test(url)) {
    throw new Failed("The explorer gave no address.");
  }
  return url;
}
