// The act a buyer signs on this rail: a transfer of an asset, with H as its lease. It pays the ledger's fee itself, or
// stands in a group with one transaction more, by which another account pays the fee of both.
import { sha512_256 } from "@noble/hashes/sha2";
import { base32nopad } from "@scure/base";
import { IntMode, decodeMulti, encode } from "algorand-msgpack";
import { readHashBytes, writeHashBytes } from "@integraledger/lcp-core";
import { actBytes, ownNetwork, type BuiltAct, type ReadSignedAct } from "../../shared/act.js";
import { joined, sameBytes } from "../../shared/bytes.js";
import { bytes, decimal, object, string, uint } from "../../shared/members.js";
import { refused, shown } from "../../shared/refusal.js";
import {
  accountIn,
  addressOf,
  addressOfSalted,
  isNetwork,
  isSignatureOver,
  networkOf,
  type SaltedKey,
} from "./accounts.js";

/**
 * Where H rides in a signed act on this rail: its 32 bytes, as the lease of the transfer. Until the last round of a
 * transfer that landed is over, the ledger takes no other by the same account with the same lease: whoever signs twice
 * for one H within that time pays once. The note is left to whoever writes one.
 */
export const H_PLACE = { transaction: "axfer", field: "lx" } as const;

/** H as it is written in its place: the lease. */
export function hashInPlace(h: Uint8Array): Uint8Array<ArrayBuffer> {
  return writeHashBytes(h);
}

/** What an act says beside H. */
export interface Terms {
  /** The hash of the network's first block, which names the one network that the act can land on. */
  genesisHash: Uint8Array;
  from: string;
  to: string;
  /** The asset by its number, and how much of it in its smallest unit. */
  asset: string;
  amount: bigint;
  /** The rounds in which it can land, the first and the last. */
  firstRound: number;
  lastRound: number;
  /**
   * What the buyer pays the ledger, in millionths of an Algo: nothing, where another account pays for both. The ledger
   * asks its smallest fee for each transaction, and two more of them for a Falcon-1024 key's signature.
   */
  fee: bigint;
  /** The account that pays the fee, where that is another, and how much. */
  feePayer?: { address: string; fee: bigint };
}

/** A signed act. */
export interface SignedAct extends Terms {
  hash: Uint8Array;
  /** The transfer's id on the ledger, which is made from what was signed. */
  id: string;
  /** The place of the transfer in its group, or 0. */
  place: number;
  /** The account whose key signed. The buyer can have let another account's key sign for its own (rekeying). */
  signedBy: string;
  /** What that key signed, and its signature. */
  signed: Uint8Array;
  signature: Uint8Array;
  /** That key, where it is a salted one. */
  saltedKey?: SaltedKey;
  /** The account that pays the fee, where that is another; how much; and what it is to sign. */
  feePayer?: { address: string; fee: bigint; toSign: Uint8Array };
}

type Fields = Record<string, unknown>;
const written = (value: unknown): Uint8Array => encode(value, { sortKeys: true });
// The transfer, and the transaction that pays its fee.
const MOST = 2;
// The maps that the bytes hold, in the one form in which the ledger writes them, and none is read past what an act has.
// An act holds no list, and the library would make room for as many items as one says it has.
function read(bytes: Uint8Array): (Fields & { txn: Fields })[] {
  const members: (Fields & { txn: Fields })[] = [];
  let again: Uint8Array;
  try {
    for (const member of decodeMulti(bytes, { intMode: IntMode.BIGINT, maxArrayLength: 0 })) {
      if (!holdsOne(member)) break;
      members.push(member);
      if (members.length > MOST) break;
    }
    again = joined(members.map(written));
  } catch (error) {
    throw refused("bad-form", "the bytes are not transactions", error);
  }
  if (members.length > MOST) {
    throw refused("not-this-act", `an act is ${MOST} transactions at the most, and these are more`);
  }
  if (!sameBytes(again, bytes)) {
    throw refused("bad-form", "the bytes are not transactions as the ledger writes them");
  }
  return members;
}

const isObject = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value) && !(value instanceof Uint8Array);
const holdsOne = (value: unknown): value is Fields & { txn: Fields } => isObject(value) && isObject(value["txn"]);

