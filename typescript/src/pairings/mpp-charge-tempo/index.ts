// MPP's `charge` by the method `tempo`, in pull mode: the buyer signs a transaction, and the seller's side sends it.
import { readHashHex, writeHashHex } from "@integraledger/lcp-core";
import { fromRlp, toRlp } from "viem";
import type { Credential } from "../../protocols/mpp/index.js";
import { chainNumber } from "../../protocols/mpp/chain-number.js";
import { detailsOf, placeOfHash } from "../../protocols/mpp/charge.js";
import { decodeSignedAct, type Hex } from "../../rails/tempo/index.js";
import { bytesOf, hexIn, hexOf } from "../../shared/ethereum.js";
import { isWritten, list, object, string, uint } from "../../shared/members.js";
import { refused, shown } from "../../shared/refusal.js";

/** The Payment method and intent this pairing joins. */
export const METHOD = "tempo";
export const INTENT = "charge";

/** The type of a credential's payload that holds a signed transaction. */
export const PAYLOAD_TYPE = "transaction";

/**
 * The method's one mode in which a request can set the memo: the buyer hands its transaction over, and sends nothing.
 */
const MODE = "pull";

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
  object(terms, "the terms");
  const { amount, currency, recipient, network, feePayer } = terms;
  if (typeof feePayer !== "boolean") {
    throw refused("wrong-type", "feePayer is not true or false");
  }
  const methodDetails = {
    chainId: chainNumber(network),
    ...(feePayer ? { feePayer } : {}),
    memo: writeHashHex(h),
    supportedModes: [MODE],
  };
  const request = { amount, currency, recipient, methodDetails };
  termsOf(request);
  return request;
}

/**
 * What a charge's request asks for, and the H that a client of this method signs when it pays: that of the memo. The
 * challenge names an H too (`readChallenge`). A buyer sees that the two are one.
 */
export function termsOf(request: Record<string, unknown>): ChargeTerms & { hash: Uint8Array } {
  const details = detailsOf(request);
  const memo = placeOfHash(details["memo"], "request.methodDetails.memo");
  const [mode, ...more] = list(details["supportedModes"], "request.methodDetails.supportedModes");
  if (mode !== MODE || more.length > 0) {
    throw refused("not-this-pairing", `request.methodDetails.supportedModes is not ${MODE} alone`);
  }
  const network = `eip155:${uint(details["chainId"], 53, "request.methodDetails.chainId")}`;
  chainNumber(network);
  return {
    amount: string(request["amount"], "request.amount"),
    currency: string(request["currency"], "request.currency"),
    recipient: string(request["recipient"], "request.recipient"),
    network,
    feePayer: details["feePayer"] === true,
    hash: readHashHex(string(memo, "request.methodDetails.memo")),
  };
}

/** A credential's `payload` with a signed act in it. */
export function payloadFromSignedAct(signedAct: Uint8Array): { type: typeof PAYLOAD_TYPE; signature: Hex } {
  decodeSignedAct(signedAct);
  return { type: PAYLOAD_TYPE, signature: hexOf(signedAct) };
}

/**
 * A signed act's bytes, from a credential's `payload`. A client may send a transaction that asks for a fee payer in the
 * form that the fee payer signs: under another first byte, and with the sender's address in the fee payer's place. Or it
 * may send the rail's own form, and behind it that address and a mark of six bytes. The address is dropped, for the
 * signature says whose the act is. It is given in the rail's own form, whichever was sent.
 */
export function signedActFromPayload(payload: Credential["payload"]): Uint8Array<ArrayBuffer> {
  const { type, signature, hash } = object(payload, "payload");
  if (type !== PAYLOAD_TYPE) {
    throw refused("not-this-pairing", `payload.type is ${shown(type)}, not ${PAYLOAD_TYPE}`);
  }
  if (hash !== undefined) {
    throw refused("bad-form", "payload holds a transaction, and a hash as if the buyer had sent it");
  }
  const bytes = bytesOf(asTheRailWrites(hexIn(signature, "payload.signature")));
  decodeSignedAct(bytes);
  return bytes;
}

const [FEE_PAYERS_FORM, FEE_PAYERS_PLACE] = ["0x78", 11];
const ADDRESS = /^0x[0-9a-f]{40}$/;
const RAILS_FORM = "0x76";
/** What the method's Go client writes behind the transaction: the sender's address, and this mark. */
const MARK = "feefeefeefee";
const BEHIND = 40 + MARK.length;

/** Whether a transaction's bytes are its first byte and one list behind it, in that list's one encoding. */
function isOneList(transaction: Hex): boolean {
  const list: Hex = `0x${transaction.slice(RAILS_FORM.length)}`;
  try {
    const fields = fromRlp(list, "hex");
    return typeof fields !== "string" && toRlp(fields) === list;
  } catch {
    return false;
  }
}

function asTheRailWrites(sent: Hex): Hex {
  const unmarked = sent.slice(0, -BEHIND) as Hex;
  if (sent.startsWith(RAILS_FORM) && sent.endsWith(MARK) && isOneList(unmarked)) {
    return unmarked;
  }
  if (!sent.startsWith(FEE_PAYERS_FORM)) {
    return sent;
  }
  let fields;
  try {
    fields = fromRlp(`0x${sent.slice(FEE_PAYERS_FORM.length)}`, "hex");
  } catch (error) {
    throw refused("bad-form", "payload.signature is not a transaction in the form that a fee payer signs", error);
  }
  if (typeof fields === "string" || !isWritten(fields[FEE_PAYERS_PLACE], ADDRESS)) {
    throw refused("bad-form", "payload.signature does not name its sender in the fee payer's place");
  }
  return `${RAILS_FORM}${toRlp(fields.map((field, at) => (at === FEE_PAYERS_PLACE ? "0x00" : field))).slice(2)}`;
}
