// The act a buyer signs on this rail: a Tempo Transaction of one transfer, with H as its memo. The buyer pays the fee
// itself, or asks a fee payer to sign beside it.
import { decodeAbiParameters, encodeAbiParameters, fromRlp, keccak256, toRlp } from "viem";
import { readHashBytes, writeHashBytes } from "@integraledger/lcp-core";
import { actBytes, ownNetwork, type BuiltAct, type ReadSignedAct } from "../../shared/act.js";
import { joined, sameBytes } from "../../shared/bytes.js";
import { address, bytesOf, chainIn, hexIn, hexOf, isNetwork, signerOf, type Hex } from "../../shared/ethereum.js";
import { list, object, uint } from "../../shared/members.js";
import { refused } from "../../shared/refusal.js";

/** The function of a TIP-20 token whose memo carries H, and the first four bytes of its signature's hash. */
const CALL = "transferWithMemo(address,uint256,bytes32)";
const SELECTOR = keccak256(new TextEncoder().encode(CALL)).slice(0, 10) as Hex;

/**
 * Where H rides in a signed act on this rail: the whole of H, unchanged, as the memo of its one transferWithMemo call.
 */
export const H_PLACE = { call: CALL, argument: "memo" } as const;

/** H as it is written in its place: the memo. */
export function hashInPlace(h: Uint8Array): Hex {
  return hexOf(writeHashBytes(h));
}

/** The EIP-2718 type byte of a Tempo Transaction, which is also the first byte of what its sender signs. */
const TYPE = 0x76;

/**
 * The first byte of the signature of an account whose owners can be replaced (TIP-1107). After it stands the RLP of the
 * account, its owners as they are now, and their signatures.
 */
const BY_OWNERS = "0x05";

/** The kinds of signature on Tempo whose account this unit does not read, by their first byte. */
const OTHER_SIGNATURES: Readonly<Record<string, string>> = {
  "01": "P256",
  "02": "WebAuthn",
  "04": "Keychain",
  "06": "SLH-DSA-SHAKE-128s",
  "0a": "ML-DSA-65",
};

/** A fee payer's secp256k1 signature, as its parts. */
export interface FeePayerSignature {
  yParity: 0 | 1;
  r: Hex;
  s: Hex;
}

/** What an act says beside H. */
export interface Terms {
  chainId: bigint;
  /** The token, the account paid and the amount in the token's smallest unit. */
  token: string;
  to: string;
  amount: bigint;
  /**
   * The most that its fee's payer gives for each unit of gas, and how much of that at the most is the block's maker's.
   */
  maxFeePerGas: bigint;
  maxPriorityFeePerGas: bigint;
  /** The most gas it may use. */
  gasLimit: bigint;
  /** What it says beforehand that it will read of the ledger. It may be empty. */
  accessList: { address: string; storageKeys: string[] }[];
  /** The one of the sender's counters that it uses, and the next number of that one. */
  nonceKey: bigint;
  nonce: bigint;
  /** The times between which it can land, in seconds since 1970, or null where it sets none. */
  validBefore: bigint | null;
  validAfter: bigint | null;
  /** The token its fee is paid in, or null: where a fee payer is asked for, that is the fee payer's to choose. */
  feeToken: string | null;
  /**
   * "none" where the sender pays its own fee, "requested" where it asks a fee payer to sign, or that one's signature.
   */
  feePayerSignature: "none" | "requested" | FeePayerSignature;
}

/** An act not yet signed: its terms, and H. */
export interface Act extends Terms {
  token: Hex;
  to: Hex;
  accessList: { address: Hex; storageKeys: Hex[] }[];
  feeToken: Hex | null;
  hash: Uint8Array;
}

/**
 * A signed act, with its sender's signature: a key's, which is r, s, and v as 27 or 28, or that of an account whose
 * owners can be replaced.
 */
export interface SignedAct extends Act {
  signature: Hex;
}

/** validBefore or validAfter: none, or a time above 0. */
function bound(value: unknown, path: string): bigint | null {
  if (value === null) {
    return null;
  }
  const time = uint(value, 64, path);
  if (time === 0n) {
    throw refused("out-of-range", `${path} is 0; a bound that is there is above 0`);
  }
  return time;
}