// What a field holds. The ledger never writes one that holds nothing, and names a transaction as if it were not there.
type Holds = (value: unknown) => boolean;
const number: Holds = (value) => typeof value === "bigint" && value > 0n;
const text: Holds = (value) => typeof value === "string" && value !== "";
const some: Holds = (value) => value instanceof Uint8Array && value.length > 0;
const of =
  (length: number): Holds =>
  (value) =>
    value instanceof Uint8Array && value.length === length && value.some((byte) => byte !== 0);

// Every field that each transaction of an act may have. Any other can change what is paid, by whom, or who may sign for
// an account from then on.
interface Kind {
  what: string;
  must: Record<string, Holds>;
  may: Record<string, Holds>;
}
const EACH = { type: text, snd: of(32), gh: of(32), fv: number, lv: number };
const TRANSFER: Kind = {
  what: "the transfer",
  must: { ...EACH, arcv: of(32), xaid: number, aamt: number, lx: of(32) },
  may: { fee: number, gen: text, note: some },
};
const FEE: Kind = {
  what: "the transaction that pays the fee",
  must: { ...EACH, grp: of(32) },
  may: { fee: number, gen: text, note: some, rcv: of(32) },
};
const SIGNED: Kind = { what: "the signed transfer", must: { txn: isObject, sig: of(64) }, may: { sgnr: of(32) } };
const SIGNED_BY_SALTED: Kind = { ...SIGNED, must: { txn: isObject, pqsig: isObject } };
// A node that tries an act takes a signature that is not there for one that is still to come. So none is read without.
const SALTED: Kind = {
  what: "the signature of a salted key",
  must: { sch: of(2), pk: some, sig: some },
  may: { slt: (value) => number(value) && (value as bigint) < 256n },
};
// The ledger's schemes that are of a key: Falcon, ML-DSA and ed25519. It has one whose key is a program, "ls", and a
// program signs nothing: so a scheme that is not named here is refused, whatever it is.
const KEYS = new Set(["f1", "f5", "m4", "m6", "m8", "ed"]);
const UNSIGNED: Kind = {
  what: "the transaction that pays the fee, which is given without a signature,",
  must: { txn: isObject },
  may: {},
};
function only(fields: Fields, { what, must, may }: Kind): void {
  const known: Record<string, Holds> = { ...must, ...may };
  const lacking = Object.keys(must).filter((field) => fields[field] === undefined);
  const beside = Object.keys(fields).filter((field) => !Object.hasOwn(known, field));
  if (lacking.length > 0 || beside.length > 0) {
    throw refused(
      "not-this-act",
      `${what} ${[...lacking.map((field) => `has no ${field}`), ...beside.map((field) => `has ${field}`)].join(" and ")}`,
    );
  }
  const wrong = Object.entries(known).find(([field, holds]) => fields[field] !== undefined && !holds(fields[field]));
  if (wrong !== undefined) {
    throw refused("bad-form", `${what} has a ${wrong[0]} that the ledger would not write`);
  }
}

// What is signed, and what is hashed, begins with letters that say what it is.
const after = (letters: string, bytes: Uint8Array): Uint8Array<ArrayBuffer> =>
  joined([new TextEncoder().encode(letters), bytes]);
const toSignOf = (transaction: Fields): Uint8Array<ArrayBuffer> => after("TX", written(transaction));
const idOf = (transaction: Fields): Uint8Array => sha512_256(toSignOf(transaction));

/** The name of a group: it holds these transactions, in this order, and no other. */
function groupOf(transactions: Fields[]): Uint8Array {
  const ids = transactions.map(({ grp: _, ...alone }) => idOf(alone));
  return sha512_256(after("TG", written({ txlist: ids })));
}

const roundIn = (value: unknown): number => {
  if (!Number.isSafeInteger(Number(value))) {
    throw refused("bad-form", `${shown(value)} is no round`);
  }
  return Number(value);
};

/**
 * The act a buyer is to sign. `act` is the transactions as a node takes them, with no signature on any, and `toSign`
 * what the buyer's key signs. Where another account pays the fee, its transaction moves nothing and stands first.
 */
