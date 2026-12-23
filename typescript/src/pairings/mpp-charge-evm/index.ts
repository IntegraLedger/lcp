// MPP's `charge` by the method `evm`, paid with an EIP-3009 authorization. A client of this method makes the
// authorization's nonce from the challenge's id and realm: so those two are made from H, and the nonce stands for it.
import { encodeBase64Url, readHashHex, writeHashBytes, writeHashHex } from "@integraledger/lcp-core";
import { keccak256 } from "viem";
import type { Credential } from "../../protocols/mpp/index.js";
import {
  decodeSignedAct,
  encodeSignedAct,
  hashInPlace,
  isNetwork,
  type Domain,
  type Hex,
} from "../../rails/evm/index.js";
import { decimal, object, string, uint } from "../../shared/members.js";
import { refused } from "../../shared/refusal.js";

/** The Payment method and intent this pairing joins. */
export const METHOD = "evm";
export const INTENT = "charge";

/** The type of a credential's payload that holds an EIP-3009 authorization. The method's other types carry no H. */
export const PAYLOAD_TYPE = "authorization";

/**
 * What an act is for, by the number that a challenge's id has for it. A charge that carries H is itself the proof of
 * the agreement. Where a sale is paid by something that carries none, an agreement for zero lands first.
 */
export const POSITIONS = { charge: 0, agreement: 16 } as const;
export type Role = keyof typeof POSITIONS;

const REALM_PREFIX = "lcp:sha256:";

/**
 * The id and the realm of a challenge, made from H, from what the act is for, and from the network and the token that
 * it stands on. Whoever holds the ATR and sees the act on its ledger makes the nonce again with nothing else in hand:
 * the network and the token are the act's own, and the rest is published here.
 */
export function challengeFor(h: Uint8Array, role: Role, network: string, token: string): { id: string; realm: string } {
  const chainId = chainIn(network);
  return {
    id: `${encodeBase64Url(writeHashBytes(h))}.${POSITIONS[role]}.${chainId}.${token.toLowerCase()}`,
    realm: `${REALM_PREFIX}${writeHashHex(h)}`,
  };
}

/** The 32 bytes that stand for H as the act's nonce: what a client of this method makes of that challenge. */
export function nonceFor(h: Uint8Array, role: Role, network: string, token: string): Uint8Array {
  const { id, realm } = challengeFor(h, role, network, token);
  return readHashHex(keccak256(new TextEncoder().encode(JSON.stringify([id, realm]))));
}

/** H, from a challenge's realm. */
export function hashInRealm(realm: string): Uint8Array {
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

function chainIn(network: string): number {
  if (!isNetwork(string(network, "the network"))) {
    throw refused("not-this-pairing", `${network} is not a network of this pairing`);
  }
  return Number(network.slice(network.indexOf(":") + 1));
}

/** The request of a charge. H is not in it: it is in the challenge's id and realm (`challengeFor`). */
export function requestFor(terms: ChargeTerms): Record<string, unknown> {
  const { amount, currency, recipient, network, decimals, name, version } = terms;
  const chainId = chainIn(network);
  const methodDetails = { chainId, decimals, credentialTypes: [PAYLOAD_TYPE], authorization: { name, version } };
  return { amount, currency, recipient, methodDetails };
}

/** What a charge's request asks for. */
export function termsOf(request: Record<string, unknown>): ChargeTerms {
  const details = object(request["methodDetails"], "request.methodDetails");
  const token = object(details["authorization"], "request.methodDetails.authorization");
  const network = `eip155:${uint(details["chainId"], 53, "request.methodDetails.chainId")}`;
  chainIn(network);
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
  return { name, version, chainId: BigInt(chainIn(network)), verifyingContract: currency.toLowerCase() as Hex };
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

/** A signed act's bytes, from a credential's `payload` and the request it answers. */
export function signedActFromPayload(payload: Credential["payload"], request: Record<string, unknown>): Uint8Array {
  const carried = object(payload, "payload");
  if (carried["type"] !== PAYLOAD_TYPE) {
    throw refused("not-this-pairing", `payload.type is ${String(carried["type"])}, not ${PAYLOAD_TYPE}`);
  }
  return encodeSignedAct(
    {
      domain: domainOf(request),
      from: string(carried["from"], "payload.from") as Hex,
      to: string(carried["to"], "payload.to") as Hex,
      value: decimal(carried["value"], "payload.value"),
      validAfter: decimal(carried["validAfter"], "payload.validAfter"),
      validBefore: decimal(carried["validBefore"], "payload.validBefore"),
      hash: readHashHex(string(carried["nonce"], "payload.nonce")),
    },
    string(carried["signature"], "payload.signature") as Hex,
  );
}
