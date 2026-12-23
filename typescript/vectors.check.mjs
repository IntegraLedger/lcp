// Runs every case of every file in vectors/ against the built package, and holds the package's shape: every export of
// every unit has a case, and every rail has the same names. `node --test vectors.check.mjs`, after the build.
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const here = import.meta.dirname;
const { exports } = JSON.parse(readFileSync(join(here, "package.json"), "utf8"));
const asked = process.env.UNITS?.split(",");
const units = Object.keys(exports)
  .map((name) => name.slice("./".length))
  .filter((unit) => asked === undefined || asked.includes(unit));

// What JSON has no form for is written as an object of one member: { "bytes": "<hex>" } and { "whole": "<decimal>" }.
const HEX = /^([0-9a-f]{2})*$/;
function read(value) {
  if (Array.isArray(value)) return value.map(read);
  if (typeof value !== "object" || value === null) return value;
  const [[name, only] = [], ...more] = Object.entries(value);
  if (more.length === 0 && name === "bytes" && typeof only === "string") {
    assert.match(only, HEX, "bytes are lowercase hex");
    return Uint8Array.from(Buffer.from(only, "hex"));
  }
  if (more.length === 0 && name === "whole") return BigInt(only);
  return Object.fromEntries(Object.entries(value).map(([key, each]) => [key, read(each)]));
}
function written(value) {
  if (value instanceof Uint8Array) return { bytes: Buffer.from(value).toString("hex") };
  if (typeof value === "bigint") return { whole: value.toString() };
  if (Array.isArray(value)) return value.map(written);
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(Object.entries(value).map(([key, each]) => [key, written(each)]));
}

/** What every rail's unit has, under these names. */
const SHAPE = [
  "H_PLACE",
  "buildAct",
  "decodeSignedAct",
  "encodeSignedAct",
  "hashInPlace",
  "isNetwork",
  "readSignedAct",
];

for (const unit of units) {
  test(unit, async (t) => {
    const made = await import(join(here, "dist", unit, "index.js"));
    const { cases } = JSON.parse(readFileSync(join(here, "vectors", `${unit}.json`), "utf8"));
    for (const { name, function: called, input, ...expected } of cases) {
      await t.test(name, async () => {
        const run = async () => (typeof made[called] === "function" ? made[called](...read(input)) : made[called]);
        if ("refusal" in expected) {
          await assert.rejects(run, ({ code, message }) => {
            assert.equal(code, expected.refusal, `refused as ${code}: ${message}`);
            return true;
          });
        } else {
          assert.deepStrictEqual(written(await run()), expected.output);
        }
      });
    }
    await t.test("every export has a case", () => {
      const covered = new Set(cases.map((each) => each.function));
      assert.deepEqual([...covered].sort(), Object.keys(made).sort());
    });
    if (unit.startsWith("rails/")) {
      await t.test("it has the shape of every rail", () => {
        assert.deepEqual(
          SHAPE.filter((name) => !(name in made)),
          [],
        );
      });
    }
  });
}

if (asked === undefined)
  test("every file of vectors is a unit's", () => {
    const files = globSync("*/*.json", { cwd: join(here, "vectors") }).map((file) => file.slice(0, -".json".length));
    assert.deepEqual(files.sort(), [...units].sort());
  });
