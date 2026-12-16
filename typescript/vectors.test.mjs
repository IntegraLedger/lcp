// Runs every case of every file in ../vectors against this package's build. Not part of the package: it reads files,
// and `files` in package.json does not name it. Run with `pnpm test`, which builds first.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import * as evm from "./dist/rails/evm/index.js";
import * as x402 from "./dist/protocols/x402/index.js";
import * as pairing from "./dist/pairings/x402-exact-evm/index.js";

const VECTORS = join(import.meta.dirname, "..", "vectors");
const FILE_KEYS = ["about", "basis", "cases", "format"];
const UNITS = { "rail-evm.json": evm, "protocol-x402.json": x402, "pairing-x402-exact-evm.json": pairing };
const EVM_INTS = ["chainId", "value", "validAfter", "validBefore"];
const HEX = /^(?:[0-9a-f]{2})*$/;

function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toBytes(value) {
  if (typeof value === "string") {
    assert.match(value, HEX, "a bytes value in a vector is lowercase hex");
    return new Uint8Array(Buffer.from(value, "hex"));
  }
  assert.ok(isObject(value) && Object.keys(value).join() === "notBytes", "a bytes value is hex or {notBytes}");
  return value.notBytes;
}

const hex = (bytes) => Buffer.from(bytes).toString("hex");

// The rail's uint256 members are decimal strings in the vectors and bigints in this package.
function ints(value) {
  if (!isObject(value)) {
    return value;
  }
  return Object.fromEntries(
    Object.entries(value).map(([k, v]) => [k, EVM_INTS.includes(k) && typeof v === "string" && /^-?[0-9]+$/.test(v) ? BigInt(v) : v]),
  );
}

function decimals(value) {
  if (Array.isArray(value)) {
    return value.map(decimals);
  }
  if (isObject(value)) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, typeof v === "bigint" ? v.toString() : decimals(v)]));
  }
  return value;
}

const act = (a) => (isObject(a) ? { ...a, domain: ints(a.domain), message: ints(a.message) } : a);
const read = (found) => (found === null ? null : { hash: hex(found.hash), legalContextUrl: found.legalContextUrl });
const constant = (value) => [[], () => structuredClone(value)];

// Each function, by unit: its parameter names, and the call, with its result in the vectors' JSON form.
const FUNCTIONS = {
  "rail-evm.json": {
    H_PLACE: constant(evm.H_PLACE),
    TRANSFER_WITH_AUTHORIZATION_TYPES: constant(evm.TRANSFER_WITH_AUTHORIZATION_TYPES),
    buildTransferWithAuthorization: [["domain", "authorization", "h"], ({ domain, authorization, h }) =>
      decimals(evm.buildTransferWithAuthorization(ints(domain), ints(authorization), toBytes(h)))],
    encodeSignedAct: [["act"], (i) => hex(evm.encodeSignedAct(act(i.act)))],
    decodeSignedAct: [["bytes"], ({ bytes }) => decimals(evm.decodeSignedAct(toBytes(bytes)))],
    readSignedAct: [["bytes"], async ({ bytes }) => {
      const { hash, signer, named } = await evm.readSignedAct(toBytes(bytes));
      return { hash: hex(hash), signer, named };
    }],
  },
  "protocol-x402.json": {
    X402_VERSION: constant(x402.X402_VERSION),
    PLACES: constant(x402.PLACES),
    LEGAL_CONTEXT_SCHEMA: constant(x402.LEGAL_CONTEXT_SCHEMA),
    HEADERS: constant(x402.HEADERS),
    placeLegalContext: [["message", "h", "legalContextUrl"], ({ message, h, legalContextUrl }) =>
      x402.placeLegalContext(message, toBytes(h), legalContextUrl)],
    readPaymentRequired: [["message"], ({ message }) => read(x402.readPaymentRequired(message))],
    readPaymentPayload: [["message"], ({ message }) => read(x402.readPaymentPayload(message))],
    encodePaymentRequiredHeader: [["message"], ({ message }) => x402.encodePaymentRequiredHeader(message)],
    decodePaymentRequiredHeader: [["value"], ({ value }) => x402.decodePaymentRequiredHeader(value)],
    encodePaymentSignatureHeader: [["message"], ({ message }) => x402.encodePaymentSignatureHeader(message)],
    decodePaymentSignatureHeader: [["value"], ({ value }) => x402.decodePaymentSignatureHeader(value)],
  },
  "pairing-x402-exact-evm.json": {
    SCHEME: constant(pairing.SCHEME),
    NETWORK_NAMESPACE: constant(pairing.NETWORK_NAMESPACE),
    ASSET_TRANSFER_METHOD: constant(pairing.ASSET_TRANSFER_METHOD),
    REQUIRED_EXTRA: constant([...pairing.REQUIRED_EXTRA]),
    domainFromRequirements: [["accepted"], ({ accepted }) => decimals(pairing.domainFromRequirements(accepted))],
    payloadFromSignedAct: [["signedAct", "accepted"], ({ signedAct, accepted }) => pairing.payloadFromSignedAct(toBytes(signedAct), accepted)],
    signedActFromPayload: [["payload", "accepted"], ({ payload, accepted }) => hex(pairing.signedActFromPayload(payload, accepted))],
  },
};


