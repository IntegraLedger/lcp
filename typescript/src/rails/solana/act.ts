// The act a buyer signs on this rail: one transfer of a token, with H in a memo beside it, whose fee another account
// pays.
import {
  AccountRole,
  appendTransactionMessageInstructions,
  compileTransactionMessage,
  createTransactionMessage,
  getCompiledTransactionMessageDecoder,
  getCompiledTransactionMessageEncoder,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type Blockhash,
} from "@solana/kit";
import { decodeBase64Url, encodeBase64Url, readHashBytes, writeHashBytes } from "@integraledger/lcp-core";
import { actBytes, ownNetwork, type BuiltAct, type ReadSignedAct } from "../../shared/act.js";
import { joined, sameBytes } from "../../shared/bytes.js";
import { bytes, object, uint } from "../../shared/members.js";
import { refused, shown } from "../../shared/refusal.js";
import { PROGRAMS, SIGNATURE_LENGTH, account, isNetwork, isSignatureOver } from "./accounts.js";

/**
 * Where H rides in a signed act on this rail: the whole of H, in base64url, as the whole data of the act's one memo.
 */
export const H_PLACE = { program: PROGRAMS.memo, form: "base64url" } as const;

/** H as it is written in its place: the text of the memo. */
export function hashInPlace(h: Uint8Array): string {
  return encodeBase64Url(writeHashBytes(h));
}

/** What an act says beside H. */
export interface Terms {
  /** The account that pays the ledger's fee, and signs after the buyer. */
  feePayer: string;
  /** The buyer's account, which signs. */
  signer: string;
  /** The token accounts the value moves between. An owner's is the one that `tokenAccountOf` gives. */
  from: string;
  to: string;
  /** The token. */
  mint: string;
  /** In the mint's smallest unit, beside the number of the mint's decimals. */
  amount: bigint;
  decimals: number;
  /** The blockhash the act names: it can land only while the ledger holds that one as recent. */
  lifetime: string;
  /**
   * The most units of the ledger's work it may use, and what its fee's payer gives for each, in millionths of a
   * lamport.
   */
  computeUnitLimit: number;
  microLamportsPerComputeUnit: bigint;
}

/** A signed act: its terms and H; the message its buyer signed, which the ledger takes once; and the signature. */
export interface SignedAct extends Terms {
  hash: Uint8Array;
  message: Uint8Array;
  signature: Uint8Array;
}

// Each call's data begins with the number of its program's instruction, and what it is given follows, the lowest byte
// first.
const COMPUTE_UNIT_LIMIT = 2;
const COMPUTE_UNIT_PRICE = 3;
const TRANSFER_CHECKED = 12;

function littleEndian(value: bigint | number, bits: number, name: string): number[] {
  const number = uint(value, bits, name);
  return Array.from({ length: bits / 8 }, (_, i) => Number((number >> BigInt(8 * i)) & 0xffn));
}

/**
 * The act a buyer is to sign: the message of a version 0 transaction, which is itself what the buyer's key signs. Terms
 * that make no act, such as a buyer that pays its own fee, are refused.
 */
