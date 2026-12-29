// The act a buyer signs on this rail: one transfer of HBAR or of a token, with H in the memo of its transaction, whose
// fee another account pays.
import { proto } from "@hiero-ledger/proto";
import { readHashLcpString, writeHashLcpString } from "@integraledger/lcp-core";
import { actBytes, ownNetwork, type BuiltAct, type ReadSignedAct } from "../../shared/act.js";
import { sameBytes, toHex } from "../../shared/bytes.js";
import { bytes, isWritten, list, object, string, uint } from "../../shared/members.js";
import { refused, shown } from "../../shared/refusal.js";
import {
  fromWire,
  isSignatureOver,
  isSignedBy,
  readSignatures,
  writeSignatures,
  type Key,
  type Signature,
} from "./keys.js";

/**
 * Where H rides in a signed act on this rail: the memo of the transaction's body, as LCP's string form of it,
 * `lcp:sha256:0x` and 64 lowercase hex digits. The ledger takes 100 bytes of text at most, and these are 77. The bytes
 * of H themselves are not text, and it refuses them.
 */
export const H_PLACE = { message: "TransactionBody", field: "memo" } as const;

/** H as it is written in its place: the text of the memo. */
export function hashInPlace(h: Uint8Array): string {
  return writeHashLcpString(h);
}

/** Whether this is the CAIP-2 name of a network of this rail. */
export function isNetwork(name: string): boolean {
  return name === "hedera:mainnet" || name === "hedera:testnet";
}

/** What stands for the ledger's own HBAR where an asset is named: no token has this number. */
export const HBAR = "0.0.0";

const ENTITY = /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.([1-9][0-9]*)$/;
// The bits that hold each of the three numbers. No account and no token has a higher one.
const BITS = [10n, 16n, 38n];

/** Whether this is an account's or a token's name in its one form, `shard.realm.num` in decimal. */
export function isEntityId(name: string): boolean {
  return isWritten(name, ENTITY) && name.split(".").every((part, i) => BigInt(part) < 1n << (BITS[i] as bigint));
}

/** What an act says beside H. Accounts and tokens are named as `isEntityId` has it. */
export interface Terms {
  /** The nodes that can be given the act. It has a transaction for each, which is good at that node alone. */
  nodes: string[];
  /** The account that pays the ledger's fee, and signs after the buyer. */
  feePayer: string;
  /** The moment from which the act can land. With the fee's payer it is the transaction's id. */
  validStart: { seconds: bigint; nanos: number };
  /** For how many seconds from then it can land. */
  validDuration: bigint;
  /**
   * The highest fee its payer agrees to, in tinybars. Where a token is paid to an account that must first be opened for
   * it, that costs more than is said here.
   */
  maxFee: bigint;
  /** The token that is moved, or `HBAR`. */
  asset: string;
  /** The buyer's account, which signs. */
  from: string;
  to: string;
  /** In the token's smallest unit, or in tinybars. */
  amount: bigint;
}

/** What is signed for one node: the bytes of a transaction's body, and the signatures over them. */
export interface Body {
  node: string;
  bodyBytes: Uint8Array;
  signatures: Signature[];
}

/**
 * A signed act: its terms and H, and what was signed for each of its nodes. All its bodies have one transaction id, and
 * the ledger takes one id once: so whichever is sent, and however many, no more than one lands.
 */
export interface SignedAct extends Omit<Terms, "nodes"> {
  hash: Uint8Array;
  bodies: Body[];
}

interface Encoding<T> {
  decode: (bytes: Uint8Array) => T;
  encode: (value: T) => { finish: () => Uint8Array };
}
function encoded<T>(type: Encoding<T>, value: T): Uint8Array<ArrayBuffer> {
  return new Uint8Array(type.encode(value).finish());
}
// What bytes hold, when they are its one encoding: no field that is not known, none twice or out of order, no number
// that is 0, and none longer than it need be.
function decoded<T>(type: Encoding<T>, bytes: Uint8Array, name: string): T {
  const read = fromWire(type, bytes, name);
  if (!sameBytes(encoded(type, read), bytes)) {
    throw refused("bad-form", `the bytes are not ${name} in its one encoding`);
  }
  return read;
}

