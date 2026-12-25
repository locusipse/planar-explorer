/** The built page: the files read at start are the only ones served. */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
};

export interface Asset {
  type: string;
  body: Buffer;
}

/** The files of the built page by their URL path; "/" is its index. */
export function loadAssets(folder: string): Map<string, Asset> {
  const assets = new Map<string, Asset>();
  for (const entry of readdirSync(folder, { recursive: true, withFileTypes: true })) {
    const type = TYPES[entry.name.slice(entry.name.lastIndexOf("."))];
    if (!entry.isFile() || type === undefined) continue;
    const file = join(entry.parentPath, entry.name);
    const path = `/${relative(folder, file).split(sep).join("/")}`;
    assets.set(path, { type, body: readFileSync(file) });
  }
  const index = assets.get("/index.html");
  if (!index) throw new Error(`no page in ${folder}: run npm run build`);
  assets.set("/", index);
  return assets;
}
