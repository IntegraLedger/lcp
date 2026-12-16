import { bytesToHex, decodeAbiParameters, encodeAbiParameters, hexToBytes, recoverTypedDataAddress } from "viem";
import { readHashHex, writeHashHex } from "@integraledger/lcp-core";

/**
 * An error whose `code` is the fixed word that names the refusal. A refusal raised by LCP-Core carries LCP-Core's word.
 * The message explains it and is not fixed.
 */
function refused(code: "wrong-type" | "bad-form" | "out-of-range" | "unrecoverable" | "high-s" | "wrong-signer", message: string, cause?: unknown): Error {
  return Object.assign(new Error(message, cause === undefined ? undefined : { cause }), { code });
}

export type Hex = `0x${string}`;

/** Where H rides in a signed act on this rail: the whole of H, unchanged, as the authorization's nonce. */
export const H_PLACE = { primaryType: "TransferWithAuthorization", field: "nonce" } as const;

/** The EIP-712 types of an EIP-3009 transfer authorization, with its domain. */
export const TRANSFER_WITH_AUTHORIZATION_TYPES = {
  EIP712Domain: [
    { name: "name", type: "string" },
    { name: "version", type: "string" },
    { name: "chainId", type: "uint256" },
    { name: "verifyingContract", type: "address" },
  ],
  TransferWithAuthorization: [
    { name: "from", type: "address" },
    { name: "to", type: "address" },
    { name: "value", type: "uint256" },
    { name: "validAfter", type: "uint256" },
    { name: "validBefore", type: "uint256" },
    { name: "nonce", type: "bytes32" },
  ],
} as const;

/** The token's EIP-712 domain. */
export interface Eip3009Domain {
  name: string;
  version: string;
  chainId: bigint;
  verifyingContract: Hex;
}

/** The authorization's terms, without its nonce. */
export interface Authorization {
  from: Hex;
  to: Hex;
  value: bigint;
  validAfter: bigint;
  validBefore: bigint;
}

/** The authorization the buyer signs: its terms, and H as its nonce. */
export interface TransferWithAuthorization extends Authorization {
  nonce: Hex;
}

/** What the buyer signs, as EIP-712 typed data. */
export interface TransferWithAuthorizationTypedData {
  domain: Eip3009Domain;
  types: typeof TRANSFER_WITH_AUTHORIZATION_TYPES;
  primaryType: "TransferWithAuthorization";
  message: TransferWithAuthorization;
}

/** A signed act: the domain, the authorization and the buyer's 65-byte signature (r, s, v). */
export interface SignedAct {
  domain: Eip3009Domain;
  message: TransferWithAuthorization;
  signature: Hex;
}

/** What a signed act says: H, the account that signed it and the account it names. */
export interface ReadSignedAct {
  hash: Uint8Array;
  signer: Hex;
  named: Hex;
}

/**
 * The byte form of a signed act: the ABI encoding of the domain followed by the arguments of
 * transferWithAuthorization(from, to, value, validAfter, validBefore, nonce, v, r, s).
 *
 * This byte form is Integra's own. It is no part of EIP-3009 or of x402. It appears on no ledger and in no message of
 * an outside protocol: what a ledger records, and what x402 carries, is the rail's and the protocol's own form.
 */
const SIGNED_ACT_PARAMETERS = [
  { name: "name", type: "string" },
  { name: "version", type: "string" },
  { name: "chainId", type: "uint256" },
  { name: "verifyingContract", type: "address" },
  { name: "from", type: "address" },
  { name: "to", type: "address" },
  { name: "value", type: "uint256" },
  { name: "validAfter", type: "uint256" },
  { name: "validBefore", type: "uint256" },
  { name: "nonce", type: "bytes32" },
  { name: "v", type: "uint8" },
  { name: "r", type: "bytes32" },
  { name: "s", type: "bytes32" },
] as const;

const ADDRESS_FORM = /^0x[0-9a-fA-F]{40}$/;
const SIGNATURE_FORM = /^0x[0-9a-fA-F]{130}$/;