function numbersOf(value: string, name: string): string[] {
  const id = string(value, name);
  if (!isEntityId(id)) {
    throw refused("bad-form", `${name} is not shard.realm.num: ${id}`);
  }
  return id.split(".");
}
function account(id: string, name: string): object {
  const [shardNum, realmNum, accountNum] = numbersOf(id, name);
  return { shardNum, realmNum, accountNum };
}
function token(id: string, name: string): object {
  const [shardNum, realmNum, tokenNum] = numbersOf(id, name);
  return { shardNum, realmNum, tokenNum };
}
// The three numbers as one, by which the rail's own tools order the accounts of a transfer.
function place(id: string): bigint {
  return id.split(".").reduce((all, part, i) => (all << (BITS[i] as bigint)) | BigInt(part), 0n);
}

/**
 * The act a buyer is to sign: a transaction's body for each node of its terms, in their order, and alike but for the
 * node. A key signs each body by itself, as its bytes stand.
 */
export function buildAct(terms: Terms, h: Uint8Array): BuiltAct<Uint8Array<ArrayBuffer>[], Uint8Array<ArrayBuffer>[]> {
  object(terms, "the terms");
  const { nodes, feePayer, validStart, validDuration, maxFee, asset, from, to } = terms;
  object(validStart, "validStart");
  const amount = uint(terms.amount, 63, "amount");
  const accountAmounts = [
    { accountID: account(from, "from"), amount: `-${amount}` },
    { accountID: account(to, "to"), amount: `${amount}` },
  ];
  if (place(to) < place(from)) {
    accountAmounts.reverse();
  }
  const body = {
    transactionID: {
      transactionValidStart: {
        seconds: `${uint(validStart.seconds, 63, "validStart.seconds")}`,
        nanos: Number(uint(validStart.nanos, 31, "validStart.nanos")),
      },
      accountID: account(feePayer, "feePayer"),
    },
    transactionFee: `${uint(maxFee, 64, "maxFee")}`,
    transactionValidDuration: { seconds: `${uint(validDuration, 63, "validDuration")}` },
    memo: hashInPlace(h),
    cryptoTransfer:
      asset === HBAR
        ? { transfers: { accountAmounts } }
        : { transfers: {}, tokenTransfers: [{ token: token(asset, "asset"), transfers: accountAmounts }] },
  };
  const bodies = list(nodes, "nodes").map((node) => forNode(body, string(node, "a node")));
  readBodies(bodies);
  return { act: bodies, toSign: bodies };
}
function forNode(body: object, node: string): Uint8Array<ArrayBuffer> {
  const bytes = encoded(proto.TransactionBody, { ...body, nodeAccountID: account(node, "a node") });
  // A number that is 0 is left out of the ledger's one encoding, and is not there once it is read.
  return encoded(proto.TransactionBody, proto.TransactionBody.decode(bytes));
}

// The rail's own list of transactions, one for each body.
function listOf(bodies: Omit<Body, "node">[]): Uint8Array<ArrayBuffer> {
  const transactionList = bodies.map(({ bodyBytes, signatures }) => ({
    signedTransactionBytes: encoded(proto.SignedTransaction, {
      bodyBytes,
      sigMap: { sigPair: writeSignatures(signatures) },
    }),
  }));
  return encoded(proto.TransactionList, proto.TransactionList.create({ transactionList }));
}

/**
 * A signed act's bytes: the rail's own list of transactions, one for each node. `signatures` holds, in the order of the
 * bodies, those over each. A wallet's are read with `readSignatureMap`.
 */
export function encodeSignedAct(
  act: readonly Uint8Array[],
  signatures: readonly Signature[][],
): Uint8Array<ArrayBuffer> {
  if (list(signatures, "signatures").length !== list(act, "the act").length) {
    throw refused("bad-form", `there are signatures over ${signatures.length} bodies, and the act has ${act.length}`);
  }
  const signed = listOf(
    act.map((each, i) => ({ bodyBytes: bytes(each, `act[${i}]`), signatures: signatures[i] as Signature[] })),
  );
  decodeSignedAct(signed);
  return signed;
}