export function buildAct(terms: Terms, h: Uint8Array): BuiltAct<Uint8Array<ArrayBuffer>> {
  object(terms, "the terms");
  const instructions = [
    {
      programAddress: PROGRAMS.computeBudget,
      data: Uint8Array.from([COMPUTE_UNIT_LIMIT, ...littleEndian(terms.computeUnitLimit, 32, "computeUnitLimit")]),
    },
    {
      programAddress: PROGRAMS.computeBudget,
      data: Uint8Array.from([
        COMPUTE_UNIT_PRICE,
        ...littleEndian(terms.microLamportsPerComputeUnit, 64, "microLamportsPerComputeUnit"),
      ]),
    },
    {
      programAddress: PROGRAMS.token,
      accounts: [
        { address: account(terms.from, "from"), role: AccountRole.WRITABLE },
        { address: account(terms.mint, "mint"), role: AccountRole.READONLY },
        { address: account(terms.to, "to"), role: AccountRole.WRITABLE },
        { address: account(terms.signer, "signer"), role: AccountRole.READONLY_SIGNER },
      ],
      data: Uint8Array.from([
        TRANSFER_CHECKED,
        ...littleEndian(terms.amount, 64, "amount"),
        ...littleEndian(terms.decimals, 8, "decimals"),
      ]),
    },
    { programAddress: PROGRAMS.memo, data: new TextEncoder().encode(hashInPlace(h)) },
  ];
  // The ledger's block height is a client's own note and no part of what is signed.
  const lifetime = { blockhash: account(terms.lifetime, "lifetime") as string as Blockhash, lastValidBlockHeight: 0n };
  const made = pipe(
    createTransactionMessage({ version: 0 }),
    (made) => setTransactionMessageFeePayer(account(terms.feePayer, "feePayer"), made),
    (made) => setTransactionMessageLifetimeUsingBlockhash(lifetime, made),
    (made) => appendTransactionMessageInstructions(instructions, made),
  );
  let act: Uint8Array<ArrayBuffer>;
  try {
    act = new Uint8Array(getCompiledTransactionMessageEncoder().encode(compileTransactionMessage(made)));
  } catch (error) {
    throw refused("not-this-act", "the terms make no transaction: one account stands in two places of it", error);
  }
  readMessage(act);
  return { act, toSign: act };
}

// The wire form of an act: how many signatures there are, the fee payer's, which is all zeros until it signs, the
// buyer's, and the message.
const SIGNERS = 2;
const [BUYERS_AT, MESSAGE_AT] = [1 + SIGNATURE_LENGTH, 1 + SIGNERS * SIGNATURE_LENGTH];
const isEmpty = (signature: Uint8Array): boolean => signature.every((byte) => byte === 0);

/**
 * A signed act's bytes: the transaction in its wire form, with the buyer's signature, and the fee payer's place still
 * empty.
 */
export function encodeSignedAct(act: Uint8Array, signature: Uint8Array): Uint8Array<ArrayBuffer> {
  const own = actBytes(act);
  readMessage(own);
  const signed = bytes(signature, "the signature", SIGNATURE_LENGTH);
  return joined([Uint8Array.of(SIGNERS), new Uint8Array(SIGNATURE_LENGTH), signed, own]);
}

function hashIn(memo: Uint8Array): Uint8Array {
  try {
    return readHashBytes(decodeBase64Url(new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(memo)));
  } catch (error) {
    throw refused("no-hash", "the memo is not H in base64url", error);
  }
}

const LAYOUT = "a compute unit limit and a compute unit price, one transferChecked of the token program, and one memo";

/**
 * What a message says that does exactly one thing. Its instructions are a compute unit limit and a compute unit price,
 * in either order, one transferChecked and one memo that holds H, and no other; its signers are the fee payer and the
 * buyer; the fee payer is named by no instruction, so the act takes nothing from it but the fee; and it looks no
 * account up in a table. So it also holds no durable nonce, and ends with its blockhash. Anything else is refused.
 */