function feePayerSignatureOf(value: unknown): Terms["feePayerSignature"] {
  if (value === "none" || value === "requested") {
    return value;
  }
  const { yParity, r, s } = object(value, "feePayerSignature");
  if (yParity !== 0 && yParity !== 1) {
    throw refused("bad-form", "feePayerSignature.yParity is not 0 or 1");
  }
  return { yParity, r: hexIn(r, "feePayerSignature.r", 32), s: hexIn(s, "feePayerSignature.s", 32) };
}

function actOf(terms: Terms, hash: Uint8Array): Act {
  object(terms, "the terms");
  const act: Act = {
    chainId: uint(terms.chainId, 64, "chainId"),
    token: address(terms.token, "token"),
    to: address(terms.to, "to"),
    amount: uint(terms.amount, 256, "amount"),
    maxPriorityFeePerGas: uint(terms.maxPriorityFeePerGas, 128, "maxPriorityFeePerGas"),
    maxFeePerGas: uint(terms.maxFeePerGas, 128, "maxFeePerGas"),
    gasLimit: uint(terms.gasLimit, 64, "gasLimit"),
    accessList: list(terms.accessList, "accessList").map((entry, i) => {
      const { address: account, storageKeys } = object(entry, `accessList[${i}]`);
      return {
        address: address(account, `accessList[${i}].address`),
        storageKeys: list(storageKeys, `accessList[${i}].storageKeys`).map((key, k) =>
          hexIn(key, `accessList[${i}].storageKeys[${k}]`, 32),
        ),
      };
    }),
    nonceKey: uint(terms.nonceKey, 256, "nonceKey"),
    nonce: uint(terms.nonce, 64, "nonce"),
    validBefore: bound(terms.validBefore, "validBefore"),
    validAfter: bound(terms.validAfter, "validAfter"),
    feeToken: terms.feeToken === null ? null : address(terms.feeToken, "feeToken"),
    feePayerSignature: feePayerSignatureOf(terms.feePayerSignature),
    hash: writeHashBytes(hash),
  };
  if (act.feePayerSignature === "requested" && act.feeToken !== null) {
    throw refused("bad-form", "a transaction that asks a fee payer to sign leaves feeToken to that one: it is null");
  }
  return act;
}

type Rlp = Hex | Rlp[];

/** A whole number as RLP writes it: big-endian, with no leading zero byte, and 0 as no bytes. */
function number(value: bigint | null): Hex {
  if (value === null || value === 0n) {
    return "0x";
  }
  const digits = value.toString(16);
  return `0x${digits.length % 2 === 0 ? digits : `0${digits}`}`;
}

const ARGUMENTS = [
  { name: "to", type: "address" },
  { name: "amount", type: "uint256" },
  { name: "memo", type: "bytes32" },
] as const;

const FEE_PAYERS_PLACE = { none: "0x", requested: "0x00" } as const;

/** The transaction's fields, in the order that Tempo's specification gives them, with no signature of its sender's. */
function fieldsOf(act: Act): Rlp[] {
  const { feePayerSignature: by } = act;
  const input = encodeAbiParameters(ARGUMENTS, [act.to, act.amount, hashInPlace(act.hash)]);
  return [
    number(act.chainId),
    number(act.maxPriorityFeePerGas),
    number(act.maxFeePerGas),
    number(act.gasLimit),
    [[act.token, "0x", `${SELECTOR}${input.slice(2)}`]],
    act.accessList.map((entry) => [entry.address, entry.storageKeys]),
    number(act.nonceKey),
    number(act.nonce),
    number(act.validBefore),
    number(act.validAfter),
    act.feeToken ?? "0x",
    typeof by === "string"
      ? FEE_PAYERS_PLACE[by]
      : [number(BigInt(by.yParity)), number(BigInt(by.r)), number(BigInt(by.s))],
    [],
  ];
}

const typed = (fields: Rlp[]): Uint8Array<ArrayBuffer> => joined([Uint8Array.of(TYPE), bytesOf(toRlp(fields))]);

