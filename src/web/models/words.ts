/** The page's words for planar's states. */
import type { Link, PlanarMap } from "../../domain/map.js";
import { shown } from "./text.js";

/** What planar's word for a project's state means; "" for a word not known here. */
export function meaning(state: string): string {
  switch (state) {
    case "ok":
      return "The folder and repositories are there, and no link is broken or known to be behind.";
    case "behind":
      return "A link is behind. Behind is not broken.";
    case "broken":
      return "A link does not resolve.";
    case "gone":
      return "The folder or a repository is not there.";
    default:
      return "";
  }
}

/** What a link says of itself, in words. */
export function linkWords(link: Pick<Link, "state" | "versions_behind">): string {
  const behind = link.versions_behind;
  // A larger number was rounded when it was read.
  const exact = behind === null || Number.isSafeInteger(behind);
  const count =
    behind !== null && behind > 0
      ? `${exact ? behind : `more than ${Number.MAX_SAFE_INTEGER}`} ${behind === 1 ? "version" : "versions"} behind`
      : "";
  switch (link.state) {
    case "behind":
      return count || "behind";
    case "broken":
      return count ? `broken, ${count}` : "broken";
    case "unknown":
      return "behind by an unknown number";
    default:
      return link.state;
  }
}

/** The classes a state is drawn with; a state not known here is drawn neutrally. */
export function tone(state: string): string {
  return ["ok", "current", "behind", "broken", "gone", "unknown"].includes(state) ? state : "other";
}

/** The registered projects that something else on the map is called the same as. */
export function alike(map: PlanarMap): Set<string> {
  const registered = new Set(map.projects.map((one) => one.id));
  const unknown = new Set(map.links.map((one) => one.to).filter((id) => !registered.has(id)));
  const names = map.projects.map((one) => [one.id, shown(one.name) || shown(one.id)] as const);
  const count = new Map<string, number>();
  for (const name of [...names.map(([, name]) => name), ...[...unknown].map((id) => shown(id))]) {
    count.set(name, (count.get(name) ?? 0) + 1);
  }
  return new Set(names.flatMap(([id, name]) => ((count.get(name) ?? 0) > 1 ? [id] : [])));
}
