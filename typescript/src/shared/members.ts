// The members of a message, each held to its type. `path` says which one a refusal is about.
import { refused } from "./refusal.js";

export function object(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw refused("wrong-type", `${path} is not an object`);
  }
  return value as Record<string, unknown>;
}

export function string(value: unknown, path: string): string {
  if (typeof value !== "string") {
    throw refused("wrong-type", `${path} is not a string`);
  }
  return value;
}

/** A whole number written in decimal digits, in its one form. */
export function decimal(value: unknown, path: string): bigint {
  const text = string(value, path);
  if (!/^(0|[1-9][0-9]*)$/.test(text)) {
    throw refused("bad-form", `${path} is not a whole number in decimal digits: ${text}`);
  }
  return BigInt(text);
}

/** A whole number that so many bits hold, with no sign. */
export function uint(value: unknown, bits: number, path: string): bigint {
  if (typeof value !== "bigint" && !Number.isSafeInteger(value)) {
    throw refused("wrong-type", `${path} is not a whole number`);
  }
  const number = BigInt(value as bigint | number);
  if (number < 0n || number >= 1n << BigInt(bits)) {
    throw refused("out-of-range", `${path} is ${number}, which ${bits} bits do not hold`);
  }
  return number;
}
