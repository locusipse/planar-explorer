// Puts the page's static files beside its compiled scripts, and makes the
// command executable.
import { chmodSync, copyFileSync } from "node:fs";

const at = (path) => new URL(`../${path}`, import.meta.url);
for (const file of ["index.html", "style.css"]) {
  copyFileSync(at(`src/web/${file}`), at(`dist/web/${file}`));
}
chmodSync(at("dist/src/main.js"), 0o755);