// The ledger's encoding leaves out a number that is 0.
function text(value: { toString: () => string } | null | undefined): string {
  return value?.toString() ?? "0";
}
function readAccount(id: proto.AccountID.$Properties | null | undefined, what: string): string {
  if (id?.accountNum == null) {
    throw refused("not-this-act", `${what} is not named by its number`);
  }
  return entity([text(id.shardNum), text(id.realmNum), text(id.accountNum)], what);
}
function entity(numbers: string[], what: string): string {
  const id = numbers.join(".");
  if (!isEntityId(id)) {
    throw refused("not-this-act", `${what} is ${id}`);
  }
  return id;
}

// The members a body of this act has. Whatever else stands in one is something more than the transfer.
const MEMBERS = [
  "transactionID",
  "nodeAccountID",
  "transactionFee",
  "transactionValidDuration",
  "memo",
  "cryptoTransfer",
];

// What a body says. Anything but one transfer of one asset from one account to one other, with H in the memo, is
// refused.
function readBody(bodyBytes: Uint8Array): Omit<Terms, "nodes"> & { node: string; hash: Uint8Array } {
  const body = decoded(proto.TransactionBody, bodyBytes, "a transaction's body");
  const more = Object.entries(body).find(
    ([member, value]) => !MEMBERS.includes(member) && !(Array.isArray(value) && value.length === 0),
  );
  if (more !== undefined || body.cryptoTransfer == null) {
    throw refused(
      "not-this-act",
      `the transaction is not one transfer and nothing else${more === undefined ? "" : `: it has ${more[0]}`}`,
    );
  }
  const id = body.transactionID;
  if (id == null || id.scheduled === true || text(id.nonce) !== "0") {
    throw refused(
      "not-this-act",
      "the transaction's id is that of a scheduled or a child transaction, or is not there",
    );
  }
  const { transfers, tokenTransfers } = body.cryptoTransfer;
  const ofHbar = transfers?.accountAmounts ?? [];
  const lists = [
    ...(ofHbar.length === 0 ? [] : [{ asset: HBAR, entries: ofHbar }]),
    ...(tokenTransfers ?? []).map((list) => {
      if ((list.nftTransfers ?? []).length > 0) {
        throw refused("not-this-act", "the transaction moves a token that is one of a kind");
      }
      if (list.expectedDecimals != null) {
        throw refused(
          "not-this-act",
          "the transfer holds only for a token of so many decimals, which the transfer does not show to be true",
        );
      }
      return {
        asset: entity(
          [text(list.token?.shardNum), text(list.token?.realmNum), text(list.token?.tokenNum)],
          "the token",
        ),
        entries: list.transfers ?? [],
      };
    }),
  ];
  const [moved] = lists;
  if (moved === undefined || lists.length > 1 || moved.entries.length !== 2) {
    throw refused("not-this-act", "the transaction does not move one asset from one account to one other");
  }
  const entries = moved.entries.map((entry) => {
    if (entry.isApproval === true || entry.preTxAllowanceHook != null || entry.prePostTxAllowanceHook != null) {
      throw refused("not-this-act", "an account is debited by an allowance or a hook, which it does not sign for");
    }
    return { id: readAccount(entry.accountID, "an account of the transfer"), amount: BigInt(text(entry.amount)) };
  });
  const out = entries.find(({ amount }) => amount < 0n);
  const into = entries.find(({ amount }) => amount > 0n);
  if (out === undefined || into === undefined || out.id === into.id || into.amount !== -out.amount) {
    throw refused("not-this-act", "what one account gives is not what one other account is given");
  }
  const validStart = {
    seconds: BigInt(text(id.transactionValidStart?.seconds)),
    nanos: Number(text(id.transactionValidStart?.nanos)),
  };
  const validDuration = BigInt(text(body.transactionValidDuration?.seconds));
  if (validStart.seconds < 0n || validStart.nanos < 0 || validStart.nanos > 999_999_999 || validDuration < 0n) {
    throw refused("not-this-act", "the time in which the transaction is valid is none");
  }
  return {
    hash: hashIn(body.memo),
    node: readAccount(body.nodeAccountID, "the node"),
    feePayer: readAccount(id.accountID, "the fee payer"),
    validStart,
    validDuration,
    maxFee: BigInt(text(body.transactionFee)),
    asset: moved.asset,
    from: out.id,
    to: into.id,
    amount: into.amount,
  };
}

