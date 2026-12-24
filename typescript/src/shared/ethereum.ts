// What the rails share that name an account by the last 20 bytes of its key's hash, as Ethereum does.
import { secp256k1 } from "@noble/curves/secp256k1";
import { keccak_256 } from "@noble/hashes/sha3";
import { fromHex, toHex } from "./bytes.js";
import { isWritten, string, uint } from "./members.js";
import { refused, shown } from "./refusal.js";

export type Hex = `0x${string}`;

export const hexOf = (bytes: Uint8Array): Hex => `0x${toHex(bytes)}`;
export const bytesOf = (hex: Hex): Uint8Array<ArrayBuffer> => fromHex(hex.slice(2));

/** Whole bytes as 0x-prefixed hex digits, given in lower case: so many of them, or one at the least. */
export function hexIn(value: unknown, path: string, length?: number): Hex {
  const text = string(value, path);
  if (
    !/^0x[0-9a-fA-F]+$/.test(text) ||
    text.length % 2 !== 0 ||
    (length !== undefined && text.length !== 2 + 2 * length)
  ) {
    throw refused("bad-form", `${path} is not ${length ?? "whole"} bytes of 0x-prefixed hex`);
  }
  return text.toLowerCase() as Hex;
}

/** An account's address, in lower case. */
export const address = (value: unknown, path: string): Hex => hexIn(value, path, 20);

/** The network's number in its CAIP-2 name, which has 32 digits at the most. */
const NETWORK = /^eip155:([1-9][0-9]{0,31})$/;
export const chainIn = (network: string): bigint | undefined =>
  isWritten(network, NETWORK) ? BigInt(network.slice(network.indexOf(":") + 1)) : undefined;
export const isNetwork = (name: string): boolean => chainIn(name) !== undefined;

/** The network's number as MPP's methods write it, which is a number of JSON: so one that JSON holds exactly. */
export function chainNumber(network: unknown): number {
  const chain = chainIn(string(network, "the network"));
  if (chain === undefined) {
    throw refused("not-this-pairing", `${shown(network)} is not a network of this pairing`);
  }
  return Number(uint(chain, 53, "the network's number"));
}

const SIGNATURE_LENGTH = 65;

/**
 * The account whose key made a signature over a digest: r, s, and v as 27 or 28. A signature in its second valid form,
 * with s in the upper half of the curve's order, is refused, and so is one that no key can have made.
 */
export function signerOf(digest: Uint8Array, signature: Hex): Hex {
  const bytes = bytesOf(hexIn(signature, "the signature", SIGNATURE_LENGTH));
  const v = bytes[SIGNATURE_LENGTH - 1];
  if (v !== 27 && v !== 28) {
    throw refused("bad-form", `the signature's v is ${v}, not 27 or 28`);
  }
  let read;
  let key: Uint8Array;
  try {
    read = secp256k1.Signature.fromCompact(bytes.subarray(0, SIGNATURE_LENGTH - 1)).addRecoveryBit(v - 27);
    key = read.recoverPublicKey(digest).toRawBytes(false);
  } catch (error) {
    throw refused("wrong-signer", "the signature is one that no key can have made", error);
  }
  if (read.hasHighS()) {
    throw refused("bad-form", "the signature is in its second form: its s is above half the curve's order");
  }
  return hexOf(keccak_256(key.subarray(1)).subarray(12));
}
