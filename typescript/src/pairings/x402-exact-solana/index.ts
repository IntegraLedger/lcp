// x402's `exact` scheme on Solana: the buyer signs a transfer whose fee the seller's side pays.
import { decodeBase64, encodeBase64 } from "@integraledger/lcp-core";
import type { PaymentRequirements } from "../../protocols/x402/index.js";
import { hashInPlace, isNetwork } from "../../rails/solana/index.js";
import { networkAccepted } from "../../shared/accepted.js";
import { object, string } from "../../shared/members.js";

/** The x402 scheme this pairing joins. */
export const SCHEME = "exact";

/**
 * The `extra` members the scheme needs for a payment that carries H: the account that pays the fee, and the memo a
 * client must put in the transaction. A client that follows x402 copies the memo as it stands, so H is in what the
 * buyer signs. No `transactionVersions` is given: x402 then has the client use version 0, the only one that is an act.
 */
export function extraFor(feePayer: string, h: Uint8Array): { feePayer: string; memo: string } {
  return { feePayer, memo: hashInPlace(h) };
}

/** The network that accepted requirements name. Requirements of another scheme or of another rail are refused. */
export function networkOf(accepted: PaymentRequirements): string {
  return networkAccepted(accepted, SCHEME, isNetwork);
}

/** `PaymentPayload.payload` with a signed act in it. */
export function payloadFromSignedAct(signedAct: Uint8Array): { transaction: string } {
  return { transaction: encodeBase64(signedAct) };
}

/** A signed act's bytes, from `PaymentPayload.payload`. */
export function signedActFromPayload(payload: unknown): Uint8Array {
  return decodeBase64(string(object(payload, "payload")["transaction"], "payload.transaction"));
}
