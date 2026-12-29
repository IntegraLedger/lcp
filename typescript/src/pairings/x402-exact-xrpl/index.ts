// x402's `exact` scheme on the XRP Ledger: the buyer makes the whole Payment and pays its fee.
import { decodeSignedAct, isNetwork, type Amount } from "../../rails/xrpl/index.js";
import type { PaymentRequirements } from "../../protocols/x402/index.js";
import { networkAccepted } from "../../protocols/x402/accepted.js";
import { fromHex, toHex } from "../../shared/bytes.js";
import { object, string } from "../../shared/members.js";
import { refused } from "../../shared/refusal.js";

/** The x402 scheme this pairing joins. */
export const SCHEME = "exact";

/**
 * The ways of transfer that the scheme has here, which are how an act is numbered: by its account's next number, also
 * where none is named, or by a ticket.
 */
export const ASSET_TRANSFER_METHODS = ["sequence", "ticketSequence"] as const;

/** What a seller adds to a requirement of this scheme. */
export interface Extra {
  /**
   * The account that issues the currency whose code is `asset`. The ledger's own coin is the asset `XRP`, in drops, and
   * has none.
   */
  issuer?: string;
  destinationTag?: number;
  assetTransferMethod?: (typeof ASSET_TRANSFER_METHODS)[number];
}

/**
 * The `extra` members the scheme needs: that the buyer pays the fee, and what the seller adds. It has none for H, which
 * a client must know to put in its place. The scheme's own `invoiceId` is not that: a client writes its SHA-256 there,
 * so it could only be the ATR's whole text, which is its two parties' alone.
 */
export function extraFor(more: Extra): Extra & { areFeesSponsored: false } {
  return { areFeesSponsored: false, ...more };
}

/**
 * The network that accepted requirements name. Requirements of another scheme, another rail or another way of transfer
 * are refused.
 */
export function networkOf(accepted: PaymentRequirements): string {
  return networkAccepted(accepted, SCHEME, isNetwork, ASSET_TRANSFER_METHODS);
}

/**
 * The amount that accepted requirements ask for, as an act of this rail has it. Where it is of a currency that an
 * account issues, the scheme wants the act's `sendMax` too, in the same currency, and where it is XRP none.
 */
export function amountOf(accepted: PaymentRequirements): Amount {
  object(accepted, "accepted");
  const [asset, amount] = [string(accepted.asset, "accepted.asset"), string(accepted.amount, "accepted.amount")];
  return asset === "XRP"
    ? amount
    : { currency: asset, issuer: string(accepted.extra?.["issuer"], "accepted.extra.issuer"), value: amount };
}

/** `PaymentPayload.payload` with a signed act in it. */
export function payloadFromSignedAct(signedAct: Uint8Array): { signedTxBlob: string } {
  decodeSignedAct(signedAct);
  return { signedTxBlob: toHex(signedAct).toUpperCase() };
}

/** A signed act's bytes, from `PaymentPayload.payload`: the buyer's whole transaction, as it is to be sent. */
export function signedActFromPayload(payload: unknown): Uint8Array<ArrayBuffer> {
  const digits = string(object(payload, "payload")["signedTxBlob"], "payload.signedTxBlob");
  if (!/^[0-9a-f]+$/i.test(digits) || digits.length % 2 !== 0) {
    throw refused("bad-form", "payload.signedTxBlob is not a string of hexadecimal digits, two for each byte");
  }
  return fromHex(digits);
}
