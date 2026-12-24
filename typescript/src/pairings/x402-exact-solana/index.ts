// x402's `exact` scheme on Solana: the buyer signs a transfer whose fee the seller's side pays.
import { decodeBase64, encodeBase64, readHashHex } from "@integraledger/lcp-core";
import { PLACES, type PaymentRequirements } from "../../protocols/x402/index.js";
import { decodeSignedAct, hashInPlace, isNetwork } from "../../rails/solana/index.js";
import { networkAccepted } from "../../shared/accepted.js";
import { list, object, string } from "../../shared/members.js";
import { refused } from "../../shared/refusal.js";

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

/**
 * The network that accepted requirements name. Requirements of another scheme or of another rail are refused. So are
 * those that name an H and have a client sign something else: the memo is what it signs. And so are those that split the
 * amount between several accounts, for an act pays one, and those that take no transaction of version 0.
 */
export function networkOf(accepted: PaymentRequirements): string {
  const network = networkAccepted(accepted, SCHEME, isNetwork);
  const { memo, [PLACES.extra.hash]: hash, splits, transactionVersions: versions } = accepted.extra ?? {};
  if (splits !== undefined) {
    throw refused("not-this-pairing", "accepted.extra.splits names other accounts to be paid");
  }
  if (versions !== undefined && !list(versions, "accepted.extra.transactionVersions").includes(0)) {
    throw refused("not-this-pairing", "accepted.extra.transactionVersions has no 0");
  }
  if (hash !== undefined && memo !== hashInPlace(readHashHex(string(hash, `accepted.extra.${PLACES.extra.hash}`)))) {
    throw refused("disagree", `accepted.extra.memo is not the H in accepted.extra.${PLACES.extra.hash}`);
  }
  return network;
}

/** `PaymentPayload.payload` with a signed act in it. */
export function payloadFromSignedAct(signedAct: Uint8Array): { transaction: string } {
  decodeSignedAct(signedAct);
  return { transaction: encodeBase64(signedAct) };
}

/** A signed act's bytes, from `PaymentPayload.payload`. */
export function signedActFromPayload(payload: unknown): Uint8Array<ArrayBuffer> {
  return decodeBase64(string(object(payload, "payload")["transaction"], "payload.transaction"));
}
