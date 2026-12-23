// How a case of the vectors is written and read. What JSON has no form for is an object of one member: bytes as
// { "bytes": "<hex>" }, and a whole number that JSON may not hold as { "whole": "<decimal>" }.
import assert from "node:assert/strict";

const HEX = /^([0-9a-f]{2})*$/;
export function read(value) {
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
export function written(value) {
  if (value instanceof Uint8Array) return { bytes: Buffer.from(value).toString("hex") };
  if (typeof value === "bigint") return { whole: value.toString() };
  if (Array.isArray(value)) return value.map(written);
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(Object.entries(value).map(([key, each]) => [key, written(each)]));
}
