import { decodeSignedAct, encodeSignedAct, type Eip3009Domain, type Hex } from "../../rails/evm/index.js";
import type { PaymentRequirements } from "../../protocols/x402/index.js";

/**
 * An error whose `code` is the fixed word that names the refusal. A refusal raised by LCP-Core carries LCP-Core's word.
 * The message explains it and is not fixed.
 */
function refused(code: "wrong-type" | "bad-form" | "not-this-pairing" | "disagree", message: string, cause?: unknown): Error {
  return Object.assign(new Error(message, cause === undefined ? undefined : { cause }), { code });
}

/** The x402 scheme this pairing joins. */
export const SCHEME = "exact";

/** The CAIP-2 namespace of the networks this pairing runs on; the reference is the decimal chain id. */
export const NETWORK_NAMESPACE = "eip155";

/** The x402 asset transfer method this pairing joins: the rail's EIP-3009 transfer authorization. */
export const ASSET_TRANSFER_METHOD = "eip3009";

/** The `extra` members x402 requires for this method: the token's EIP-712 domain name and version. */
export const REQUIRED_EXTRA = ["name", "version"] as const;

/** The authorization as it travels in an x402 payload: every value a string. */
export interface ExactEvmAuthorization {
  from: Hex;
  to: Hex;
  value: string;
  validAfter: string;
  validBefore: string;
  nonce: Hex;
}

/** `PaymentPayload.payload` for this pairing. */
export interface ExactEvmPayload {
  signature: Hex;
  authorization: ExactEvmAuthorization;
}

const NETWORK_FORM = /^eip155:(0|[1-9][0-9]*)$/;
const DECIMAL_FORM = /^(0|[1-9][0-9]*)$/;

function object(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw refused("wrong-type", `${path} is not an object`);
  }
  return value as Record<string, unknown>;
}

function string(value: unknown, path: string): string {
  if (typeof value !== "string") {
    throw refused("wrong-type", `${path} is not a string`);
  }
  return value;
}

function decimal(value: unknown, path: string): bigint {
  const text = string(value, path);
  if (!DECIMAL_FORM.test(text)) {
    throw refused("bad-form", `${path} is not a decimal integer: ${text}`);
  }
  return BigInt(text);
}

/** The token's EIP-712 domain, from the payment requirements this pairing accepts. */
export function domainFromRequirements(accepted: PaymentRequirements): Eip3009Domain {
  const requirements = object(accepted, "accepted");
  if (requirements["scheme"] !== SCHEME) {
    throw refused("not-this-pairing", `accepted.scheme is ${String(requirements["scheme"])}, not ${SCHEME}`);
  }
  const network = NETWORK_FORM.exec(string(requirements["network"], "accepted.network"));
  if (network === null) {
    throw refused("not-this-pairing", `accepted.network is not ${NETWORK_NAMESPACE}:<chain id>: ${String(requirements["network"])}`);
  }
  const extra = object(requirements["extra"], "accepted.extra");
  if (extra["assetTransferMethod"] !== undefined && extra["assetTransferMethod"] !== ASSET_TRANSFER_METHOD) {
    throw refused("not-this-pairing", `accepted.extra.assetTransferMethod is ${String(extra["assetTransferMethod"])}, not ${ASSET_TRANSFER_METHOD}`);
  }
  return {
    name: string(extra["name"], "accepted.extra.name"),
    version: string(extra["version"], "accepted.extra.version"),
    chainId: BigInt(network[1] as string),
    verifyingContract: string(requirements["asset"], "accepted.asset") as Hex,
  };
}

function sameDomain(a: Eip3009Domain, b: Eip3009Domain): boolean {
  return (
    a.name === b.name &&
    a.version === b.version &&
    a.chainId === b.chainId &&
    a.verifyingContract.toLowerCase() === b.verifyingContract.toLowerCase()
  );
}

/**
 * `PaymentPayload.payload` carrying a signed act. The act's domain must be the one the accepted requirements give,
 * because the payload carries the domain only through them.
 */
export function payloadFromSignedAct(signedAct: Uint8Array, accepted: PaymentRequirements): ExactEvmPayload {
  const act = decodeSignedAct(signedAct);
  if (!sameDomain(act.domain, domainFromRequirements(accepted))) {
    throw refused("disagree", "the signed act's domain is not the one the accepted requirements give");
  }
  return {
    signature: act.signature,
    authorization: {
      from: act.message.from,
      to: act.message.to,
      value: act.message.value.toString(),
      validAfter: act.message.validAfter.toString(),
      validBefore: act.message.validBefore.toString(),
      nonce: act.message.nonce,
    },
  };
}

/** A signed act's bytes, from `PaymentPayload.payload` and the requirements it accepted. */
export function signedActFromPayload(payload: unknown, accepted: PaymentRequirements): Uint8Array {
  const carried = object(payload, "payload");
  const authorization = object(carried["authorization"], "payload.authorization");
  return encodeSignedAct({
    domain: domainFromRequirements(accepted),
    message: {
      from: string(authorization["from"], "payload.authorization.from") as Hex,
      to: string(authorization["to"], "payload.authorization.to") as Hex,
      value: decimal(authorization["value"], "payload.authorization.value"),
      validAfter: decimal(authorization["validAfter"], "payload.authorization.validAfter"),
      validBefore: decimal(authorization["validBefore"], "payload.authorization.validBefore"),
      nonce: string(authorization["nonce"], "payload.authorization.nonce") as Hex,
    },
    signature: string(carried["signature"], "payload.signature") as Hex,
  });
}
