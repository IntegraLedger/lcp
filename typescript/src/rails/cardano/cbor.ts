// CBOR (RFC 8949) as this rail writes it. What is read keeps its own bytes, as a view of those it was read from, since
// the ledger hashes the bytes a signer wrote and not a form of them: to write them anew could change what was signed.
import { joined } from "../../shared/bytes.js";
import { refused } from "../../shared/refusal.js";

export type Cbor = { raw: Uint8Array } & (
  | { kind: "integer"; value: bigint }
  | { kind: "bytes"; value: Uint8Array }
  | { kind: "text"; value: string }
  | { kind: "array"; items: Cbor[] }
  | { kind: "map"; entries: [Cbor, Cbor][] }
  | { kind: "tag"; tag: bigint; item: Cbor }
  | { kind: "simple"; value: number }
);
/** The simple values this rail writes. */
export const SIMPLE = { false: 20, true: 21, null: 22 } as const;

const DEEPEST = 32;
const BREAK = 0xff;

/**
 * Whether an item gives its length first. A list or a map without one goes on to a mark of its end, and a string so
 * written stands in parts. The ledger reads that in some places and not in others.
 */
export const givesLength = ({ raw }: Cbor): boolean => ((raw[0] ?? 0) & 31) !== 31;

/** The items that the bytes hold, one after the other, and nothing left over. */
export function readCborSequence(bytes: Uint8Array): Cbor[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = 0;
  const need = (count: number): number => {
    if (count > bytes.length - at) {
      throw refused("bad-form", `the CBOR ends before its ${count} byte(s) at ${at}`);
    }
    at += count;
    return at - count;
  };
  // The number that stands beside an item's kind; undefined for a length that is not given.
  const argument = (info: number): bigint | undefined => {
    if (info < 24) return BigInt(info);
    if (info === 24) return BigInt(view.getUint8(need(1)));
    if (info === 25) return BigInt(view.getUint16(need(2)));
    if (info === 26) return BigInt(view.getUint32(need(4)));
    if (info === 27) return view.getBigUint64(need(8));
    if (info === 31) return undefined;
    throw refused("bad-form", `CBOR has no length written as ${info}`);
  };
  const ended = (): boolean => {
    if (at < bytes.length && bytes[at] === BREAK) {
      at += 1;
      return true;
    }
    return false;
  };
  const chunk = (length: bigint): Uint8Array => {
    // A length past the end is refused before it is made a number.
    const from = need(length > BigInt(bytes.length) ? bytes.length + 1 : Number(length));
    return bytes.slice(from, at);
  };
  // A string given whole, or its parts, each of its own kind.
  const string = (major: number, length: bigint | undefined): Uint8Array[] => {
    if (length !== undefined) return [chunk(length)];
    const parts: Uint8Array[] = [];
    while (!ended()) {
      const first = view.getUint8(need(1));
      const size = first >> 5 === major ? argument(first & 31) : undefined;
      if (size === undefined) throw refused("bad-form", "a string's part is not one of its kind");
      parts.push(chunk(size));
    }
    return parts;
  };
  const utf8 = (part: Uint8Array): string => {
    try {
      return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(part);
    } catch (error) {
      throw refused("bad-form", "a text, or a part of one, is not UTF-8", error);
    }
  };
  const many = <T>(length: bigint | undefined, one: () => T): T[] => {
    const all: T[] = [];
    while (length === undefined ? !ended() : BigInt(all.length) < length) all.push(one());
    return all;
  };
  const item = (depth: number): Cbor => {
    if (depth > DEEPEST) throw refused("bad-form", `the CBOR is more than ${DEEPEST} deep`);
    const from = at;
    const first = view.getUint8(need(1));
    const [major, info] = [first >> 5, first & 31];
    const raw = (): Uint8Array => bytes.subarray(from, at);
    if (major === 7) {
      if (info > 23) {
        throw refused("bad-form", "the CBOR holds a fraction, a simple value in two bytes, or an end of nothing");
      }
      return { kind: "simple", value: info, raw: raw() };
    }
    const n = argument(info);
    if (major === 2) {
      const value = joined(string(2, n));
      return { kind: "bytes", value, raw: raw() };
    }
    if (major === 3) {
      const value = string(3, n).map(utf8).join("");
      return { kind: "text", value, raw: raw() };
    }
    if (major === 4) {
      const items = many(n, () => item(depth + 1));
      return { kind: "array", items, raw: raw() };
    }
    if (major === 5) {
      const entries = many(n, (): [Cbor, Cbor] => [item(depth + 1), item(depth + 1)]);
      return { kind: "map", entries, raw: raw() };
    }
    if (n === undefined) throw refused("bad-form", "a number has no value");
    if (major === 6) {
      const tagged = item(depth + 1);
      return { kind: "tag", tag: n, item: tagged, raw: raw() };
    }
    return { kind: "integer", value: major === 0 ? n : -1n - n, raw: raw() };
  };
  const items: Cbor[] = [];
  while (at < bytes.length) items.push(item(0));
  return items;
}

