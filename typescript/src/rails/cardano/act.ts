// The act a buyer signs on this rail: a whole transaction that pays, with H in its metadata. Its buyer makes it, signs
// it and pays its fee, and whoever sends it changes nothing in it.
import { ed25519 } from "@noble/curves/ed25519.js";
import { blake2b } from "@noble/hashes/blake2.js";
import { readHashLcpString, writeHashLcpString } from "@integraledger/lcp-core";
import { actBytes, ownNetwork, type BuiltAct } from "../../shared/act.js";
import { fromHex, toHex } from "../../shared/bytes.js";
import { bytes, decimal, isWritten, list, object, string, uint } from "../../shared/members.js";
import { refused } from "../../shared/refusal.js";
import { NETWORKS, isNetwork, readAddress, writeAddress } from "./address.js";
import { SIMPLE, givesLength, membersOf, readCbor, writeCbor, type Cbor, type Writable } from "./cbor.js";

/**
 * Where H rides in a signed act on this rail: in the transaction's metadata, as the message that CIP-20 defines, so
 * that any explorer shows it. The metadata stands beside what is signed, and what is signed holds its hash: the ledger
 * takes no transaction whose metadata was taken away or changed. A text there is 64 bytes at most, so H's string form
 * stands in two lines.
 */
export const H_PLACE = { label: 674, member: "msg", lines: ["lcp:sha256:0x", "<the 64 hex digits of H>"] } as const;

/** H as it is written in its place: what a wallet's library is given as metadata under the label. */
export function hashInPlace(h: Uint8Array): { msg: [string, string] } {
  const written = writeHashLcpString(h);
  return { msg: [written.slice(0, H_PLACE.lines[0].length), written.slice(H_PLACE.lines[0].length)] };
}

/** The ledger's own coin. */
export const COIN = "lovelace";

/** Whether this is a token's name: its policy and its own name, in hex, with a point between. */
export function isToken(name: string): boolean {
  return isWritten(name, /^[0-9a-f]{56}\.([0-9a-f]{2}){0,32}$/);
}

/** What an output holds, by the asset's name: the coin, which every output holds, and each token. */
export type Holds = Record<string, bigint>;

/** What an act says beside H: that what its inputs hold goes to its outputs, less the fee. */
export interface Terms {
  /** What it spends, each as `<the transaction's id>#<the output's place>`. */
  inputs: string[];
  /** Whom it pays, and how much. The buyer's change is one of them. */
  outputs: { address: string; holds: Holds }[];
  fee: bigint;
  /** The first slot in which it can no longer land. */
  validUntil: bigint;
  /** The first slot in which it can land, where it says one. */
  validFrom?: bigint;
}

/** One output of a signed act, with the size of its own bytes and of what it holds, by which the ledger judges it. */
export interface Output {
  address: string;
  holds: Holds;
  size: number;
  valueSize: number;
}

/** A signed act. */
export interface SignedAct extends Terms {
  /** The transaction's id, in hex: the hash of what is signed. The ledger takes one transaction of an id once. */
  id: string;
  hash: Uint8Array;
  outputs: Output[];
  /** The hashes of the keys that signed it, in hex. An address of this rail names its key by that hash. */
  signers: string[];
  /** The size of the whole of it, by which the ledger sets the least fee. */
  size: number;
}

/** One key's signature of an act: the key itself, of 32 bytes, and its 64. */
export interface Signature {
  key: Uint8Array;
  signature: Uint8Array;
}

/**
 * H, who signed and whom the act pays. This rail differs from the others in one thing: a transaction may be signed by
 * several keys, of which it says only the hashes, and pays several addresses, of which one is the buyer's own for its
 * change. So both are lists.
 */
export interface ReadSignedAct {
  hash: Uint8Array;
  signers: string[];
  named: string[];
  proved: boolean;
  /** All that the act says, as `decodeSignedAct` gives it. */
  act: SignedAct;
}

const hashOf = (bytes: Uint8Array, length: 28 | 32): Uint8Array => blake2b(bytes, { dkLen: length });

