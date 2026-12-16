// Copies the shared vectors from ../vectors into ./vectors before the package is packed, so that a copy ships inside
// the package. The repository holds them once, at its root.
import { cpSync, readdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";

const from = resolve(import.meta.dirname, "..", "vectors");
const to = resolve(import.meta.dirname, "vectors");
rmSync(to, { recursive: true, force: true });
const names = readdirSync(from).filter((name) => !name.startsWith("."));
if (names.length === 0) {
  console.error(`no vectors in ${from}`);
  process.exit(1);
}
for (const name of names) {
  cpSync(join(from, name), join(to, name));
}
