// Copies the shared vectors from ../vectors into ./vectors, so that a copy ships inside the package. The repository
// holds them once, at its root.
import { cpSync, rmSync } from "node:fs";
import { join } from "node:path";

const to = join(import.meta.dirname, "vectors");
rmSync(to, { recursive: true, force: true });
cpSync(join(import.meta.dirname, "..", "vectors"), to, {
  recursive: true,
  filter: (path) => !path.endsWith(".gitkeep"),
});