const no = (what: string): Error => refused("not-this-act", `the transaction ${what}`);
function whole(value: Cbor | undefined, what: string): bigint {
  if (value?.kind !== "integer" || value.value < 0n) throw no(`has no ${what}`);
  return value.value;
}
// A node reads no bytes in parts but in the metadata.
function bytesIn(value: Cbor | undefined, what: string): Uint8Array {
  if (value?.kind !== "bytes" || !givesLength(value)) throw no(`has no ${what}, in one part`);
  return value.value;
}
function bytesOf(value: Cbor | undefined, length: number, what: string): Uint8Array {
  const bytes = bytesIn(value, what);
  if (bytes.length !== length) throw no(`has no ${what} of ${length} bytes`);
  return bytes;
}
function listOf(value: Cbor | undefined, what: string): Cbor[] {
  if (value?.kind !== "array") throw no(`has no list of ${what}`);
  return value.items;
}
// A set is a list, and since Conway one that says so by a tag.
const SET = 258n;
const setOf = (value: Cbor | undefined, what: string): Cbor[] =>
  listOf(value?.kind === "tag" && value.tag === SET ? value.item : value, what);
// A list of so many items that gives its length, as a node wants it of these; else undefined.
const listOfJust = (count: number, value: Cbor | undefined): Cbor[] | undefined =>
  value?.kind === "array" && givesLength(value) && value.items.length === count ? value.items : undefined;
function only(members: Map<bigint | string, Cbor>, allowed: readonly bigint[], what: string): void {
  const other = [...members.keys()].find((key) => typeof key !== "bigint" || !allowed.includes(key));
  if (other !== undefined) throw no(`${what} ${other}, and an act does nothing but pay`);
}

function outputOf(item: Cbor): Output {
  // Two forms stand side by side on the ledger: a list, and a map by number. A third part of either is a datum or a
  // script.
  const [address, value, ...more] =
    item.kind === "array"
      ? item.items
      : ((members) => (only(members, [0n, 1n], "has an output with a member"), [members.get(0n), members.get(1n)]))(
          membersOf(item, "an output"),
        );
  if (more.length > 0) throw no("has an output that holds something beside value");
  const to = writeAddress(bytesIn(address, "address in an output"));
  const [coin, tokens] = listOfJust(2, value) ?? [value, undefined];
  const holds: Record<string, bigint> = { [COIN]: whole(coin, "amount of coin in an output") };
  if (tokens !== undefined) {
    if (tokens.kind !== "map") throw no("has an output whose tokens are no map");
    const policies = new Set<string>();
    for (const [by, names] of tokens.entries) {
      const policy = toHex(bytesOf(by, 28, "policy"));
      if (names.kind !== "map" || names.entries.length === 0 || policies.has(policy))
        throw no(`has an output with a policy ${policy} that has no tokens, or is there twice`);
      policies.add(policy);
      for (const [name, amount] of names.entries) {
        const token = `${policy}.${toHex(bytesIn(name, "name of a token"))}`;
        if (!isToken(token) || token in holds)
          throw no(`has an output with a token ${token} that is no token, or is there twice`);
        holds[token] = whole(amount, `amount of ${token}`);
        if (holds[token] === 0n) throw no(`has an output with nothing of the token ${token}`);
      }
    }
  }
  return { address: to, holds, size: item.raw.length, valueSize: value?.raw.length ?? 0 };
}

