import { ed25519 } from "@noble/curves/ed25519";
import { sha512 } from "@noble/hashes/sha2";
import { joined, numberOf } from "./bytes.js";

/**
 * Whether an ed25519 signature is its key's by the letter of its equation, S·B = R + k·A, with neither point of small
 * order. Libraries let a signature differ from it by such a point. Ledgers that do not would refuse what the library
 * takes, and whoever pays the fee would pay for it.
 */
export function isExactlySigned(message: Uint8Array, publicKey: Uint8Array, signature: Uint8Array): boolean {
  try {
    if (!ed25519.verify(signature, message, publicKey, { zip215: false })) {
      return false;
    }
    const { ExtendedPoint: Point, CURVE } = ed25519;
    const [r, s] = [signature.subarray(0, 32), signature.subarray(32)];
    const [R, A] = [Point.fromHex(r), Point.fromHex(publicKey)];
    const k = numberOf(sha512(joined([r, publicKey, message]))) % CURVE.n;
    return !R.isSmallOrder() && Point.BASE.multiplyUnsafe(numberOf(s)).equals(R.add(A.multiplyUnsafe(k)));
  } catch {
    return false;
  }
}
