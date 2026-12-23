// The example in README.md runs as it stands and prints what the page says. It runs on the built package, under the
// names that a developer has.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const here = import.meta.dirname;
const page = readFileSync(join(here, "README.md"), "utf8");

test("the example runs and prints what the page says", () => {
  const [, code] = /```ts\n([\s\S]*?)```/.exec(page);
  const [, said] = /```text\n([\s\S]*?)```/.exec(page);
  const folder = mkdtempSync(join(here, "example-"));
  try {
    const own = code.replace(/"@integraledger\/lcp\/([^"]+)"/g, '"../dist/$1/index.js"');
    writeFileSync(join(folder, "example.ts"), own);
    const printed = execFileSync(process.execPath, [join(folder, "example.ts")], { encoding: "utf8", stdio: "pipe" });
    assert.equal(printed, said);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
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
