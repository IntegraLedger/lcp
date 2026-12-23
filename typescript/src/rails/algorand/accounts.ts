// The accounts and the networks of this rail, as they are written, and whether a signature is an account's.
import { ed25519 } from "@noble/curves/ed25519";
import { sha512_256 } from "@noble/hashes/sha2";
import { base32nopad } from "@scure/base";
import { encodeBase64Url } from "@integraledger/lcp-core";
import { joined } from "../../shared/bytes.js";
import { bytes, isWritten, string } from "../../shared/members.js";
import { refused } from "../../shared/refusal.js";

const KEY = 32;
const CHECK = 4;

/** The address of an account: its 32 bytes, which are its key, and the last four of their hash, in base32. */
export function addressOf(publicKey: Uint8Array): string {
  bytes(publicKey, "the key", KEY);
  return base32nopad.encode(joined([publicKey, sha512_256(publicKey).subarray(-CHECK)]));
}

/** The 32 bytes of an address, which has one written form. */
export function accountIn(address: unknown, path: string): Uint8Array {
  const written = string(address, path);
  let decoded: Uint8Array | undefined;
  try {
    decoded = base32nopad.decode(written);
  } catch {
    // It is not base32.
  }
  if (decoded?.length !== KEY + CHECK || addressOf(decoded.subarray(0, KEY)) !== written) {
    throw refused(
      "bad-form",
      `${path} is not an address: 32 bytes and their check, in 58 letters and digits: ${written}`,
    );
  }
  return decoded.slice(0, KEY);
}

/** Whether this is an account's address. */
export function isAddress(written: string): boolean {
  try {
    return accountIn(written, "the address").length === KEY;
  } catch {
    return false;
  }
}

const REFERENCE = 32;

/** The CAIP-2 name of a network, whose reference is the start of its first block's hash in base64url. */
export function networkOf(genesisHash: Uint8Array): string {
  return `algorand:${encodeBase64Url(genesisHash).slice(0, REFERENCE)}`;
}

/** Whether this is the CAIP-2 name of a network of this rail. */
export function isNetwork(name: string): boolean {
  return isWritten(name, /^algorand:[A-Za-z0-9_-]{32}$/);
}

/**
 * Whether a signature is by the key that an address is made of, as this ledger says it: S is below the order, neither
 * the key nor R is written in a second form, the key is not of small order, and the equation holds when both its sides
 * are multiplied by eight.
 */
export function isSignatureOver(message: Uint8Array, address: string, signature: Uint8Array): boolean {
  bytes(message, "the message");
  bytes(signature, "the signature");
  try {
    return ed25519.verify(signature, message, accountIn(address, "the address"), { zip215: false });
  } catch {
    return false;
  }
}
