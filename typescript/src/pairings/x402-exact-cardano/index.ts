// x402's `exact` scheme on Cardano, by its way of transfer to an address: the buyer makes the whole transaction and
// pays its fee.
import { decodeBase64, encodeBase64 } from "@integraledger/lcp-core";
import type { PaymentRequirements } from "../../protocols/x402/index.js";
import { decodeSignedAct, isNetwork } from "../../rails/cardano/index.js";
import { networkAccepted } from "../../shared/accepted.js";
import { object, string } from "../../shared/members.js";
import { refused } from "../../shared/refusal.js";

/**
 * The x402 scheme this pairing joins, by the way of transfer that it has where none is named. The two others pay a
 * contract.
 */
export const SCHEME = "exact";
export const ASSET_TRANSFER_METHOD = "default";

/**
 * The least number of newer blocks that the scheme lets a seller ask for in `extra.confirmationPolicy`, and the most.
 */
export const CONFIRMATIONS = { least: 0, most: 20 } as const;

/**
 * The `extra` members the scheme needs: that the buyer pays the fee. It has none for H, which a client must know to put
 * in its place.
 */
export function extraFor(): { areFeesSponsored: false } {
  return { areFeesSponsored: false };
}

/**
 * The network that accepted requirements name. Requirements of another scheme, another rail or another way of transfer
 * are refused.
 */
export function networkOf(accepted: PaymentRequirements): string {
  return networkAccepted(accepted, SCHEME, isNetwork, [ASSET_TRANSFER_METHOD]);
}

/**
 * `PaymentPayload.payload` with a signed act in it. Beside the transaction the scheme wants the name of one thing it
 * spends.
 */
export function payloadFromSignedAct(signedAct: Uint8Array): { transaction: string; nonce: string } {
  const [nonce] = decodeSignedAct(signedAct).inputs as [string, ...string[]];
  return { transaction: encodeBase64(signedAct), nonce };
}

/** A signed act's bytes, from `PaymentPayload.payload`: the buyer's whole transaction, as it is to be sent. */
export function signedActFromPayload(payload: unknown): Uint8Array {
  const members = object(payload, "payload");
  const bytes = decodeBase64(string(members["transaction"], "payload.transaction"));
  const nonce = string(members["nonce"], "payload.nonce");
  if (!decodeSignedAct(bytes).inputs.includes(nonce.toLowerCase())) {
    throw refused("not-this-pairing", `payload.nonce ${nonce} is not one of the transaction's inputs`);
  }
  return bytes;
}
