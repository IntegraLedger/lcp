// How a case of the vectors is written and read. What JSON has no form for is an object of one member: bytes as
// { "bytes": "<hex>" }, and a whole number that JSON may not hold as { "whole": "<decimal>" }. Nothing here belongs to one
// runtime.

const HEX = /^([0-9a-f]{2})*$/;
export function read(value) {
  if (Array.isArray(value)) return value.map(read);
  if (typeof value !== "object" || value === null) return value;
  const [[name, only] = [], ...more] = Object.entries(value);
  if (more.length === 0 && name === "bytes" && typeof only === "string") {
    if (!HEX.test(only)) throw new Error(`bytes are lowercase hex: ${only}`);
    return Uint8Array.from(only.match(/../g) ?? [], (pair) => parseInt(pair, 16));
  }
  if (more.length === 0 && name === "whole") return BigInt(only);
  return Object.fromEntries(Object.entries(value).map(([key, each]) => [key, read(each)]));
}
export function written(value) {
  if (value instanceof Uint8Array)
    return { bytes: Array.from(value, (byte) => byte.toString(16).padStart(2, "0")).join("") };
  if (typeof value === "bigint") return { whole: value.toString() };
  if (Array.isArray(value)) return value.map(written);
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(Object.entries(value).map(([key, each]) => [key, written(each)]));
}