// The metadata, in each of the three forms the ledger takes, where nothing stands beside it.
const WITH_SCRIPTS = 259n;
function metadataIn(beside: Cbor): Cbor {
  if (beside.kind === "tag" && beside.tag === WITH_SCRIPTS) {
    const members = membersOf(beside.item, "what stands beside the transaction");
    only(members, [0n], "has beside it a member");
    return members.get(0n) ?? beside;
  }
  const [metadata, scripts] = listOfJust(2, beside) ?? [];
  return metadata !== undefined && scripts?.kind === "array" && scripts.items.length === 0 ? metadata : beside;
}
// What the ledger lets metadata hold, under whatever label: whole numbers, lists, maps, and texts and bytes of no more
// than 64 bytes.
function isMetadata(value: Cbor): boolean {
  if (value.kind === "array") return value.items.every(isMetadata);
  if (value.kind === "map") return value.entries.flat().every(isMetadata);
  if (value.kind === "text") return new TextEncoder().encode(value.value).length <= 64;
  return value.kind === "integer" || (value.kind === "bytes" && value.value.length <= 64);
}
function hashIn(beside: Cbor): Uint8Array {
  const none = (what: string, cause?: unknown): Error =>
    refused("no-hash", `the transaction does not carry H: ${what}`, cause);
  const metadata = metadataIn(beside);
  const labels = metadata.kind === "map" ? membersOf(metadata, "the metadata") : undefined;
  if (
    labels !== undefined &&
    (![...labels.keys()].every((label) => typeof label === "bigint" && label >= 0n) || !isMetadata(metadata))
  )
    throw no("has metadata that no ledger takes");
  const message = labels?.get(BigInt(H_PLACE.label));
  if (message === undefined) throw none(`its metadata has no label ${H_PLACE.label}`);
  const members = message.kind === "map" ? membersOf(message, `label ${H_PLACE.label}`) : undefined;
  const lines = members?.get(H_PLACE.member);
  if (members?.size !== 1 || lines?.kind !== "array")
    throw none(`label ${H_PLACE.label} holds something other than a member ${H_PLACE.member} with a list of lines`);
  const texts = lines.items.map((line) => (line.kind === "text" ? line.value : undefined));
  if (texts.length !== 2 || texts[0] !== H_PLACE.lines[0])
    throw none(`its message is not two lines, ${H_PLACE.lines[0]} and H's digits`);
  let h: Uint8Array | null;
  try {
    h = readHashLcpString(texts.join(""));
  } catch (error) {
    throw none("the second line of its message is not H's digits", error);
  }
  if (h === null) throw none("its message is not H");
  return h;
}

// What a body may hold, by the number of each: every other member moves value that inputs and outputs do not show, or
// lets the ledger take the transaction and not do what it says.
const BODY = {
  inputs: 0n,
  outputs: 1n,
  fee: 2n,
  validUntil: 3n,
  metadataHash: 7n,
  validFrom: 8n,
  network: 15n,
} as const;
const SIGNATURES = 0n;
// The ledger numbers the outputs of one transaction in so many bits.
const PLACE_BITS = 16;

/** What a body says, with the metadata that stands beside it. */
function readBody(signed: Cbor, beside: Cbor): Omit<SignedAct, "signers" | "size"> & { network?: bigint } {
  const body = membersOf(signed, "what is signed");
  only(body, Object.values(BODY), "holds a member");
  const inputs = setOf(body.get(BODY.inputs), "inputs").map((input) => {
    const [of, place, ...more] = input.kind === "array" ? input.items : [];
    const at = whole(place, "input's place");
    if (more.length > 0 || at >> BigInt(PLACE_BITS) !== 0n) throw no("has an input that is no output of another");
    return `${toHex(bytesOf(of, 32, "input's transaction"))}#${at}`;
  });
  if (inputs.length === 0 || new Set(inputs).size !== inputs.length) throw no("spends nothing, or one thing twice");
  const outputs = listOf(body.get(BODY.outputs), "outputs").map(outputOf);
  if (outputs.length === 0) throw no("pays no one");
  // The metadata counts only by the hash of it that was signed.
  if (beside.kind === "simple") throw refused("no-hash", "the transaction does not carry H: it has no metadata");
  if (toHex(bytesOf(body.get(BODY.metadataHash), 32, "hash of its metadata")) !== toHex(hashOf(beside.raw, 32))) {
    throw refused("no-hash", "the metadata beside the transaction is not what its signer signed for");
  }
  const [validFrom, network] = [body.get(BODY.validFrom), body.get(BODY.network)];
  return {
    id: toHex(hashOf(signed.raw, 32)),
    hash: hashIn(beside),
    inputs,
    outputs,
    fee: whole(body.get(BODY.fee), "fee"),
    validUntil: whole(body.get(BODY.validUntil), "time after which it can no longer land"),
    ...(validFrom === undefined ? {} : { validFrom: whole(validFrom, "time before which it cannot land") }),
    ...(network === undefined ? {} : { network: whole(network, "network") }),
  };
}

