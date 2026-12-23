// The accounts of this rail, their keys, and whether a signature is a key's.
import { ed25519 } from "@noble/curves/ed25519";
import { secp256k1 } from "@noble/curves/secp256k1";
import { ripemd160 } from "@noble/hashes/legacy";
import { sha256, sha512 } from "@noble/hashes/sha2";
import { encodeAccountID, isValidClassicAddress } from "ripple-address-codec";
import { joined, numberOf, sameBytes } from "../../shared/bytes.js";
import { bytes, string } from "../../shared/members.js";
import { refused } from "../../shared/refusal.js";

const NETWORKS = ["xrpl:0", "xrpl:1", "xrpl:2"];

/**
 * Whether this is the CAIP-2 name of a network of this rail: the main network, the test network or the one for
 * developers.
 */
export function isNetwork(name: string): boolean {
  return NETWORKS.includes(name);
}

/**
 * An account's address, in the one form that says nothing beside the account. The form that holds a tag too is refused.
 */
export function account(value: unknown, name: string): string {
  const written = string(value, name);
  if (!isValidClassicAddress(written)) {
    throw refused("bad-form", `${name} is not an account of this rail by its classic address: ${written}`);
  }
  return written;
}

/**
 * The address that a public key makes. An account is opened at the address of its first key and keeps it. It may let a
 * second key sign for it, and may bar the first. The ledger names the second by its own address, so this is what to
 * look for there where an act is signed by another key than the account's first.
 */
export function addressOf(publicKey: Uint8Array): string {
  return encodeAccountID(ripemd160(sha256(bytes(publicKey, "the key"))));
}

/** The length of a public key as this ledger writes it: a byte that says its kind, and 32 more. */
export const KEY_LENGTH = 33;
const ED25519 = 0xed;

/**
 * Whether a signature is this key's over these bytes, as this ledger says it, no more and no less: whoever is told that
 * an act is signed is told that the ledger would take it.
 */
export function isSignatureOver(message: Uint8Array, publicKey: Uint8Array, signature: Uint8Array): boolean {
  bytes(message, "the message");
  bytes(signature, "the signature");
  if (bytes(publicKey, "the key").length !== KEY_LENGTH) {
    return false;
  }
  try {
    return publicKey[0] === ED25519
      ? isEd25519(message, publicKey.subarray(1), signature)
      : isSecp256k1(message, publicKey, signature);
  } catch {
    return false;
  }
}

// Libraries let R differ by a point of small order from what the equation gives. The ledger compares the bytes: R is
// what S and the key make of it. A key that is itself of small order signs anything, and the ledger is closing that; no
// wallet makes one.
function isEd25519(message: Uint8Array, key: Uint8Array, signature: Uint8Array): boolean {
  const { ExtendedPoint: Point, CURVE } = ed25519;
  const [r, s] = [signature.subarray(0, 32), numberOf(signature.subarray(32))];
  const A = Point.fromHex(key);
  if (signature.length !== 64 || s >= CURVE.n || A.isSmallOrder()) {
    return false;
  }
  const k = numberOf(sha512(joined([r, key, message]))) % CURVE.n;
  return sameBytes(Point.BASE.multiplyUnsafe(s).add(A.negate().multiplyUnsafe(k)).toRawBytes(), r);
}

// One signature has one form: DER as short as it can be, and the lower of the two values S can have. What is signed is
// the first half of a SHA-512.
function isSecp256k1(message: Uint8Array, publicKey: Uint8Array, signature: Uint8Array): boolean {
  const read = secp256k1.Signature.fromDER(signature);
  return (
    sameBytes(read.toDERRawBytes(), signature) &&
    secp256k1.verify(read, sha512(message).slice(0, 32), publicKey, { lowS: true, prehash: false })
  );
}
