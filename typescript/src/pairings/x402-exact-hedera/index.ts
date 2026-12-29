// x402's `exact` scheme on Hedera, by its method `cryptoTransfer`: the buyer signs a transfer whose fee the seller's
// side pays.
import { decodeBase64, encodeBase64 } from "@integraledger/lcp-core";
import type { PaymentRequirements } from "../../protocols/x402/index.js";
import { networkAccepted } from "../../protocols/x402/accepted.js";
import { decodeSignedAct, isNetwork } from "../../rails/hedera/index.js";
import { object, string } from "../../shared/members.js";

/** The x402 scheme this pairing joins, by the asset transfer method that holds where none is named. */
export const SCHEME = "exact";
export const ASSET_TRANSFER_METHOD = "cryptoTransfer";

/**
 * The `extra` members the scheme needs: the account that pays the ledger's fee, which a client names in the act. It has
 * none for H, which a client must know to put in its place.
 */
export function extraFor(feePayer: string): { feePayer: string } {
  return { feePayer };
}

/** The network that accepted requirements name. Those of another scheme, another rail or another method are refused. */
export function networkOf(accepted: PaymentRequirements): string {
  return networkAccepted(accepted, SCHEME, isNetwork, [ASSET_TRANSFER_METHOD]);
}

/** `PaymentPayload.payload` with a signed act in it. */
export function payloadFromSignedAct(signedAct: Uint8Array): { transaction: string } {
  decodeSignedAct(signedAct);
  return { transaction: encodeBase64(signedAct) };
}

/** A signed act's bytes, from `PaymentPayload.payload`: the rail's own list of transactions, as it stands. */
export function signedActFromPayload(payload: unknown): Uint8Array<ArrayBuffer> {
  return decodeBase64(string(object(payload, "payload")["transaction"], "payload.transaction"));
}