// The words that name a refusal. A refusal passes when the error's `code` is the word the vector names.
const REFUSALS = new Set([
  "wrong-type", "wrong-length", "bad-form", "out-of-range", "not-json", "inexact-number", "byte-order-mark",
  "duplicate-member", "high-s", "unrecoverable", "wrong-signer", "wrong-version", "already-placed", "disagree", "not-this-pairing",
]);

const files = readdirSync(VECTORS).filter((name) => name !== ".gitkeep" && !name.endsWith(".md"));
const covered = Object.fromEntries(Object.keys(UNITS).map((file) => [file, new Set()]));

for (const file of files) {
  test(file, async (t) => {
    assert.ok(file in FUNCTIONS, `${file} is not a vector file this runner knows`);
    const vectors = JSON.parse(readFileSync(join(VECTORS, file), "utf8"));
    assert.deepEqual(Object.keys(vectors).sort(), FILE_KEYS, `${file} has exactly ${FILE_KEYS.join(", ")}`);
    assert.ok(vectors.cases.length > 0, `${file} has cases`);
    for (const vector of vectors.cases) {
      await t.test(vector.name, async () => {
        const keys = Object.keys(vector).sort().join();
        assert.ok(keys === "function,input,name,output" || keys === "function,input,name,refusal", `case keys: ${keys}`);
        const entry = FUNCTIONS[file][vector.function];
        assert.ok(entry !== undefined, `no function ${vector.function} for ${file} in this runner`);
        const [parameters, call] = entry;
        assert.deepEqual(Object.keys(vector.input).sort(), [...parameters].sort(), "the input names the parameters");
        covered[file].add(vector.function);
        if ("output" in vector) {
          assert.deepStrictEqual(await call(vector.input), vector.output);
        } else {
          assert.ok(REFUSALS.has(vector.refusal), `no refusal word ${vector.refusal} in this runner`);
          await assert.rejects(async () => call(vector.input), (e) => {
            assert.equal(e.code, vector.refusal, `refused as ${e.code}, not ${vector.refusal}: ${e.name}: ${e.message}`);
            return true;
          });
        }
      });
    }
  });
}

test("every export of every unit has a vector, and every function in this runner is exported", () => {
  for (const [file, unit] of Object.entries(UNITS)) {
    const exported = Object.keys(unit).sort();
    assert.deepEqual(Object.keys(FUNCTIONS[file]).sort(), exported, file);
    assert.deepEqual([...covered[file]].sort(), exported, file);
  }
});