export function buildAct(terms: Terms, h: Uint8Array): BuiltAct<Uint8Array<ArrayBuffer>> {
  object(terms, "the terms");
  const { genesisHash, from, to, asset, amount, firstRound, lastRound, fee, feePayer } = terms;
  const [first, last] = [uint(firstRound, 53, "firstRound"), uint(lastRound, 53, "lastRound")];
  const each = { fv: first, lv: last, gh: writeHashBytes(genesisHash) };
  const own = uint(fee, 64, "fee");
  const transfer: Fields = {
    ...each,
    type: H_PLACE.transaction,
    snd: accountIn(from, "from"),
    arcv: accountIn(to, "to"),
    xaid: uint(decimal(asset, "asset"), 64, "asset"),
    aamt: uint(amount, 64, "amount"),
    lx: hashInPlace(h),
    ...(own === 0n ? {} : { fee: own }),
  };
  const transactions: Fields[] = [transfer];
  if (feePayer !== undefined) {
    object(feePayer, "feePayer");
    const payer = accountIn(feePayer.address, "feePayer.address");
    const paid = uint(feePayer.fee, 64, "feePayer.fee");
    transactions.unshift({ ...each, type: "pay", snd: payer, rcv: payer, ...(paid === 0n ? {} : { fee: paid }) });
    const grp = groupOf(transactions);
    for (const transaction of transactions) transaction["grp"] = grp;
  }
  const act = joined(transactions.map((txn) => written({ txn })));
  // What is built is read back by the rule for an act, with a signature that says nothing yet.
  encodeSignedAct(act, NOTHING_SIGNED);
  return { act, toSign: toSignOf(transfer) };
}

const NOTHING_SIGNED = new Uint8Array(64).fill(1);

/** A salted key's signature, which the key stands beside. */
export interface SaltedSignature extends SaltedKey {
  signature: Uint8Array;
}

/**
 * A signed act's bytes: the transactions as a node takes them, the buyer's with its signature. `signedBy` is there
 * where the buyer has let another account's key sign for its own.
 */
export function encodeSignedAct(
  act: Uint8Array,
  signature: Uint8Array | SaltedSignature,
  signedBy?: string,
): Uint8Array<ArrayBuffer> {
  const members = read(actBytes(act));
  const its = isObject(signature)
    ? { pqsig: writeSalted(signature as SaltedSignature) }
    : { sig: bytes(signature, "the signature", 64) };
  const signer = signedBy === undefined ? {} : { sgnr: accountIn(signedBy, "signedBy") };
  const signed = joined(
    members.map(({ txn }) => written(txn["type"] === H_PLACE.transaction ? { ...signer, ...its, txn } : { txn })),
  );
  decodeSignedAct(signed);
  return signed;
}

function writeSalted({ scheme, salt, publicKey, signature }: SaltedSignature): Fields {
  const slt = uint(salt, 8, "signature.salt");
  return {
    sch: new TextEncoder().encode(string(scheme, "signature.scheme")),
    ...(slt === 0n ? {} : { slt }),
    pk: bytes(publicKey, "signature.publicKey"),
    sig: bytes(signature, "signature.signature"),
  };
}
function readSaltedKey(fields: Fields): SaltedKey {
  only(fields, SALTED);
  const scheme = new TextDecoder().decode(fields["sch"] as Uint8Array);
  if (!KEYS.has(scheme)) {
    throw refused("unsupported-signature", `the signature is of the scheme ${shown(scheme)}, which is none of a key`);
  }
  return { scheme, salt: Number(fields["slt"] ?? 0n), publicKey: fields["pk"] as Uint8Array };
}

/**
 * What a signed act's bytes say of the payment: the signed transactions of one group, one after the other as a node
 * takes them, that of the fee's payer without a signature; or the transfer alone. No signature is checked. It does one
 * thing: an amount of one asset goes from the account that signs, or that lets another key sign for it, to another
 * account. So the transfer closes nothing, gives no authority away and takes from no third account; it is signed by one
 * key, and by no program; and its group holds nothing beside it but a transaction that moves nothing and pays the fee.
 * Anything else is refused. So are bytes that the ledger would write in another way. What stands in the transfer's
 * note, and the network's own word for itself, are not given.
 */