/** What the sender signs. A fee payer's part is not in it, but that one is asked for is. */
function toSignOf(act: Act): Uint8Array<ArrayBuffer> {
  const signed: Act =
    act.feePayerSignature === "none" ? act : { ...act, feeToken: null, feePayerSignature: "requested" };
  return bytesOf(keccak256(typed(fieldsOf(signed))));
}

/** The act a buyer is to sign, and the 32 bytes that its key signs. */
export function buildAct(terms: Terms, h: Uint8Array): BuiltAct<Act> {
  const act = actOf(terms, h);
  return { act, toSign: toSignOf(act) };
}

/**
 * A signed act's bytes, in Tempo's own form: 0x76, and the RLP of the transaction's fields and its sender's signature.
 */
export function encodeSignedAct(act: Act, signature: Hex): Uint8Array<ArrayBuffer> {
  object(act, "the act");
  return typed([...fieldsOf(actOf(act, act.hash)), signatureIn(signature)]);
}

/** The length of a key's signature, in bytes. One of that length is a key's, whatever its first byte. */
const KEYS_LENGTH = 65;
const isKeys = (signature: Hex): boolean => signature.length === 2 + 2 * KEYS_LENGTH;

/** The sender's signature: a key's of secp256k1, or that of an account whose owners can be replaced. */
function signatureIn(value: unknown): Hex {
  const signature = hexIn(value, "the signature");
  if (accountIn(signature) !== undefined) return signature;
  const kind = OTHER_SIGNATURES[signature.slice(2, 4)];
  if (!isKeys(signature) && kind !== undefined) {
    throw refused("unsupported-signature", `the signature is of the kind ${kind}, whose account is not read here`);
  }
  return hexIn(signature, "the signature", KEYS_LENGTH);
}

/**
 * The account that a signature names, where it is that of an account whose owners can be replaced, and undefined for a
 * key's. Who the owners are and what they signed is not looked at: the ledger alone knows who they are now.
 */
function accountIn(signature: Hex): Hex | undefined {
  if (isKeys(signature) || !signature.startsWith(BY_OWNERS)) return undefined;
  let parts;
  try {
    parts = items(fromRlp(`0x${signature.slice(BY_OWNERS.length)}`, "hex") as Rlp, "what the owners signed");
  } catch (error) {
    throw refused("bad-form", "the signature's bytes after 0x05 are not one RLP list in its one encoding", error);
  }
  if (parts.length !== 3) {
    throw refused("bad-form", `the signature has ${parts.length} parts, and not an account, owners and signatures`);
  }
  return address(text(parts[0], "the signature's account"), "the signature's account");
}

// The bytes are read without looking at how each number and list is written: what was read is written again, and must
// give the same bytes.
const malformed = (what: string): Error => refused("bad-form", `the bytes are not a transaction: ${what}`);
const other = (what: string): Error => refused("not-this-act", `the transaction does more than one transfer: ${what}`);

function text(value: Rlp | undefined, name: string): Hex {
  if (typeof value !== "string") throw malformed(`${name} is not a byte string`);
  return value;
}

function items(value: Rlp | undefined, name: string): Rlp[] {
  if (!Array.isArray(value)) throw malformed(`${name} is not a list`);
  return value;
}

function numberIn(value: Rlp | undefined, name: string): bigint {
  const written = text(value, name);
  return written === "0x" ? 0n : BigInt(written);
}

const word = (value: bigint): Hex => `0x${value.toString(16).padStart(64, "0")}`;

/** The token, the account paid, the amount and H, of a transaction whose one call is transferWithMemo. */
function transferIn(calls: Rlp[]): Pick<Act, "token" | "to" | "amount" | "hash"> {
  if (calls.length !== 1) throw other(`it has ${calls.length} calls`);
  const [token, value, input] = items(calls[0], "the call");
  if (token === "0x") throw other("its call creates a contract");
  if (numberIn(value, "the call's value") !== 0n) throw other("its call carries a value");
  const data = text(input, "the call's input");
  if (!data.startsWith(SELECTOR)) throw other(`its call is of ${data.slice(0, 10)}, and not of ${CALL}`);
  let given;
  try {
    given = decodeAbiParameters(ARGUMENTS, `0x${data.slice(SELECTOR.length)}`);
  } catch (error) {
    throw refused("bad-form", `the call's input is not that of ${CALL}`, error);
  }
  const [to, amount, memo] = given;
  return { token: text(token, "the token"), to, amount, hash: readHashBytes(bytesOf(memo)) };
}

