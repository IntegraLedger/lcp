// The members of a message, each held to its type. `path` says which one a refusal is about.
import { refused, shown } from "./refusal.js";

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

/** A list, of which each item is the reader's to look at. A place with nothing in it is one that holds `undefined`. */
export function list(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) {
    throw refused("wrong-type", `${path} is not a list`);
  }
  return Array.from(value as unknown[]);
}

/** Refuses a list of other accounts that a payment is split between. An empty one splits nothing. */
export function onePayee(splits: unknown, path: string): void {
  if (splits !== undefined && list(splits, path).length > 0) {
    throw refused("not-this-pairing", `${path} names other accounts to be paid`);
  }
}

/** Bytes, and so many of them where that is known. */
export function bytes(value: unknown, path: string, length?: number): Uint8Array {
  if (!(value instanceof Uint8Array)) {
    throw refused("wrong-type", `${path} is not bytes`);
  }
  if (length !== undefined && value.length !== length) {
    throw refused("bad-form", `${path} is ${value.length} bytes, not ${length}`);
  }
  return value;
}

/** Whether a value is a text of this form. Any other value is none. */
export const isWritten = (value: unknown, form: RegExp): boolean => typeof value === "string" && form.test(value);

/** Whether a value is one of the names in a table. */
export const isNamed = (value: unknown, table: object): boolean =>
  typeof value === "string" && Object.hasOwn(table, value);

/** Text that UTF-8 can hold. Half of a pair of surrogates would be written as another letter, without a word. */
export function unicode(value: unknown, path: string): string {
  const text = string(value, path);
  if (!text.isWellFormed()) {
    throw refused("bad-form", `${path} holds half a pair of surrogates, which is no letter`);
  }
  return text;
}

// As many digits as the largest number of 256 bits has. No field of any rail holds more.
const MOST_DIGITS = 78;

/** A whole number written in decimal digits, in its one form. */
export function decimal(value: unknown, path: string): bigint {
  const text = string(value, path);
  if (!/^(0|[1-9][0-9]*)$/.test(text)) {
    throw refused("bad-form", `${path} is not a whole number in decimal digits: ${shown(text)}`);
  }
  if (text.length > MOST_DIGITS) {
    throw refused("out-of-range", `${path} has ${text.length} digits, and no field holds more than ${MOST_DIGITS}`);
  }
  return BigInt(text);
}

function within(value: unknown, least: bigint, end: bigint, path: string): bigint {
  if (typeof value !== "bigint" && !Number.isSafeInteger(value)) {
    throw refused("wrong-type", `${path} is not a whole number`);
  }
  const number = BigInt(value as bigint | number);
  if (number < least || number >= end) {
    throw refused("out-of-range", `${path} is ${number}, which its field does not hold`);
  }
  return number;
}

/** A whole number that so many bits hold, with no sign. */
export const uint = (value: unknown, bits: number, path: string): bigint => within(value, 0n, 1n << BigInt(bits), path);

/** A whole number that so many bits hold, one of them for its sign. */
export const int = (value: unknown, bits: number, path: string): bigint =>
  within(value, -1n << BigInt(bits - 1), 1n << BigInt(bits - 1), path);