export function decodeSignedAct(bytes: Uint8Array): SignedAct {
  const members = read(actBytes(bytes));
  const transactions = members.map(({ txn }) => txn);
  const place = transactions.findIndex(({ type }) => type === H_PLACE.transaction);
  const [transfer, signed] = [transactions[place], members[place]];
  if (transfer === undefined || signed === undefined) {
    throw refused(
      "not-this-act",
      `the act is one transfer of an asset, alone or beside one transaction that pays the fee, and these are ${transactions.map(({ type }) => shown(type)).join(", ") || "none"}`,
    );
  }
  if (transfer[H_PLACE.field] === undefined) {
    throw refused("no-hash", `the transfer has no ${H_PLACE.field}, where H is`);
  }
  const [fee, beside] = [transactions[1 - place], members[1 - place]];
  const salted = signed["pqsig"] as Fields | undefined;
  only(signed, salted === undefined ? SIGNED : SIGNED_BY_SALTED);
  const saltedKey = salted && readSaltedKey(salted);
  only(transfer, fee === undefined ? TRANSFER : { ...TRANSFER, must: { ...TRANSFER.must, grp: of(32) } });
  if (fee !== undefined && beside !== undefined) {
    only(beside, UNSIGNED);
    only(fee, FEE);
    if (
      fee["type"] !== "pay" ||
      (fee["rcv"] !== undefined && !sameBytes(fee["rcv"] as Uint8Array, fee["snd"] as Uint8Array))
    ) {
      throw refused("not-this-act", "the transaction beside the transfer does something other than pay the fee");
    }
    const group = groupOf(transactions);
    if (!transactions.every(({ grp }) => sameBytes(grp as Uint8Array, group))) {
      throw refused("not-this-act", "the two transactions are not one group of these two");
    }
    if (!sameBytes(fee["gh"] as Uint8Array, transfer["gh"] as Uint8Array)) {
      throw refused("not-this-act", "the two transactions are for two networks");
    }
  }
  const [from, to] = [addressOf(transfer["snd"] as Uint8Array), addressOf(transfer["arcv"] as Uint8Array)];
  if (from === to) {
    throw refused("not-this-act", `the transfer is from ${from} to itself, which pays nobody`);
  }
  const signedBy = addressOf((signed["sgnr"] ?? transfer["snd"]) as Uint8Array);
  if (signed["sgnr"] !== undefined && signedBy === from) {
    throw refused("bad-form", "the transfer names its own account as the one that signs for it");
  }
  return {
    genesisHash: transfer["gh"] as Uint8Array,
    from,
    to,
    asset: (transfer["xaid"] as bigint).toString(),
    amount: transfer["aamt"] as bigint,
    // The rounds that all its transactions have in common.
    firstRound: Math.max(...transactions.map(({ fv }) => roundIn(fv))),
    lastRound: Math.min(...transactions.map(({ lv }) => roundIn(lv))),
    fee: (transfer["fee"] ?? 0n) as bigint,
    hash: readHashBytes(transfer[H_PLACE.field] as Uint8Array),
    id: base32nopad.encode(idOf(transfer)),
    place,
    signedBy,
    signed: toSignOf(transfer),
    signature: (salted ?? signed)["sig"] as Uint8Array,
    ...(saltedKey && { saltedKey }),
    ...(fee === undefined
      ? {}
      : {
          feePayer: {
            address: addressOf(fee["snd"] as Uint8Array),
            fee: (fee["fee"] ?? 0n) as bigint,
            toSign: toSignOf(fee),
          },
        }),
  };
}

/**
 * H, the account that the transfer is from and the account it pays, with the signature checked against the key that the
 * act names. `proved` says that this key is the account's own. Where it is another's, the ledger says whether the
 * account lets it sign. Of a salted key only its address is checked: the ledger says whether it signed.
 */
export async function readSignedAct(bytes: Uint8Array, network: string): Promise<ReadSignedAct<SignedAct>> {
  ownNetwork(network, isNetwork);
  const act = decodeSignedAct(bytes);
  const { hash, from, to, genesisHash, signedBy, signed, signature, saltedKey } = act;
  if (networkOf(genesisHash) !== network) {
    throw refused("wrong-network", `the act is for the network ${networkOf(genesisHash)}, and not for ${network}`);
  }
  if (saltedKey === undefined && !isSignatureOver(signed, signedBy, signature)) {
    throw refused("wrong-signer", `the signature is not ${signedBy}'s over this transfer`);
  }
  if (saltedKey !== undefined && addressOfSalted(saltedKey) !== signedBy) {
    throw refused("wrong-signer", `the key beside the signature is not that of ${signedBy}`);
  }
  return { hash, signer: from, named: to, proved: saltedKey === undefined && signedBy === from, act };
}