function feePayerSignatureIn(value: Rlp | undefined): Terms["feePayerSignature"] {
  if (value === FEE_PAYERS_PLACE.none) return "none";
  if (value === FEE_PAYERS_PLACE.requested) return "requested";
  const [yParity, r, s] = items(value, "the fee payer's signature");
  return {
    yParity: Number(numberIn(yParity, "the fee payer's yParity")) as 0 | 1,
    r: word(numberIn(r, "the fee payer's r")),
    s: word(numberIn(s, "the fee payer's s")),
  };
}

const FIELDS = 14;

/**
 * What a signed act's bytes say of the payment. No signature is checked. A transaction that is anything but one
 * transferWithMemo call is refused: one with several calls, with another, with a key authorization or an authorization
 * list.
 */
export function decodeSignedAct(bytes: Uint8Array): SignedAct {
  const given = actBytes(bytes);
  if (given[0] !== TYPE) {
    throw malformed("the first byte is not 0x76");
  }
  let fields: Rlp[];
  try {
    fields = items(fromRlp(given.subarray(1), "hex") as Rlp, "the whole");
  } catch (error) {
    throw refused("bad-form", "the bytes after 0x76 are not one RLP list", error);
  }
  if (fields.length === FIELDS + 1) throw other("it carries a key authorization");
  if (fields.length !== FIELDS) throw malformed(`it has ${fields.length} fields, not ${FIELDS}`);
  const [chainId, priority, highest, gasLimit, calls, accessList, nonceKey, nonce, before, after, feeToken, feePayer] =
    fields;
  if (items(fields[12], "the authorization list").length !== 0) throw other("it carries an authorization list");
  const { hash, ...transfer } = transferIn(items(calls, "the calls"));
  const act = actOf(
    {
      ...transfer,
      chainId: numberIn(chainId, "chainId"),
      maxPriorityFeePerGas: numberIn(priority, "maxPriorityFeePerGas"),
      maxFeePerGas: numberIn(highest, "maxFeePerGas"),
      gasLimit: numberIn(gasLimit, "gasLimit"),
      accessList: items(accessList, "the access list").map((entry) => {
        const [account, keys] = items(entry, "an access list's entry");
        return {
          address: text(account, "an access list's address"),
          storageKeys: items(keys, "an access list's keys").map((key) => text(key, "an access list's key")),
        };
      }),
      nonceKey: numberIn(nonceKey, "nonceKey"),
      nonce: numberIn(nonce, "nonce"),
      validBefore: before === "0x" ? null : numberIn(before, "validBefore"),
      validAfter: after === "0x" ? null : numberIn(after, "validAfter"),
      feeToken: feeToken === "0x" ? null : text(feeToken, "the fee token"),
      feePayerSignature: feePayerSignatureIn(feePayer),
    },
    hash,
  );
  const signature = signatureIn(text(fields[FIELDS - 1], "the sender's signature"));
  if (!sameBytes(encodeSignedAct(act, signature), given)) {
    throw refused("bad-form", "the bytes are not a signed act in its one encoding");
  }
  return { ...act, signature };
}

/**
 * H, the account that the act is signed for and the account the transfer pays. The first is the account whose key made
 * the signature, or, with `proved` false, the one that the signature names, whose owners can be replaced: the ledger
 * alone says whether they signed. A signature of another kind that Tempo has, such as a passkey's, is refused: its
 * account is not read here.
 */
export async function readSignedAct(bytes: Uint8Array, network: string): Promise<ReadSignedAct<SignedAct>> {
  ownNetwork(network, isNetwork);
  const act = decodeSignedAct(bytes);
  if (act.chainId !== chainIn(network)) {
    throw refused("wrong-network", `the act is for the chain ${act.chainId}, and not for ${network}`);
  }
  const account = accountIn(act.signature);
  const signer = account ?? signerOf(toSignOf(act), act.signature);
  return { hash: act.hash, signer, named: act.to, proved: account === undefined, act };
}
