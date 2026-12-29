// MPP's `charge` by the method `evm`, paid with an EIP-3009 authorization. A client of this method makes the
// authorization's nonce from the challenge's id and realm: so those two are made from H, and the nonce stands for it.
import { encodeBase64Url, hashesEqual, readHashHex, writeHashBytes, writeHashHex } from "@integraledger/lcp-core";
import { keccak256 } from "viem";
import type { Credential } from "../../protocols/mpp/index.js";
import { chainNumber } from "../../protocols/mpp/chain-number.js";
import { detailsOf } from "../../protocols/mpp/charge.js";
import {
  decodeSignedAct,
  encodeSignedAct,
  hashInPlace,
  readSignedAct,
  type Domain,
  type ReadSignedAct,
  type SignedAct,
} from "../../rails/evm/index.js";
import { address } from "../../shared/ethereum.js";
import { decimal, list, object, string, uint } from "../../shared/members.js";
import { refused, shown } from "../../shared/refusal.js";

/** The Payment method and intent this pairing joins. */
export const METHOD = "evm";
export const INTENT = "charge";

/** The type of a credential's payload that holds an EIP-3009 authorization. The method's other types carry no H. */
export const PAYLOAD_TYPE = "authorization";

/**
 * What an act is for: a charge, which proves the agreement by carrying H, or the agreement alone, for nothing, where the
 * sale is then paid in a way that carries no H. A token takes a nonce of one payer's once. So one payer's charges for
 * one H in one token are taken once between them, whatever they ask for, and an agreement that has landed does not use
 * that up. Another payer, another token and another network each have a nonce of their own.
 */
export const ROLES = ["charge", "agreement"] as const;
export type Role = (typeof ROLES)[number];

const REALM_PREFIX = "lcp:sha256:";

/**
 * The id and the realm of a challenge, made from H, from what the act is for, and from the network and the token that
 * it stands on. Whoever holds the ATR and sees the act on its ledger makes the nonce again with nothing else in hand:
 * the network and the token are the act's own, and the rest is published here.
 */
export function challengeFor(h: Uint8Array, role: Role, network: string, token: string): { id: string; realm: string } {
  const chainId = chainNumber(network);
  if (!ROLES.includes(role)) {
    throw refused("wrong-type", `an act is for ${ROLES.join(" or ")}, and not for ${shown(role)}`);
  }
  return {
    id: `${encodeBase64Url(writeHashBytes(h))}.${role}.${chainId}.${address(token, "the token")}`,
    realm: `${REALM_PREFIX}${writeHashHex(h)}`,
  };
}

/**
 * The 32 bytes that stand for H as the act's nonce: what a client of this method makes of that challenge. It is made as
 * the method's own library `mppx` makes it, at both ends: of the id and the realm as a JSON list. The method's draft
 * (draft-evm-charge-00, section 5.3.1) puts the two behind each other instead, and that library takes no such nonce.
 */
export function nonceFor(h: Uint8Array, role: Role, network: string, token: string): Uint8Array<ArrayBuffer> {
  const { id, realm } = challengeFor(h, role, network, token);
  return readHashHex(keccak256(new TextEncoder().encode(JSON.stringify([id, realm]))));
}

/** What stands in the nonce of an act that proves an agreement: H itself, or H's nonce, and then what the act is for. */
export type Carried = { carries: "hash" } | { carries: "hash-nonce"; role: Role };

/**
 * What a signed act says to whoever holds the ATR, and so H: whether its nonce is H itself or H's nonce (`nonceFor`),
 * and, as `readSignedAct` of the rail has it, who signed, who is paid and whether the bytes prove the signer. `hash` is
 * H. An act whose nonce is neither is refused: it proves nothing of this agreement. On a network whose number MPP cannot
 * write there is no H's nonce, and an act whose nonce is not H itself is refused for that number.
 *
 * `act` is what `decodeSignedAct` gives, whose `hash` is what the nonce holds.
 *
 * `readSignedAct` knows of no H but the one that a nonce is, and gives H's nonce as if it were one. So an act of this
 * method is read here.
 */
export async function readAct(
  signedAct: Uint8Array,
  network: string,
  h: Uint8Array,
): Promise<ReadSignedAct<SignedAct> & Carried> {
  // All that was given is read before the wait: whoever gave it may write over it then.
  const { verifyingContract: token } = decodeSignedAct(signedAct).domain;
  const hash = writeHashBytes(h);
  const { hash: nonce, ...read } = await readSignedAct(signedAct, network);
  if (hashesEqual(nonce, hash)) {
    return { hash, ...read, carries: "hash" };
  }
  const role = ROLES.find((each) => hashesEqual(nonce, nonceFor(hash, each, network, token)));
  if (role === undefined) {
    throw refused("disagree", `the act's nonce ${hashInPlace(nonce)} is neither this H nor its nonce`);
  }
  return { hash, ...read, carries: "hash-nonce", role };
}