/** The order of secp256k1, half of it, and its field prime. A signature whose s is above half the order is high-s. */
const ORDER = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
const HALF_ORDER = ORDER / 2n;
const PRIME = 0xfffffffffffffffffffffffffffffffffffffffffffffffffffffffefffffc2fn;

function power(base: bigint, exponent: bigint, modulus: bigint): bigint {
  let result = 1n;
  let b = base % modulus;
  for (let e = exponent; e > 0n; e >>= 1n) {
    if (e & 1n) {
      result = (result * b) % modulus;
    }
    b = (b * b) % modulus;
  }
  return result;
}

/** Whether x is the x-coordinate of a point of secp256k1 (y^2 = x^3 + 7): x^3 + 7 is a square modulo the prime. */
function onCurve(x: bigint): boolean {
  return power((x * x * x + 7n) % PRIME, (PRIME - 1n) / 2n, PRIME) !== PRIME - 1n;
}

function address(value: unknown, name: string): Hex {
  if (typeof value !== "string") {
    throw refused("wrong-type", `${name} is not a string`);
  }
  if (!ADDRESS_FORM.test(value)) {
    throw refused("bad-form", `${name} is not a 20-byte 0x-prefixed hex address: ${value}`);
  }
  return value.toLowerCase() as Hex;
}

function uint256(value: unknown, name: string): bigint {
  if (typeof value !== "bigint") {
    throw refused("wrong-type", `${name} is not a bigint`);
  }
  if (value < 0n || value >= 2n ** 256n) {
    throw refused("out-of-range", `${name} is not a uint256: ${value}`);
  }
  return value;
}

function text(value: unknown, name: string): string {
  if (typeof value !== "string") {
    throw refused("wrong-type", `${name} is not a string`);
  }
  return value;
}

function record(value: unknown, name: string): void {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw refused("wrong-type", `${name} is not an object`);
  }
}

function domainOf(domain: Eip3009Domain): Eip3009Domain {
  record(domain, "domain");
  return {
    name: text(domain.name, "domain.name"),
    version: text(domain.version, "domain.version"),
    chainId: uint256(domain.chainId, "domain.chainId"),
    verifyingContract: address(domain.verifyingContract, "domain.verifyingContract"),
  };
}

function authorizationOf(authorization: Authorization): Authorization {
  record(authorization, "the authorization");
  return {
    from: address(authorization.from, "from"),
    to: address(authorization.to, "to"),
    value: uint256(authorization.value, "value"),
    validAfter: uint256(authorization.validAfter, "validAfter"),
    validBefore: uint256(authorization.validBefore, "validBefore"),
  };
}

/**
 * The signature's parts. A signature that no account can have made is refused: r is not the x-coordinate of a point
 * of the curve below its order, or s is 0. A signature in its high-s form is refused: it is the second signature of
 * the same act.
 */
function signatureParts(signature: unknown): { v: number; r: Hex; s: Hex } {
  if (typeof signature !== "string") {
    throw refused("wrong-type", "the signature is not a string");
  }
  if (!SIGNATURE_FORM.test(signature)) {
    throw refused("bad-form", "the signature is not 65 bytes of 0x-prefixed hex");
  }
  const v = Number.parseInt(signature.slice(130, 132), 16);
  if (v !== 27 && v !== 28) {
    throw refused("bad-form", `the signature's v is ${v}, not 27 or 28`);
  }
  const r = BigInt(`0x${signature.slice(2, 66)}`);
  const s = BigInt(`0x${signature.slice(66, 130)}`);
  if (r === 0n || r >= ORDER || !onCurve(r)) {
    throw refused("unrecoverable", "the signature's r is not the x-coordinate of a point of the curve");
  }
  if (s === 0n) {
    throw refused("unrecoverable", "the signature's s is 0");
  }
  if (s > HALF_ORDER) {
    throw refused("high-s", "the signature's s is above half the curve order");
  }
  return { v, r: `0x${signature.slice(2, 66).toLowerCase()}`, s: `0x${signature.slice(66, 130).toLowerCase()}` };
}

