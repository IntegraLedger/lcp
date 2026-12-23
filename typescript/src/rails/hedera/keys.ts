// The key of an account on this rail, and whether signatures satisfy it. An account's name does not give its key: the
// ledger holds it, and whoever asks here has read it there.
import { proto } from "@hiero-ledger/proto";
import { secp256k1 } from "@noble/curves/secp256k1";
import { keccak_256 } from "@noble/hashes/sha3";
import { sameBytes, toHex } from "../../shared/bytes.js";
import { isExactlySigned } from "../../shared/ed25519.js";
import { bytes, list, object } from "../../shared/members.js";
import { refused, shown } from "../../shared/refusal.js";

/** One signature, beside the whole public key that made it: 32 bytes for ed25519, and 33 for ECDSA over secp256k1. */
export interface Signature {
  kind: "ed25519" | "ecdsaSecp256k1";
  publicKey: Uint8Array;
  signature: Uint8Array;
}

/**
 * An account's key: one key; or a list, of which so many must sign; or an address, for an account that was opened by
 * sending to one and has signed nothing yet, whose key is the one the address is made from; or one that signs nothing,
 * such as a contract's.
 */
export type Key =
  | { kind: Signature["kind"]; publicKey: Uint8Array }
  | { kind: "address"; address: Uint8Array }
  | { kind: "list"; needed: number; keys: Key[] }
  | { kind: "none" };

/** What bytes hold in the ledger's own encoding of a type. */
export function fromWire<T>(type: { decode(bytes: Uint8Array): T }, bytes: Uint8Array, name: string): T {
  try {
    return type.decode(bytes);
  } catch (error) {
    throw refused("bad-form", `the bytes are not ${name}`, error);
  }
}

/** A key from the ledger's own encoding of it. */
export function readKey(bytes: Uint8Array): Key {
  return keyOf(fromWire(proto.Key, bytes, "a key"));
}

function keyOf(key: proto.Key.$Properties): Key {
  if (key.ed25519 != null) {
    return { kind: "ed25519", publicKey: new Uint8Array(key.ed25519) };
  }
  if (key.ECDSASecp256k1 != null) {
    return { kind: "ecdsaSecp256k1", publicKey: new Uint8Array(key.ECDSASecp256k1) };
  }
  const list = key.keyList ?? key.thresholdKey?.keys;
  if (list == null) {
    return { kind: "none" };
  }
  const keys = (list.keys ?? []).map(keyOf);
  // The ledger takes a threshold below one for one, and one above the number of keys for that number.
  const needed =
    key.thresholdKey == null ? keys.length : Math.max(1, Math.min(key.thresholdKey.threshold ?? 0, keys.length));
  return { kind: "list", needed, keys };
}

/**
 * Whether a signature is that of the key beside it over this message, as the ledger says it: no more and no less, since
 * whoever pays the fee pays for one that the ledger refuses. ECDSA signs the message's keccak-256, is 64 bytes, and may
 * have either of its two forms.
 */
export function isSignatureOver(message: Uint8Array, one: Signature): boolean {
  bytes(message, "the message");
  const { kind, publicKey, signature } = signatureIn(one);
  return kind === "ed25519"
    ? isExactlySigned(message, publicKey, signature)
    : secp256k1.verify(signature, keccak_256(message), publicKey, { lowS: false, prehash: false, format: "compact" });
}

// The address that is made from a public key: the last 20 bytes of the keccak-256 of its two numbers.
function addressOf(publicKey: Uint8Array): Uint8Array {
  return keccak_256(secp256k1.ProjectivePoint.fromHex(publicKey).toRawBytes(false).subarray(1)).subarray(12);
}

const listed = (keys: unknown): Key[] =>
  list(keys, "the key's keys").map((each) => object(each, "one of the keys") as Key);

// Whether a signature's public key is this one key.
function isOf(key: Key, { kind, publicKey }: Signature): boolean {
  if (key.kind === "address") {
    return kind === "ecdsaSecp256k1" && sameBytes(addressOf(publicKey), bytes(key.address, "the key's address"));
  }
  return key.kind === kind && sameBytes(bytes(key.publicKey, "the key's publicKey"), publicKey);
}

// Whether these signatures, each of them its key's, satisfy an account's key. A list of no keys is never satisfied.
function satisfied(key: Key, signatures: readonly Signature[]): boolean {
  if (key.kind === "list") {
    const keys = listed(key.keys);
    return keys.length > 0 && keys.filter((each) => satisfied(each, signatures)).length >= Math.max(1, key.needed);
  }
  return signatures.some((each) => isOf(key, each));
}

// Whether a signature's public key is one of an account's, at any depth.
function holds(key: Key, signature: Signature): boolean {
  return key.kind === "list" ? listed(key.keys).some((each) => holds(each, signature)) : isOf(key, signature);
}

/**
 * Whether an account's key signed this message with these signatures, and nobody else did. Of an act, ask it of every
 * body: each is signed by itself, and any can be sent.
 */
export function isSignedBy(key: Key, message: Uint8Array, signatures: readonly Signature[]): boolean {
  object(key, "the key");
  list(signatures, "the signatures");
  return signatures.every((each) => isSignatureOver(message, each) && holds(key, each)) && satisfied(key, signatures);
}

/** The signatures in a map of them in the ledger's own encoding, as a wallet of this rail gives it for a message. */
export function readSignatureMap(bytes: Uint8Array): Signature[] {
  return readSignatures(fromWire(proto.SignatureMap, bytes, "a map of signatures").sigPair);
}

/** The signatures of a map. Each must have its whole public key beside it, and no key may be there twice. */
export function readSignatures(pairs: proto.SignaturePair.$Properties[] | null | undefined): Signature[] {
  const signatures = (pairs ?? []).map((pair): Signature => {
    const publicKey = new Uint8Array(pair.pubKeyPrefix ?? []);
    if (pair.ed25519 != null && publicKey.length === 32) {
      return { kind: "ed25519", publicKey, signature: new Uint8Array(pair.ed25519) };
    }
    if (pair.ECDSASecp256k1 != null && publicKey.length === 33) {
      return { kind: "ecdsaSecp256k1", publicKey, signature: new Uint8Array(pair.ECDSASecp256k1) };
    }
    throw refused("bad-form", "a signature is neither ed25519 nor ECDSA over secp256k1 beside its whole public key");
  });
  if (new Set(signatures.map(({ publicKey }) => toHex(publicKey))).size !== signatures.length) {
    throw refused("bad-form", "two signatures are one key's");
  }
  return signatures;
}

export function writeSignatures(signatures: readonly Signature[]): proto.SignaturePair.$Properties[] {
  return list(signatures, "the signatures over a body").map((each) => {
    const { kind, publicKey, signature } = signatureIn(each);
    return { pubKeyPrefix: publicKey, [kind === "ed25519" ? "ed25519" : "ECDSASecp256k1"]: signature };
  });
}

function signatureIn(value: unknown): Signature {
  const { kind, publicKey, signature } = object(value, "a signature");
  if (kind !== "ed25519" && kind !== "ecdsaSecp256k1") {
    throw refused("wrong-type", `a signature is of the kind ${shown(kind)}, not ed25519 or ecdsaSecp256k1`);
  }
  return {
    kind,
    publicKey: bytes(publicKey, "a signature's publicKey"),
    signature: bytes(signature, "a signature's signature"),
  };
}
