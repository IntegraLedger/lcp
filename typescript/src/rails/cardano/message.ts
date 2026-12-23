// A message that a wallet of this family signs beside any transaction (CIP-8, as CIP-30's `signData` gives it).
import { ed25519 } from "@noble/curves/ed25519.js";
import { blake2b } from "@noble/hashes/blake2.js";
import { sameBytes, toHex } from "../../shared/bytes.js";
import { bytes } from "../../shared/members.js";
import { readAddress } from "./address.js";
import { SIMPLE, membersOf, readCbor, readCborSequence, writeCbor, type Cbor } from "./cbor.js";

const [ALGORITHM, EDDSA, CURVE, ED25519, POINT] = [1n, -8n, -1n, 6n, -2n];
const [COSE_SIGN1, HASHED] = [18n, "hashed"];

function isNumber(members: Map<bigint | string, Cbor>, key: bigint, value: bigint): boolean {
  const held = members.get(key);
  return held?.kind === "integer" && held.value === value;
}

/**
 * Whether the key of an address signed a message, as this rail's wallets sign one (CIP-30's `signData`). `signature`
 * holds the two values that a wallet gives, one after the other: its `signature`, a COSE_Sign1, and its `key`, a
 * COSE_Key. No ledger is read: an address names the hash of its key. An address that a script holds has no key.
 */
export function isSignatureOver(message: Uint8Array, address: string, signature: Uint8Array): boolean {
  const { payment } = readAddress(address);
  bytes(message, "the message");
  bytes(signature, "the signature");
  let given: Cbor[];
  try {
    given = readCborSequence(signature);
  } catch {
    return false;
  }
  const [made, key] = given;
  const signed = made?.kind === "tag" && made.tag === COSE_SIGN1 ? made.item : made;
  if (
    payment.by !== "key" ||
    given.length !== 2 ||
    signed?.kind !== "array" ||
    signed.items.length !== 4 ||
    key?.kind !== "map"
  ) {
    return false;
  }
  const [head, beside, payload, over] = signed.items;
  if (head?.kind !== "bytes" || beside?.kind !== "map" || payload?.kind !== "bytes" || over?.kind !== "bytes") {
    return false;
  }
  try {
    const parts = membersOf(key, "the key");
    const point = parts.get(POINT);
    if (!isNumber(parts, ALGORITHM, 1n) || !isNumber(parts, CURVE, ED25519) || point?.kind !== "bytes") {
      return false;
    }
    const hashed = membersOf(beside, "the head").get(HASHED);
    const said = hashed?.kind === "simple" && hashed.value === SIMPLE.true ? blake2b(message, { dkLen: 28 }) : message;
    return (
      toHex(blake2b(point.value, { dkLen: 28 })) === payment.hash &&
      isNumber(membersOf(readCbor(head.value), "the signed head"), ALGORITHM, EDDSA) &&
      sameBytes(payload.value, said) &&
      ed25519.verify(over.value, writeCbor(["Signature1", head.value, new Uint8Array(), payload.value]), point.value, {
        zip215: false,
      })
    );
  } catch {
    return false;
  }
}