/** The EIP-712 typed data the buyer signs: a transfer authorization on the token's domain, with H as its nonce. */
export function buildTransferWithAuthorization(
  domain: Eip3009Domain,
  authorization: Authorization,
  h: Uint8Array,
): TransferWithAuthorizationTypedData {
  return {
    domain: domainOf(domain),
    types: TRANSFER_WITH_AUTHORIZATION_TYPES,
    primaryType: "TransferWithAuthorization",
    message: { ...authorizationOf(authorization), nonce: writeHashHex(h) as Hex },
  };
}

/** A signed act's bytes, in Integra's own byte form, which is no outside protocol's: the token's domain, then the arguments of transferWithAuthorization, ABI-encoded. */
export function encodeSignedAct(act: SignedAct): Uint8Array {
  record(act, "the signed act");
  const domain = domainOf(act.domain);
  const message = authorizationOf(act.message);
  const nonce = writeHashHex(readHashHex(text(act.message.nonce, "nonce"))) as Hex;
  const { v, r, s } = signatureParts(act.signature);
  return hexToBytes(
    encodeAbiParameters(SIGNED_ACT_PARAMETERS, [
      domain.name,
      domain.version,
      domain.chainId,
      domain.verifyingContract,
      message.from,
      message.to,
      message.value,
      message.validAfter,
      message.validBefore,
      nonce,
      v,
      r,
      s,
    ]),
  );
}

/**
 * A signed act from its bytes, in Integra's own byte form, which is no outside protocol's: the token's domain, then the arguments of transferWithAuthorization, ABI-encoded.
 * Bytes that are not exactly the encoding of the act they decode to are refused.
 */
export function decodeSignedAct(bytes: Uint8Array): SignedAct {
  if (!(bytes instanceof Uint8Array)) {
    throw refused("wrong-type", "a signed act is decoded from bytes");
  }
  let decoded;
  try {
    decoded = decodeAbiParameters(SIGNED_ACT_PARAMETERS, bytesToHex(bytes));
  } catch (error) {
    throw refused("bad-form", "the bytes are not a signed act in its one encoding", error);
  }
  const [name, version, chainId, verifyingContract, from, to, value, validAfter, validBefore, nonce, v, r, s] = decoded;
  const act: SignedAct = {
    domain: { name, version, chainId, verifyingContract: verifyingContract.toLowerCase() as Hex },
    message: {
      from: from.toLowerCase() as Hex,
      to: to.toLowerCase() as Hex,
      value,
      validAfter,
      validBefore,
      nonce: nonce.toLowerCase() as Hex,
    },
    signature: `0x${r.slice(2)}${s.slice(2)}${v.toString(16).padStart(2, "0")}`.toLowerCase() as Hex,
  };
  const again = encodeSignedAct(act);
  if (again.length !== bytes.length || again.some((byte, i) => byte !== bytes[i])) {
    throw refused("bad-form", "the bytes are not a signed act in its one encoding");
  }
  return act;
}

/**
 * H, the account that signed and the account named, from a signed act's bytes. The signer is recovered from the
 * signature; an act whose signature does not recover to its `from` is refused, and so is a signature in its high-s
 * form or one that recovers to no account.
 */
export async function readSignedAct(bytes: Uint8Array): Promise<ReadSignedAct> {
  const act = decodeSignedAct(bytes);
  let recovered: Hex;
  try {
    recovered = await recoverTypedDataAddress({
      domain: act.domain,
      types: TRANSFER_WITH_AUTHORIZATION_TYPES,
      primaryType: "TransferWithAuthorization",
      message: act.message,
      signature: act.signature,
    });
  } catch (error) {
    throw refused("unrecoverable", "the signature recovers to no account", error);
  }
  const signer = recovered.toLowerCase() as Hex;
  if (signer !== act.message.from) {
    throw refused("wrong-signer", `the signature recovers to ${signer}, not to the authorization's from ${act.message.from}`);
  }
  return { hash: readHashHex(act.message.nonce), signer, named: act.message.to };
}
