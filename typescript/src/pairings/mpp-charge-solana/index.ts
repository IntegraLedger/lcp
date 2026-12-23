// MPP's `charge` by the method `solana`: the buyer signs a transfer whose fee the seller's side pays.
import { decodeBase64, encodeBase64 } from "@integraledger/lcp-core";
import type { Credential } from "../../protocols/mpp/index.js";
import { PROGRAMS, hashInPlace } from "../../rails/solana/index.js";
import { object, string, uint } from "../../shared/members.js";
import { refused } from "../../shared/refusal.js";

/** The Payment method and intent this pairing joins. */
export const METHOD = "solana";
export const INTENT = "charge";

/** The type of a credential's payload that holds a transaction the buyer signed and the seller's side sends. */
export const PAYLOAD_TYPE = "transaction";

/** The networks by the word the method has for each, under their CAIP-2 names. */
export const NETWORKS: Readonly<Record<string, string>> = {
  "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp": "mainnet",
  "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1": "devnet",
};

/** What a charge asks for. */
export interface ChargeTerms {
  /** In the token's smallest unit. */
  amount: string;
  /** The token's mint. */
  currency: string;
  /** The account paid, and not its token account. */
  recipient: string;
  /** The network's CAIP-2 name. */
  network: string;
  /** The account that pays the fee. */
  feePayer: string;
  decimals: number;
}

/**
 * The request of a charge that carries H: as `externalId`, which a client of this method copies into the transaction's
 * memo, so that H is in what the buyer signs.
 */
export function requestFor(terms: ChargeTerms, h: Uint8Array): Record<string, unknown> {
  const { amount, currency, recipient, network, feePayer, decimals } = terms;
  const word = NETWORKS[network];
  if (word === undefined) {
    throw refused("not-this-pairing", `the method has no word for the network ${network}`);
  }
  const methodDetails = {
    decimals,
    feePayer: true,
    feePayerKey: feePayer,
    network: word,
    tokenProgram: PROGRAMS.token,
  };
  return { amount, currency, recipient, externalId: hashInPlace(h), methodDetails };
}

/** What a charge's request asks for. */
export function termsOf(request: Record<string, unknown>): ChargeTerms {
  const details = object(request["methodDetails"], "request.methodDetails");
  const word = string(details["network"], "request.methodDetails.network");
  const network = Object.keys(NETWORKS).find((name) => NETWORKS[name] === word);
  if (network === undefined) {
    throw refused("not-this-pairing", `request.methodDetails.network is ${word}, not a network of this pairing`);
  }
  return {
    amount: string(request["amount"], "request.amount"),
    currency: string(request["currency"], "request.currency"),
    recipient: string(request["recipient"], "request.recipient"),
    network,
    feePayer: string(details["feePayerKey"], "request.methodDetails.feePayerKey"),
    decimals: Number(uint(details["decimals"], 8, "request.methodDetails.decimals")),
  };
}

/** A credential's `payload` with a signed act in it. */
export function payloadFromSignedAct(signedAct: Uint8Array): { type: typeof PAYLOAD_TYPE; transaction: string } {
  return { type: PAYLOAD_TYPE, transaction: encodeBase64(signedAct) };
}

/** A signed act's bytes, from a credential's `payload`. */
export function signedActFromPayload(payload: Credential["payload"]): Uint8Array {
  const { type, transaction } = object(payload, "payload");
  if (type !== PAYLOAD_TYPE) {
    throw refused("not-this-pairing", `payload.type is ${String(type)}, not ${PAYLOAD_TYPE}`);
  }
  return decodeBase64(string(transaction, "payload.transaction"));
}
