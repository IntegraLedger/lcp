// x402's `exact` scheme on the networks of Ethereum's kind, by its transfer method for tokens that have EIP-3009.
import { readHashHex } from "@integraledger/lcp-core";
import type { PaymentPayload, PaymentRequirements } from "../../protocols/x402/index.js";
import { networkAccepted } from "../../protocols/x402/accepted.js";
import {
  decodeSignedAct,
  encodeSignedAct,
  hashInPlace,
  isNetwork,
  type Domain,
  type Hex,
} from "../../rails/evm/index.js";
import { decimal, object, string } from "../../shared/members.js";
import { refused } from "../../shared/refusal.js";

/** The x402 scheme this pairing joins, and its asset transfer method, which holds where none is named. */
export const SCHEME = "exact";
export const ASSET_TRANSFER_METHOD = "eip3009";

/** `PaymentPayload.payload` for this pairing: the authorization with every value a string, and its signature. */
export type ExactEvmPayload = {
  signature: Hex;
  authorization: { from: Hex; to: Hex; value: string; validAfter: string; validBefore: string; nonce: Hex };
};

/** The `extra` members the scheme needs: the name and the version of the token's EIP-712 domain. */
export function extraFor(name: string, version: string): { name: string; version: string } {
  return { name, version };
}

/** The network that accepted requirements name. Requirements of another scheme, rail or transfer method are refused. */
export function networkOf(accepted: PaymentRequirements): string {
  return networkAccepted(accepted, SCHEME, isNetwork, [ASSET_TRANSFER_METHOD]);
}

/** The token's EIP-712 domain, which accepted requirements give and a payload does not. */
export function domainOf(accepted: PaymentRequirements): Domain {
  const [, chainId] = networkOf(accepted).split(":") as [string, string];
  const extra = object(accepted.extra, "accepted.extra");
  return {
    name: string(extra["name"], "accepted.extra.name"),
    version: string(extra["version"], "accepted.extra.version"),
    chainId: BigInt(chainId),
    verifyingContract: string(accepted.asset, "accepted.asset").toLowerCase(),
  };
}

/**
 * `PaymentPayload.payload` with a signed act in it. The act must be on the domain that the accepted requirements give.
 */
export function payloadFromSignedAct(signedAct: Uint8Array, accepted: PaymentRequirements): ExactEvmPayload {
  const { domain, from, to, value, validAfter, validBefore, hash, signature } = decodeSignedAct(signedAct);
  const asked = domainOf(accepted);
  if ((Object.keys(asked) as (keyof Domain)[]).some((member) => asked[member] !== domain[member])) {
    throw refused("disagree", "the signed act's domain is not the one that the accepted requirements give");
  }
  return {
    signature,
    authorization: {
      from,
      to,
      value: value.toString(),
      validAfter: validAfter.toString(),
      validBefore: validBefore.toString(),
      nonce: hashInPlace(hash),
    },
  };
}

/**
 * A signed act's bytes, from `PaymentPayload.payload` and the requirements that it answers. A seller gives those it
 * offered, and never those that the message repeats: the network and the token's domain are taken from them.
 */
export function signedActFromPayload(
  payload: PaymentPayload["payload"],
  accepted: PaymentRequirements,
): Uint8Array<ArrayBuffer> {
  const { authorization, signature } = object(payload, "payload");
  const { from, to, value, validAfter, validBefore, nonce } = object(authorization, "payload.authorization");
  return encodeSignedAct(
    {
      domain: domainOf(accepted),
      from: string(from, "payload.authorization.from"),
      to: string(to, "payload.authorization.to"),
      value: decimal(value, "payload.authorization.value"),
      validAfter: decimal(validAfter, "payload.authorization.validAfter"),
      validBefore: decimal(validBefore, "payload.authorization.validBefore"),
      hash: readHashHex(string(nonce, "payload.authorization.nonce")),
    },
    string(signature, "payload.signature"),
  );
}
