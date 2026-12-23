// What README.md says, held to the built package: its example compiles, runs as it stands and prints what the page
// says, and the page names every entry point and every word of a refusal.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { after, test } from "node:test";

const here = import.meta.dirname;
const page = readFileSync(join(here, "README.md"), "utf8");

const [, code] = /```ts\n([\s\S]*?)```/.exec(page);
const [, said] = /```text\n([\s\S]*?)```/.exec(page);
const folder = mkdtempSync(join(here, "example-"));
const example = join(folder, "example.ts");
writeFileSync(example, code.replace(/"@integraledger\/lcp\/([^"]+)"/g, '"../dist/$1/index.js"'));
after(() => rmSync(folder, { recursive: true, force: true }));
const run = (...args) => execFileSync(process.execPath, args, { encoding: "utf8", stdio: "pipe" });

test("the example runs and prints what the page says", () => {
  assert.equal(run(example), said);
});

test("the example is in the form that the source has", async () => {
  const { check, resolveConfig } = await import("prettier");
  const form = await resolveConfig(join(here, "README.md"));
  assert.ok(await check(code, { ...form, parser: "typescript" }));
});

test("the example compiles, with every check of types that a developer may have on", () => {
  const require = createRequire(import.meta.url);
  const compiler = join(dirname(require.resolve("typescript/package.json")), "bin/tsc");
  const how = "--ignoreConfig --noEmit --strict --skipLibCheck --target es2024 --module nodenext --types node".split(
    " ",
  );
  const { stdout } = spawnSync(process.execPath, [compiler, ...how, example], { encoding: "utf8" });
  assert.equal(stdout, "");
});

test("every entry point is named on the page", () => {
  const { exports } = JSON.parse(readFileSync(join(here, "package.json"), "utf8"));
  const missing = Object.keys(exports)
    .map((name) => name.split("/").slice(1))
    .filter(
      ([kind, name]) =>
        !page.includes(
          kind === "pairings"
            ? name.replace(/-[a-z]+$/, "-<rail>")
            : kind === "rails"
              ? `| \`${name}\` |`
              : `${kind}/${name}`,
        ),
    );
  assert.deepEqual(missing, []);
});

test("every word of a refusal is on the page, and no other", () => {
  const words = readFileSync(join(here, "src/shared/refusal.ts"), "utf8").matchAll(/^ {2}\| "([a-z-]+)"/gm);
  const listed = page.matchAll(/^\| `([a-z-]+)` \| [A-Z]/gm);
  const sorted = (found) => [...found].map(([, word]) => word).sort();
  assert.deepEqual(sorted(listed), sorted(words));
});
