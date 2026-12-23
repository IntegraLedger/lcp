// Runs every case of every file in vectors/ against the built package, and holds the package's shape: every export of
// every unit has a case, and every rail has the same names. Then it gives every function what a stranger could send.
// `node --test vectors.check.mjs`, after the build.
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

// What can stand in any place of what a stranger sends, and what a program can hand over by mistake.
const nested = (depth, one) => {
  let made = 1;
  for (let i = 0; i < depth; i++) made = one(made);
  return made;
};
const JUNK = [
  ...[null, undefined, true, -1, 1.5, NaN, 1n << 70n, -1n, "", "5", " 5", "0x10", "constructor", "half \ud800", [], {}],
  { toString: 0, valueOf: 0 },
  nested(20_000, (made) => [made]),
  nested(5_000, (a) => ({ a })),
  "ab".repeat(1 << 20),
  `0x${"9".repeat(1 << 20)}`,
  "9".repeat(5_000),
  new Uint8Array(),
  new Uint8Array(64),
  new Uint8Array(5_000).fill(0x91),
];
const isPlain = (value) => typeof value === "object" && value !== null && !(value instanceof Uint8Array);
/** Good input with something else in one of its places, at each depth; and bytes with one of them another. */
function* spoiled(value) {
  yield* JUNK;
  if (value instanceof Uint8Array) {
    for (let at = 0; at < value.length; at += 1 + (value.length >> 6)) {
      yield value.map((byte, i) => (i === at ? byte ^ 0xff : byte));
    }
  } else if (isPlain(value)) {
    for (const name of Object.keys(value)) {
      for (const other of spoiled(value[name])) {
        yield Array.isArray(value) ? value.with(Number(name), other) : { ...value, [name]: other };
      }
    }
  }
}
const LONGEST_MS = 2_000;
const WORDS = new Set([
  ...["wrong-type", "bad-form", "out-of-range", "not-this-act", "no-hash", "wrong-signer", "unsupported-signature"],
  ...["wrong-network", "not-this-pairing", "wrong-version", "already-placed", "disagree", "not-json"],
  // The core's own beside these.
  ...["wrong-length", "duplicate-member", "no-json-form", "inexact-number", "byte-order-mark"],
]);
async function answers(call, input) {
  const began = performance.now();
  try {
    await call(...input);
  } catch (error) {
    const how = `${error?.name} ${error?.code}: ${String(error?.message).slice(0, 200)}`;
    assert.ok(WORDS.has(error?.code), `refused with no word of this package's: ${how}`);
  }
  const took = performance.now() - began;
  assert.ok(took < LONGEST_MS, `one call took ${Math.round(took)} ms`);
}
async function meetsJunk(call, input) {
  for (const [place, good] of input.entries()) {
    for (const other of spoiled(good)) await answers(call, input.with(place, other));
  }
}

// A ledger's own library can take one number or one text for another, and a buyer would sign that one.
const isWhole = (value) => typeof value === "bigint" || Number.isInteger(value);
function says(said, asked) {
  if (isWhole(said) && isWhole(asked)) return BigInt(said) === BigInt(asked);
  if (said instanceof Uint8Array) return asked instanceof Uint8Array && Buffer.compare(said, asked) === 0;
  if (Array.isArray(said)) return said.length === asked?.length && said.every((each, i) => says(each, asked[i]));
  if (isPlain(said)) return isPlain(asked) && Object.keys(asked).every((name) => says(said[name], asked[name]));
  return said === asked;
}
async function buildsWhatIsAsked({ buildAct, encodeSignedAct, decodeSignedAct }, cases) {
  const good = (name) => read(cases.find((each) => each.function === name && !("refusal" in each)).input);
  const [[terms, h], [, signature]] = [good("buildAct"), good("encodeSignedAct")];
  const readBack = (asked) => decodeSignedAct(encodeSignedAct(buildAct(asked, h).act, signature));
  const names = Object.keys(readBack(terms)).filter((name) => name in terms);
  for (const asked of spoiled(terms)) {
    let said;
    try {
      said = readBack(asked);
    } catch {
      continue;
    }
    for (const name of names) assert.ok(says(said[name], asked[name]), `${name} is another than was asked for`);
  }
}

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
    for (const name of Object.keys(made).filter((each) => typeof made[each] === "function")) {
      const good = cases.find((each) => each.function === name && !("refusal" in each));
      await t.test(`${name} answers junk, or refuses it by a word`, () => meetsJunk(made[name], read(good.input)));
    }
    if (unit.startsWith("rails/")) {
      await t.test("what is built is what was asked for, whatever was asked for", () => buildsWhatIsAsked(made, cases));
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
