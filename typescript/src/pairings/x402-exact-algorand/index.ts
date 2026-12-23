// x402's `exact` scheme on Algorand: the buyer signs a transfer that pays its own fee, or one of a group whose fee the
// seller's side pays.
import { decodeBase64, encodeBase64 } from "@integraledger/lcp-core";
import type { PaymentRequirements } from "../../protocols/x402/index.js";
import { decodeSignedAct, isNetwork } from "../../rails/algorand/index.js";
import { networkAccepted } from "../../shared/accepted.js";
import { joined, toHex } from "../../shared/bytes.js";
import { object, string } from "../../shared/members.js";
import { refused } from "../../shared/refusal.js";

/** The x402 scheme this pairing joins. */
export const SCHEME = "exact";

/**
 * The `extra` members the scheme has: the account that pays the ledger's fee for the buyer, where there is one. It has
 * none for the lease, so a client puts H there by itself.
 */
export function extraFor(feePayer?: string): { feePayer?: string } {
  return feePayer === undefined ? {} : { feePayer };
}

/** The network that accepted requirements name. Requirements of another scheme or of another rail are refused. */
export function networkOf(accepted: PaymentRequirements): string {
  return networkAccepted(accepted, SCHEME, isNetwork);
}

/** `PaymentPayload.payload`: each transaction of the group by itself, and which of them pays. */
export interface ExactAlgorandPayload {
  paymentGroup: string[];
  paymentIndex: number;
}

// A transaction that is not signed yet stands in the act as a map of one member, "txn", and in the payload by itself.
const UNSIGNED = Uint8Array.of(0x81, 0xa3, 0x74, 0x78, 0x6e);
// By its first bytes, a member of an act is a map whose first key is "sig", "sgnr" or "txn". No transaction has these.
const MEMBER = /^8[123]a(3736967|473676e72|374786e)/;

/** `PaymentPayload.payload` with a signed act in it. */
export function payloadFromSignedAct(signedAct: Uint8Array): ExactAlgorandPayload {
  const { place, feePayer } = decodeSignedAct(signedAct);
  if (feePayer === undefined) {
    return { paymentGroup: [encodeBase64(signedAct)], paymentIndex: place };
  }
  // What the fee's payer signs is two letters and then its transaction.
  const paying = feePayer.toSign.slice(2);
  const length = UNSIGNED.length + paying.length;
  const transfer = place === 0 ? signedAct.slice(0, -length) : signedAct.slice(length);
  const group = [encodeBase64(paying), encodeBase64(transfer)];
  return { paymentGroup: place === 0 ? group.reverse() : group, paymentIndex: place };
}

/** A signed act's bytes, from `PaymentPayload.payload`. */
export function signedActFromPayload(payload: unknown): Uint8Array {
  const { paymentGroup, paymentIndex } = object(payload, "payload");
  if (!Array.isArray(paymentGroup)) {
    throw refused("wrong-type", "payload.paymentGroup is not a list");
  }
  const bytes = joined(
    paymentGroup.map((each, i) => {
      const member = decodeBase64(string(each, `payload.paymentGroup[${i}]`));
      return MEMBER.test(toHex(member.subarray(0, 6))) ? member : joined([UNSIGNED, member]);
    }),
  );
  const { place } = decodeSignedAct(bytes);
  if (paymentIndex !== place) {
    throw refused("disagree", `payload.paymentIndex is ${String(paymentIndex)}, and the transfer stands at ${place}`);
  }
  return bytes;
}