function partsOf(bytes: Uint8Array): [signed: Cbor, witnesses: Cbor, beside: Cbor] {
  const [signed, witnesses, takes, beside] = listOfJust(4, readCbor(bytes)) ?? [];
  if (signed === undefined || witnesses === undefined || beside === undefined) {
    throw no("is not in the four parts of a transaction");
  }
  if (takes?.kind !== "simple" || takes.value !== SIMPLE.true) throw no("says of itself that it fails");
  return [signed, witnesses, beside];
}

function signaturesIn(witnesses: Cbor): Signature[] {
  const held = membersOf(witnesses, "its witnesses");
  only(held, [SIGNATURES], "has a witness of a kind");
  return setOf(held.get(SIGNATURES), "signatures").map((witness) => {
    const [key, signature, ...more] = witness.kind === "array" ? witness.items : [];
    if (more.length > 0) throw no("has a signature that is not a key and what it signed");
    return { key: bytesOf(key, 32, "key"), signature: bytesOf(signature, 64, "signature") };
  });
}

/** The signatures in what a wallet's `signTx` gives back (CIP-30), which is a set of witnesses and no transaction. */
export function readWitnessSet(bytes: Uint8Array): Signature[] {
  return signaturesIn(readCbor(actBytes(bytes)));
}

function outputToWrite(output: unknown, at: number): Writable {
  const { address, holds } = object(output, `outputs[${at}]`);
  const { [COIN]: coin, ...tokens } = object(holds, `outputs[${at}].holds`);
  const policies = new Map<string, Map<Uint8Array, bigint>>();
  for (const [token, amount] of Object.entries(tokens)) {
    if (!isToken(token)) throw refused("bad-form", `outputs[${at}] holds ${token}, which is no token's name`);
    const [policy = "", name = ""] = token.split(".");
    const names = policies.get(policy) ?? new Map<Uint8Array, bigint>();
    policies.set(policy, names.set(fromHex(name), uint(amount, 64, `outputs[${at}]'s ${token}`)));
  }
  const held = uint(coin, 64, `outputs[${at}]'s ${COIN}`);
  const assets = new Map([...policies].map(([policy, names]) => [fromHex(policy), names]));
  return [readAddress(string(address, `outputs[${at}].address`)).bytes, assets.size === 0 ? held : [held, assets]];
}

const INPUT = /^([0-9a-f]{64})#(0|[1-9][0-9]*)$/;
function inputToWrite(input: unknown, at: number): Writable {
  const [, id, place] = INPUT.exec(string(input, `inputs[${at}]`)) ?? [];
  if (id === undefined || place === undefined)
    throw refused("bad-form", `inputs[${at}] is not a transaction's id and an output's place`);
  return [fromHex(id), uint(decimal(place, `inputs[${at}]'s place`), PLACE_BITS, `inputs[${at}]'s place`)];
}

/**
 * The act a buyer is to sign. `act` is a whole transaction with no signature in it yet, as a wallet's `signTx` takes it
 * (CIP-30), and `toSign` is its id, which a key signs. What the inputs hold, how much the fee must be and how much coin
 * an output must hold are the ledger's to say, and are not looked at here.
 */
export function buildAct(terms: Terms, h: Uint8Array): BuiltAct<Uint8Array<ArrayBuffer>> {
  object(terms, "the terms");
  const { inputs, outputs, fee, validUntil, validFrom } = terms;
  const metadata = writeCbor(new Map([[BigInt(H_PLACE.label), new Map([[H_PLACE.member, hashInPlace(h).msg]])]]));
  const body = writeCbor(
    new Map<bigint, Writable>([
      [BODY.inputs, { tag: SET, item: list(inputs, "inputs").map(inputToWrite) }],
      [BODY.outputs, list(outputs, "outputs").map(outputToWrite)],
      [BODY.fee, uint(fee, 64, "fee")],
      [BODY.validUntil, uint(validUntil, 64, "validUntil")],
      [BODY.metadataHash, hashOf(metadata, 32)],
      ...(validFrom === undefined ? [] : [[BODY.validFrom, uint(validFrom, 64, "validFrom")] as const]),
    ]),
  );
  const { id } = readBody(readCbor(body), readCbor(metadata));
  return { act: writeCbor([{ raw: body }, new Map(), true, { raw: metadata }]), toSign: fromHex(id) };
}