function hashIn(memo: string): Uint8Array {
  let hash: Uint8Array | null;
  try {
    hash = readHashLcpString(memo);
  } catch (error) {
    throw refused("no-hash", `the memo is not H: ${shown(memo)}`, error);
  }
  if (hash === null || hashInPlace(hash) !== memo) {
    throw refused("no-hash", `the memo is not H as lcp:sha256:0x and 64 lowercase hex digits: ${shown(memo)}`);
  }
  return hash;
}

// What the bodies of one act say: the same, but for the node, of which each is named once.
function readBodies(bodies: readonly Uint8Array[]): Terms & { hash: Uint8Array } {
  const read = bodies.map(readBody);
  const [first] = read;
  if (first === undefined) {
    throw refused("not-this-act", "the list holds no transaction");
  }
  const nodes = read.map(({ node }) => node);
  if (new Set(nodes).size !== nodes.length) {
    throw refused("not-this-act", "two of the transactions are for one node");
  }
  const { node, ...said } = first;
  // With one node in them all, the bodies must be one.
  const alike = new Set(bodies.map((bytes) => toHex(forNode(proto.TransactionBody.decode(bytes), node)))).size === 1;
  if (!alike) {
    throw refused("not-this-act", "the transactions differ in more than the node each is for");
  }
  return { ...said, nodes };
}

/**
 * What a signed act's bytes say of the payment: the rail's own list of transactions, which its buyer has signed for
 * each of one or more nodes. Its bodies must say the same but for the node. The signatures are read, and not checked.
 */
export function decodeSignedAct(bytes: Uint8Array): SignedAct {
  const own = actBytes(bytes);
  const { transactionList } = decoded(proto.TransactionList, own, "a list of transactions");
  const signed = transactionList.map(({ signedTransactionBytes }) => {
    const one = new Uint8Array(signedTransactionBytes ?? []);
    const { bodyBytes, sigMap } = decoded(proto.SignedTransaction, one, "a signed transaction");
    return { bodyBytes: new Uint8Array(bodyBytes), sigMap };
  });
  const { nodes, ...said } = readBodies(signed.map(({ bodyBytes }) => bodyBytes));
  const bodies = signed.map(({ bodyBytes, sigMap }, i) => ({
    node: nodes[i] as string,
    bodyBytes,
    signatures: readSignatures(sigMap?.sigPair),
  }));
  if (!sameBytes(listOf(bodies), own)) {
    throw refused("bad-form", "the bytes are not a signed act in its one encoding");
  }
  return { ...said, bodies };
}

/**
 * H, the account that the act debits and the account it pays. A signature that is not that of the key beside it is
 * refused, and so is a body that nobody signed. Whether those keys are the account's own is not claimed, since an
 * account of this rail does not say its key: only the ledger does (`isActSignedBy`). An act of this rail does not show
 * for which of its networks it was signed.
 */
export async function readSignedAct(bytes: Uint8Array, network: string): Promise<ReadSignedAct<SignedAct>> {
  ownNetwork(network, isNetwork);
  const act = decodeSignedAct(bytes);
  const { hash, from, to, bodies } = act;
  for (const { node, bodyBytes, signatures } of bodies) {
    if (signatures.length === 0 || !signatures.every((each) => isSignatureOver(bodyBytes, each))) {
      throw refused("wrong-signer", `what stands for the node ${node} is not signed by the keys beside it`);
    }
  }
  return { hash, signer: from, named: to, proved: false, act };
}

/**
 * Whether an account's key, as the ledger has it (`readKey`), signed every body of a signed act, and nobody else did.
 * Each body is signed by itself, and any of them can be sent. This is what is left to see of an act on this rail once its
 * signer's key was read on the ledger.
 */
export function isActSignedBy(bytes: Uint8Array, key: Key): boolean {
  return decodeSignedAct(bytes).bodies.every(({ bodyBytes, signatures }) => isSignedBy(key, bodyBytes, signatures));
}
