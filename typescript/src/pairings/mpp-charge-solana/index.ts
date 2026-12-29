// MPP's `charge` by the method `solana`: the buyer signs a transfer whose fee the seller's side pays.
import { decodeBase64, decodeBase64Url, encodeBase64, readHashBytes } from "@integraledger/lcp-core";
import type { Credential } from "../../protocols/mpp/index.js";
import { detailsOf, placeOfHash } from "../../protocols/mpp/charge.js";
import { PROGRAMS, decodeSignedAct, hashInPlace } from "../../rails/solana/index.js";
import { isNamed, object, string, uint } from "../../shared/members.js";
import { refused, shown } from "../../shared/refusal.js";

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
  object(terms, "the terms");
  const { amount, currency, recipient, network, feePayer, decimals } = terms;
  const word = isNamed(network, NETWORKS) ? NETWORKS[network] : undefined;
  if (word === undefined) {
    throw refused("not-this-pairing", `the method has no word for the network ${shown(network)}`);
  }
  const methodDetails = {
    decimals,
    feePayer: true,
    feePayerKey: feePayer,
    network: word,
    tokenProgram: PROGRAMS.token,
  };
  const request = { amount, currency, recipient, externalId: hashInPlace(h), methodDetails };
  termsOf(request);
  return request;
}

/**
 * What a charge's request asks for, and the H that a client of this method signs when it pays: that of `externalId`.
 * The challenge names an H too (`readChallenge`). A buyer sees that the two are one. A charge whose fee the buyer is to
 * pay, or whose token is of another program, is no act's. One that does not name the program is refused too: only the
 * ledger knows it then. One that names no network is for `mainnet`, as the method has it.
 */
export function termsOf(request: Record<string, unknown>): ChargeTerms & { hash: Uint8Array } {
  const details = detailsOf(request);
  const memo = placeOfHash(request["externalId"], "request.externalId");
  const { feePayer, tokenProgram, network: named = "mainnet" } = details;
  if (feePayer !== true || tokenProgram !== PROGRAMS.token) {
    throw refused(
      "not-this-pairing",
      "the request is of a fee that the buyer pays, or does not name the Token Program as its token's",
    );
  }
  const word = string(named, "request.methodDetails.network");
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
    hash: readHashBytes(decodeBase64Url(string(memo, "request.externalId"))),
  };
}

/** A credential's `payload` with a signed act in it. */
export function payloadFromSignedAct(signedAct: Uint8Array): { type: typeof PAYLOAD_TYPE; transaction: string } {
  decodeSignedAct(signedAct);
  return { type: PAYLOAD_TYPE, transaction: encodeBase64(signedAct) };
}

/** A signed act's bytes, from a credential's `payload`. */
export function signedActFromPayload(payload: Credential["payload"]): Uint8Array<ArrayBuffer> {
  const { type, transaction } = object(payload, "payload");
  if (type !== PAYLOAD_TYPE) {
    throw refused("not-this-pairing", `payload.type is ${shown(type)}, not ${PAYLOAD_TYPE}`);
  }
  return decodeBase64(string(transaction, "payload.transaction"));
}
