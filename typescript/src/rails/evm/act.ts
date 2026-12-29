// The act a buyer signs on this rail: the transfer authorization of a token that has EIP-3009, with H as its nonce.
// Whoever holds it can give it to the token, and pays the ledger's fee for that.
import { decodeAbiParameters, encodeAbiParameters, hashTypedData } from "viem";
import { readHashBytes, writeHashBytes } from "@integraledger/lcp-core";
import { actBytes, ownNetwork, type BuiltAct, type ReadSignedAct } from "../../shared/act.js";
import { sameBytes } from "../../shared/bytes.js";
import { address, bytesOf, chainIn, hexIn, hexOf, isNetwork, signerOf, type Hex } from "../../shared/ethereum.js";
import { object, uint, unicode } from "../../shared/members.js";
import { refused } from "../../shared/refusal.js";

/** Where H rides in a signed act on this rail: the whole of H, unchanged, as the authorization's nonce. */
export const H_PLACE = { primaryType: "TransferWithAuthorization", field: "nonce" } as const;

/** H as it is written in its place: the nonce. */
export function hashInPlace(h: Uint8Array): Hex {
  return hexOf(writeHashBytes(h));
}

/** The token's EIP-712 domain. */
export interface Domain {
  name: string;
  version: string;
  chainId: bigint;
  verifyingContract: string;
}

/** What an act says beside H. An address is taken with its letters in either case, and given in lower case. */
export interface Terms {
  domain: Domain;
  from: string;
  to: string;
  /** In the token's smallest unit. */
  value: bigint;
  /** The times between which it can land, in seconds since 1970: after the one, and before the other. */
  validAfter: bigint;
  validBefore: bigint;
}

/** An act not yet signed: its terms, and H. */
export interface Act extends Terms {
  domain: Domain & { verifyingContract: Hex };
  from: Hex;
  to: Hex;
  hash: Uint8Array;
}

/** A signed act. The signature is in whatever form the account signs in: a key's is 65 bytes. */
export interface SignedAct extends Act {
  signature: Hex;
}

/** Made for each act: a wallet's library can take a member out of what it is given. */
const types = () =>
  ({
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
  }) as const;

/** What a buyer's wallet is given to sign, as EIP-712 typed data. */
export interface TypedData {
  domain: Act["domain"];
  types: ReturnType<typeof types>;
  primaryType: "TransferWithAuthorization";
  message: Omit<Act, "domain" | "hash"> & { nonce: Hex };
}

function actOf(terms: Terms, hash: Uint8Array): Act {
  object(terms, "the terms");
  const { domain, from, to, value, validAfter, validBefore } = terms;
  object(domain, "domain");
  return {
    domain: {
      name: unicode(domain.name, "domain.name"),
      version: unicode(domain.version, "domain.version"),
      chainId: uint(domain.chainId, 256, "domain.chainId"),
      verifyingContract: address(domain.verifyingContract, "domain.verifyingContract"),
    },
    from: address(from, "from"),
    to: address(to, "to"),
    value: uint(value, 256, "value"),
    validAfter: uint(validAfter, 256, "validAfter"),
    validBefore: uint(validBefore, 256, "validBefore"),
    hash: writeHashBytes(hash),
  };
}

function toSignOf({ domain, hash, ...terms }: Act): TypedData {
  return { domain, types: types(), primaryType: H_PLACE.primaryType, message: { ...terms, nonce: hashInPlace(hash) } };
}

/** The act a buyer is to sign, and the typed data that its wallet is given: an authorization on the token's domain. */
export function buildAct(terms: Terms, h: Uint8Array): BuiltAct<Act, TypedData> {
  const act = actOf(terms, h);
  return { act, toSign: toSignOf(act) };
}

/**
 * The byte form of a signed act: the ABI encoding of the token's domain, followed by the arguments of
 * transferWithAuthorization(from, to, value, validAfter, validBefore, nonce, signature).
 *
 * This byte form is Integra's own. It is no part of EIP-3009 or of x402. It appears on no ledger and in no message of
 * an outside protocol: what a ledger records, and what a protocol carries, is that one's own form.
 */
const BYTE_FORM = [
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
  { name: "signature", type: "bytes" },
] as const;

/** The account whose key made this signature over the act, or undefined where no key did. */
function keyBehind(act: Act, signature: Hex): Hex | undefined {
  try {
    return signerOf(bytesOf(hashTypedData(toSignOf(act))), signature);
  } catch {
    return undefined;
  }
}

/**
 * The signature as tokens take it. Some signers write a key's v as 0 or 1, which stand for 27 and 28. It is written so
 * only where that makes it the signature of the act's own account: a contract's signature can end in 0 or 1 too, and
 * mean something else.
 */
function asTokensTakeIt(act: Act, signature: Hex): Hex {
  const v = { "00": "1b", "01": "1c" }[signature.slice(-2)];
  const written: Hex = `${signature.slice(0, -2) as Hex}${v ?? ""}`;
  return v !== undefined && keyBehind(act, written) === act.from ? written : signature;
}

/**
 * A signed act's bytes, in a form that is this package's own and no outside protocol's: the ABI encoding of the token's
 * domain, member by member, and then of the arguments of `transferWithAuthorization` with the signature as `bytes`.
 */
export function encodeSignedAct(act: Terms & { hash: Uint8Array }, signature: string): Uint8Array<ArrayBuffer> {
  object(act, "the act");
  const { domain, hash, ...terms } = actOf(act, act.hash);
  const written = asTokensTakeIt({ domain, hash, ...terms }, hexIn(signature, "the signature"));
  return bytesOf(
    encodeAbiParameters(BYTE_FORM, [
      domain.name,
      domain.version,
      domain.chainId,
      domain.verifyingContract,
      terms.from,
      terms.to,
      terms.value,
      terms.validAfter,
      terms.validBefore,
      hashInPlace(hash),
      written,
    ]),
  );
}

/**
 * What a signed act's bytes say of the payment, in the form that `encodeSignedAct` gives. No signature is checked.
 * Bytes that are not exactly the encoding of the act they hold are refused.
 */
export function decodeSignedAct(bytes: Uint8Array): SignedAct {
  const given = actBytes(bytes);
  let decoded;
  try {
    decoded = decodeAbiParameters(BYTE_FORM, given);
  } catch (error) {
    throw refused("bad-form", "the bytes are not a signed act in its one encoding", error);
  }
  const [name, version, chainId, verifyingContract, from, to, value, validAfter, validBefore, nonce, signature] =
    decoded;
  const terms = { domain: { name, version, chainId, verifyingContract }, from, to, value, validAfter, validBefore };
  const act = actOf(terms, readHashBytes(bytesOf(nonce)));
  if (!sameBytes(encodeSignedAct(act, signature), given)) {
    throw refused("bad-form", "the bytes are not a signed act in its one encoding");
  }
  return { ...act, signature };
}

/**
 * H, the account that the act is signed for and the account it pays. `proved` says that the first account's own key
 * signed. Where it is false, that account can be a contract, which alone says whether a signature is its own
 * (ERC-1271): whoever wants to know asks it on its ledger.
 */
export async function readSignedAct(bytes: Uint8Array, network: string): Promise<ReadSignedAct<SignedAct>> {
  ownNetwork(network, isNetwork);
  const act = decodeSignedAct(bytes);
  if (act.domain.chainId !== chainIn(network)) {
    throw refused("wrong-network", `the act is for the chain ${act.domain.chainId}, and not for ${network}`);
  }
  const { signature, ...signed } = act;
  return { hash: act.hash, signer: act.from, named: act.to, proved: keyBehind(signed, signature) === act.from, act };
}