function readMessage(bytes: Uint8Array): Terms & { hash: Uint8Array } {
  let message;
  try {
    message = getCompiledTransactionMessageDecoder().decode(bytes);
  } catch (error) {
    throw refused("bad-form", "the bytes are not a transaction", error);
  }
  if (!sameBytes(new Uint8Array(getCompiledTransactionMessageEncoder().encode(message)), bytes)) {
    throw refused("bad-form", "the bytes are not a transaction in its one encoding");
  }
  if (message.version !== 0) {
    throw refused("not-this-act", `the transaction is of version ${shown(message.version)}, not 0`);
  }
  if ((message.addressTableLookups ?? []).length !== 0) {
    throw refused("not-this-act", "the transaction looks accounts up in a table");
  }
  const { staticAccounts, header, instructions, lifetimeToken: lifetime } = message;
  const [feePayer, signer] = staticAccounts;
  if (header.numSignerAccounts !== 2 || feePayer === undefined || signer === undefined) {
    throw refused(
      "not-this-act",
      `the transaction has ${header.numSignerAccounts} signer(s); an act has two, its fee payer and its buyer`,
    );
  }
  const called = instructions.map(({ programAddressIndex, accountIndices = [], data = new Uint8Array() }) => ({
    program: staticAccounts[programAddressIndex],
    accounts: accountIndices.map((index) => staticAccounts[index]),
    data: new Uint8Array(data),
  }));
  const [first, second, transfer, memo] = called;
  const [limit, price] = first?.data[0] === COMPUTE_UNIT_PRICE ? [second, first] : [first, second];
  if (
    called.length !== 4 ||
    limit?.program !== PROGRAMS.computeBudget ||
    limit.data[0] !== COMPUTE_UNIT_LIMIT ||
    limit.data.length !== 5 ||
    price?.program !== PROGRAMS.computeBudget ||
    price.data[0] !== COMPUTE_UNIT_PRICE ||
    price.data.length !== 9 ||
    transfer?.program !== PROGRAMS.token ||
    transfer.data[0] !== TRANSFER_CHECKED ||
    transfer.data.length !== 10 ||
    transfer.accounts.length !== 4 ||
    memo?.program !== PROGRAMS.memo ||
    memo.accounts.length !== 0
  ) {
    const calls = called.map(({ program }) => program).join(", ");
    throw refused(
      "not-this-act",
      `the transaction does something other than pay: an act is ${LAYOUT}, and this one calls ${calls}`,
    );
  }
  if (called.some(({ program, accounts }) => program === feePayer || accounts.includes(feePayer))) {
    throw refused("not-this-act", `an instruction names the fee payer ${feePayer}`);
  }
  const [from, mint, to, authority] = transfer.accounts;
  if (from === undefined || mint === undefined || to === undefined || authority !== signer) {
    throw refused(
      "not-this-act",
      "the transfer is not made by the account that signs the transaction beside its fee payer",
    );
  }
  // The token program takes a transfer from an account to itself, by its owner or by anyone the owner lets spend from
  // it, and moves nothing.
  if (from === to) {
    throw refused("not-this-act", `the transfer is from ${from} to itself, which pays nobody`);
  }
  const view = ({ data }: { data: Uint8Array }) => new DataView(data.buffer, data.byteOffset, data.byteLength);
  return {
    feePayer,
    signer,
    from,
    to,
    mint,
    amount: view(transfer).getBigUint64(1, true),
    decimals: view(transfer).getUint8(9),
    lifetime,
    computeUnitLimit: view(limit).getUint32(1, true),
    microLamportsPerComputeUnit: view(price).getBigUint64(1, true),
    hash: hashIn(memo.data),
  };
}

/**
 * What a signed act's bytes say of the payment: the wire form of a transaction that its buyer has signed and its fee
 * payer has not. No signature is checked. A transaction that does anything beside the one transfer and its memo is
 * refused. An account that the message lists and no instruction names is not given.
 */
export function decodeSignedAct(bytes: Uint8Array): SignedAct {
  const own = actBytes(bytes);
  if (own[0] !== SIGNERS) {
    throw refused("not-this-act", `the transaction has not ${SIGNERS} signatures, its fee payer's and its buyer's`);
  }
  const [feePayers, signature] = [own.slice(1, BUYERS_AT), own.slice(BUYERS_AT, MESSAGE_AT)];
  const message = own.slice(MESSAGE_AT);
  const said = readMessage(message);
  if (!isEmpty(feePayers)) {
    throw refused(
      "not-this-act",
      "the fee payer's place already holds a signature; an act is what the buyer signed, before it is paid for",
    );
  }
  if (isEmpty(signature)) {
    throw refused("wrong-signer", `the transaction is not signed by ${said.signer}`);
  }
  return { ...said, message, signature };
}

/**
 * H, the account that signed and the token account the act pays, with the signature checked. An act of this rail does
 * not show for which of its networks it was signed.
 */
export async function readSignedAct(bytes: Uint8Array, network: string): Promise<ReadSignedAct<SignedAct>> {
  ownNetwork(network, isNetwork);
  const act = decodeSignedAct(bytes);
  const { hash, signer, to, message, signature } = act;
  if (!(await isSignatureOver(message, signer, signature))) {
    throw refused("wrong-signer", `the signature is not ${signer}'s over these bytes`);
  }
  return { hash, signer, named: to, proved: true, act };
}
