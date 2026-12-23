// MPP's `charge` by the method `tempo`, in pull mode: the buyer signs a transaction, and the seller's side sends it.
import { writeHashHex } from "@integraledger/lcp-core";
import { fromRlp, toRlp } from "viem";
import type { Credential } from "../../protocols/mpp/index.js";
import { decodeSignedAct, isNetwork, type Hex } from "../../rails/tempo/index.js";
import { bytesOf, hexIn, hexOf } from "../../shared/ethereum.js";
import { object, string, uint } from "../../shared/members.js";
import { refused } from "../../shared/refusal.js";

/** The Payment method and intent this pairing joins. */
export const METHOD = "tempo";
export const INTENT = "charge";

/** The type of a credential's payload that holds a signed transaction. */
export const PAYLOAD_TYPE = "transaction";

/**
 * The method's one mode in which a request can set the memo: the buyer hands its transaction over, and sends nothing.
 */
const MODES = ["pull"];

/** What a charge asks for. */
export interface ChargeTerms {
  /** In the token's smallest unit. */
  amount: string;
  /** The token's contract. */
  currency: string;
  /** The account paid. */
  recipient: string;
  /** The network's CAIP-2 name. */
  network: string;
  /** Whether the seller's side pays the fee: the buyer then signs a transaction that asks for a fee payer. */
  feePayer: boolean;
}

/** The request of a charge that carries H, as the memo that a client of this method puts in its transfer. */
export function requestFor(terms: ChargeTerms, h: Uint8Array): Record<string, unknown> {
  const { amount, currency, recipient, network, feePayer } = terms;
  if (!isNetwork(string(network, "the network"))) {
    throw refused("not-this-pairing", `${network} is not a network of this pairing`);
  }
  const chainId = Number(network.slice(network.indexOf(":") + 1));
  const methodDetails = {
    chainId,
    ...(feePayer ? { feePayer } : {}),
    memo: writeHashHex(h),
    supportedModes: [...MODES],
  };
  return { amount, currency, recipient, methodDetails };
}

/** What a charge's request asks for. */
export function termsOf(request: Record<string, unknown>): ChargeTerms {
  const details = object(request["methodDetails"], "request.methodDetails");
  const network = `eip155:${uint(details["chainId"], 53, "request.methodDetails.chainId")}`;
  if (!isNetwork(network)) {
    throw refused("not-this-pairing", `${network} is not a network of this pairing`);
  }
  return {
    amount: string(request["amount"], "request.amount"),
    currency: string(request["currency"], "request.currency"),
    recipient: string(request["recipient"], "request.recipient"),
    network,
    feePayer: details["feePayer"] === true,
  };
}

/** A credential's `payload` with a signed act in it. */
export function payloadFromSignedAct(signedAct: Uint8Array): { type: typeof PAYLOAD_TYPE; signature: Hex } {
  decodeSignedAct(signedAct);
  return { type: PAYLOAD_TYPE, signature: hexOf(signedAct) };
}

/**
 * A signed act's bytes, from a credential's `payload`. A client may send a transaction that asks for a fee payer in the
 * form that the fee payer signs: under another first byte, and with the sender's address in the fee payer's place. It
 * is given in the rail's own form, whichever was sent.
 */
export function signedActFromPayload(payload: Credential["payload"]): Uint8Array {
  const { type, signature, hash } = object(payload, "payload");
  if (type !== PAYLOAD_TYPE) {
    throw refused("not-this-pairing", `payload.type is ${String(type)}, not ${PAYLOAD_TYPE}`);
  }
  if (hash !== undefined) {
    throw refused("bad-form", "payload holds a transaction, and a hash as if the buyer had sent it");
  }
  const bytes = bytesOf(asTheRailWrites(hexIn(signature, "payload.signature")));
  decodeSignedAct(bytes);
  return bytes;
}

const [FEE_PAYERS_FORM, FEE_PAYERS_PLACE] = ["0x78", 11];

function asTheRailWrites(sent: Hex): Hex {
  if (!sent.startsWith(FEE_PAYERS_FORM)) {
    return sent;
  }
  let fields;
  try {
    fields = fromRlp(`0x${sent.slice(FEE_PAYERS_FORM.length)}`, "hex");
  } catch (error) {
    throw refused("bad-form", "payload.signature is not a transaction in the form that a fee payer signs", error);
  }
  if (typeof fields === "string" || typeof fields[FEE_PAYERS_PLACE] !== "string") {
    throw refused("bad-form", "payload.signature does not name its sender in the fee payer's place");
  }
  return `0x76${toRlp(fields.map((field, at) => (at === FEE_PAYERS_PLACE ? "0x00" : field))).slice(2)}`;
}
