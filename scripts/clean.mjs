// Removes the last build, so that nothing stale is served or tested.
import { rmSync } from "node:fs";

rmSync(new URL("../dist", import.meta.url), { recursive: true, force: true });
