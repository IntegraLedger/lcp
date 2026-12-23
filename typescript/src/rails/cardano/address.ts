import { bech32 } from "@scure/base";
import { toHex } from "../../shared/bytes.js";
import { bytes, isNamed, string } from "../../shared/members.js";
import { refused } from "../../shared/refusal.js";

/** The networks of this rail by the names that x402 gives them, each with the number that its addresses carry. */
export const NETWORKS: Readonly<Record<string, 0 | 1>> = {
  "cardano:mainnet": 1,
  "cardano:preprod": 0,
  "cardano:preview": 0,
};

/** Whether this is the name of a network of this rail. */
export function isNetwork(name: string): boolean {
  return isNamed(name, NETWORKS);
}

const PREFIX = ["addr_test", "addr"] as const;
const KEY_HASH = 28;

/** An address of this rail: which network's it is, and what pays out of it, a key or a script, by its hash in hex. */
export interface Address {
  bytes: Uint8Array;
  network: 0 | 1;
  payment: { by: "key" | "script"; hash: string };
}

function parsed(bytes: Uint8Array): Address | undefined {
  const [first = 0xff] = bytes;
  const [kind, network] = [first >> 4, first & 15];
  // With a part for the stake: 0 to 3. With none: 6 and 7. Two more could be paid and are not read here: one that
  // points to a stake's place on the ledger, 4 and 5, which wallets do not make, and the form from before 2020, 8. The
  // others are no address to pay.
  const length = kind < 4 ? 1 + 2 * KEY_HASH : kind === 6 || kind === 7 ? 1 + KEY_HASH : undefined;
  if (bytes.length !== length || (network !== 0 && network !== 1)) return undefined;
  return {
    bytes,
    network,
    payment: { by: kind % 2 === 0 ? "key" : "script", hash: toHex(bytes.slice(1, 1 + KEY_HASH)) },
  };
}

/**
 * An address from the form it is written in. There is one form for each: anything else, such as capitals, is refused.
 */
export function readAddress(written: string): Address {
  string(written, "the address");
  let held: Uint8Array;
  try {
    held = bech32.fromWords(bech32.decode(written as `${string}1${string}`, false).words);
  } catch (error) {
    throw refused("bad-form", `${written} is not an address of this rail: one is written in Bech32`, error);
  }
  const address = parsed(held);
  if (address === undefined || bech32.encode(PREFIX[address.network], bech32.toWords(held), false) !== written) {
    throw refused("bad-form", `${written} is not an address of this rail that can be paid, in its one form`);
  }
  return address;
}

/** An address as it is written, from its bytes. */
export function writeAddress(address: Uint8Array): string {
  bytes(address, "the address");
  const read = parsed(address);
  if (read === undefined) {
    throw refused(
      "bad-form",
      `${toHex(address) || "nothing"} is not an address that is read here: a key's or a script's, with a stake's beside it or with none`,
    );
  }
  return bech32.encode(PREFIX[read.network], bech32.toWords(address), false);
}