/** The one item that the bytes hold. */
export function readCbor(bytes: Uint8Array): Cbor {
  const [one, ...more] = readCborSequence(bytes);
  if (one === undefined || more.length > 0) {
    throw refused("bad-form", `the bytes hold ${more.length + (one === undefined ? 0 : 1)} CBOR items, not one`);
  }
  return one;
}

/**
 * A map's members by their keys, a whole number or a text each. Two of one key are refused: readers differ on which of
 * them counts.
 */
export function membersOf(map: Cbor, what: string): Map<bigint | string, Cbor> {
  if (map.kind !== "map") {
    throw refused("not-this-act", `${what} is not a map`);
  }
  const members = new Map<bigint | string, Cbor>();
  for (const [key, value] of map.entries) {
    if (key.kind !== "integer" && key.kind !== "text") {
      throw refused("not-this-act", `${what} has a key that is neither a number nor a text`);
    }
    if (members.has(key.value)) {
      throw refused("not-this-act", `${what} has two members ${key.value}`);
    }
    members.set(key.value, value);
  }
  return members;
}

/** A value to be written: `raw` is CBOR already, and stands as it is. */
export type Writable =
  | bigint
  | boolean
  | string
  | Uint8Array
  | readonly Writable[]
  | ReadonlyMap<Writable, Writable>
  | { tag: bigint; item: Writable }
  | { raw: Uint8Array };

/** A value as CBOR, each number and each length in as few bytes as hold it. A number has 64 bits at the most. */
export function writeCbor(value: Writable): Uint8Array {
  const headed = (major: number, count: bigint, body: Uint8Array[] = []): Uint8Array => {
    const [info, length] =
      count < 24n
        ? [Number(count), 0]
        : count < 1n << 8n
          ? [24, 1]
          : count < 1n << 16n
            ? [25, 2]
            : count < 1n << 32n
              ? [26, 4]
              : [27, 8];
    const number = Array.from({ length }, (_, i) => Number((count >> BigInt(8 * (length - 1 - i))) & 0xffn));
    return joined([Uint8Array.of((major << 5) | info, ...number), ...body]);
  };
  if (typeof value === "bigint") return headed(0, value);
  if (typeof value === "boolean") return headed(7, BigInt(value ? SIMPLE.true : SIMPLE.false));
  if (typeof value === "string") {
    const bytes = new TextEncoder().encode(value);
    return headed(3, BigInt(bytes.length), [bytes]);
  }
  if (value instanceof Uint8Array) return headed(2, BigInt(value.length), [value]);
  if (value instanceof Map) {
    return headed(5, BigInt(value.size), [...value].flat().map(writeCbor));
  }
  if ("raw" in value) return value.raw;
  if ("tag" in value) return headed(6, value.tag, [writeCbor(value.item)]);
  const items = value as readonly Writable[];
  return headed(4, BigInt(items.length), items.map(writeCbor));
}