/** H, from a challenge's realm. */
export function hashInRealm(realm: string): Uint8Array<ArrayBuffer> {
  if (!string(realm, "the realm").startsWith(REALM_PREFIX)) {
    throw refused("not-this-pairing", `the realm is not ${REALM_PREFIX} and an H: ${realm}`);
  }
  return readHashHex(realm.slice(REALM_PREFIX.length));
}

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
  /** The token's own: the number of its decimals, and the name and the version of its EIP-712 domain. */
  decimals: number;
  name: string;
  version: string;
}

/** The request of a charge. H is not in it: it is in the challenge's id and realm (`challengeFor`). */
export function requestFor(terms: ChargeTerms): Record<string, unknown> {
  object(terms, "the terms");
  const { amount, currency, recipient, network, decimals, name, version } = terms;
  const chainId = chainNumber(network);
  const methodDetails = { chainId, decimals, credentialTypes: [PAYLOAD_TYPE], authorization: { name, version } };
  const request = { amount, currency, recipient, methodDetails };
  termsOf(request);
  return request;
}

/** What a charge's request asks for. */
export function termsOf(request: Record<string, unknown>): ChargeTerms {
  const details = detailsOf(request);
  const types = details["credentialTypes"];
  // The method's draft (section 4.2.2): a server that names no types takes others than this one.
  if (types === undefined || !list(types, "request.methodDetails.credentialTypes").includes(PAYLOAD_TYPE)) {
    throw refused("not-this-pairing", `request.methodDetails.credentialTypes has no ${PAYLOAD_TYPE}`);
  }
  const token = object(details["authorization"], "request.methodDetails.authorization");
  const network = `eip155:${uint(details["chainId"], 53, "request.methodDetails.chainId")}`;
  chainNumber(network);
  return {
    amount: string(request["amount"], "request.amount"),
    currency: string(request["currency"], "request.currency"),
    recipient: string(request["recipient"], "request.recipient"),
    network,
    decimals: Number(uint(details["decimals"], 8, "request.methodDetails.decimals")),
    name: string(token["name"], "request.methodDetails.authorization.name"),
    version: string(token["version"], "request.methodDetails.authorization.version"),
  };
}

/** The token's EIP-712 domain, which a request gives and a payload does not. */
export function domainOf(request: Record<string, unknown>): Domain {
  const { name, version, network, currency } = termsOf(request);
  return { name, version, chainId: BigInt(chainNumber(network)), verifyingContract: currency.toLowerCase() };
}

/** A credential's `payload` with a signed act in it. The act must be on the domain that the request gives. */
export function payloadFromSignedAct(
  signedAct: Uint8Array,
  request: Record<string, unknown>,
): Record<"type" | "from" | "to" | "value" | "validAfter" | "validBefore" | "nonce" | "signature", string> {
  const { domain, from, to, value, validAfter, validBefore, hash, signature } = decodeSignedAct(signedAct);
  const asked = domainOf(request);
  if ((Object.keys(asked) as (keyof Domain)[]).some((member) => asked[member] !== domain[member])) {
    throw refused("disagree", "the signed act's domain is not the one that the request gives");
  }
  return {
    type: PAYLOAD_TYPE,
    from,
    to,
    value: value.toString(),
    validAfter: validAfter.toString(),
    validBefore: validBefore.toString(),
    nonce: hashInPlace(hash),
    signature,
  };
}

/**
 * A signed act's bytes, from a credential's `payload` and the request it answers. A seller gives the request that it
 * sent, and never the one that the credential repeats: the network and the token's domain are taken from it.
 */
export function signedActFromPayload(
  payload: Credential["payload"],
  request: Record<string, unknown>,
): Uint8Array<ArrayBuffer> {
  const carried = object(payload, "payload");
  if (carried["type"] !== PAYLOAD_TYPE) {
    throw refused("not-this-pairing", `payload.type is ${shown(carried["type"])}, not ${PAYLOAD_TYPE}`);
  }
  return encodeSignedAct(
    {
      domain: domainOf(request),
      from: string(carried["from"], "payload.from"),
      to: string(carried["to"], "payload.to"),
      value: decimal(carried["value"], "payload.value"),
      validAfter: decimal(carried["validAfter"], "payload.validAfter"),
      validBefore: decimal(carried["validBefore"], "payload.validBefore"),
      hash: readHashHex(string(carried["nonce"], "payload.nonce")),
    },
    string(carried["signature"], "payload.signature"),
  );
}