/** A signed act's bytes: the transaction with the signatures of the keys that hold what it spends. */
export function encodeSignedAct(act: Uint8Array, signatures: readonly Signature[]): Uint8Array<ArrayBuffer> {
  const [signed, , beside] = partsOf(actBytes(act));
  const pairs = list(signatures, "the signatures").map((each, i) => {
    const { key, signature } = object(each, `signatures[${i}]`);
    return [bytes(key, `signatures[${i}].key`, 32), bytes(signature, `signatures[${i}].signature`, 64)];
  });
  const made = writeCbor([{ raw: signed.raw }, new Map([[SIGNATURES, pairs]]), true, { raw: beside.raw }]);
  decodeSignedAct(made);
  return made;
}

function decoded(bytes: Uint8Array): SignedAct & { network?: bigint; signatures: Signature[] } {
  const own = actBytes(bytes);
  const [signed, witnesses, beside] = partsOf(own);
  const signatures = signaturesIn(witnesses);
  const signers = signatures.map(({ key }) => toHex(hashOf(key, 28)));
  if (signers.length === 0 || new Set(signers).size !== signers.length)
    throw no("is signed by no key, or by one twice");
  return { ...readBody(signed, beside), signers, size: own.length, signatures };
}

/**
 * What a signed act's bytes say of the payment: a whole transaction that pays and does nothing else, with H in its
 * metadata and a time after which it can no longer land. No signature is checked. Who holds what it spends is on the
 * ledger alone, and is not said here. What the metadata holds beside H is not given.
 *
 * What is in a form that no node of this rail reads is no act: it could never land, and whoever counted on it would
 * wait for nothing. With a script the ledger can take a transaction, keep its id, and give what it pays to no one: so
 * one with a script, or with anything that only a script needs, is no act.
 */
export function decodeSignedAct(bytes: Uint8Array): SignedAct {
  const { network: _, signatures: __, ...act } = decoded(bytes);
  return act;
}

// A node checks a signature more strictly than this library, which lets its two points have a part outside the group
// that every honest key and signature is of. Such a signature is good here and bad there, and who holds the key can
// make one at will.
function isSound(point: Uint8Array): boolean {
  const read = ed25519.ExtendedPoint.fromHex(point);
  return !read.isSmallOrder() && read.isTorsionFree();
}

/**
 * H, the keys that signed and the addresses that are paid, with every signature checked and everything that names a
 * network held to this one. That names only whether it is the main network: an act for one test network reads as well
 * for the other. That its signers hold what it spends is not checked: only the ledger says it.
 */
export async function readSignedAct(bytes: Uint8Array, network: string): Promise<ReadSignedAct> {
  ownNetwork(network, isNetwork);
  const { signatures, network: written, ...act } = decoded(bytes);
  const { id, hash, signers, outputs } = act;
  const number = NETWORKS[network];
  const named = outputs.map(({ address }) => address);
  const elsewhere = named.find((address) => readAddress(address).network !== number);
  if (written !== undefined && written !== BigInt(number as number)) {
    throw refused("wrong-network", `the transaction is for the network ${written}, and ${network} is ${number}`);
  }
  if (elsewhere !== undefined) {
    throw refused("wrong-network", `the transaction pays ${elsewhere}, which is no address of ${network}`);
  }
  for (const { key, signature } of signatures) {
    const good = ed25519.verify(signature, fromHex(id), key, { zip215: false });
    if (!good || ![key, signature.subarray(0, 32)].every(isSound)) {
      throw refused(
        "wrong-signer",
        `the signature beside the key ${toHex(key)} is not that key's over this transaction`,
      );
    }
  }
  return { hash, signers, named, proved: true, act };
}
