// The act a buyer signs on this rail: a Payment that carries H, whose fee the buyer pays. Whoever holds its bytes can
// send it, and can change nothing in it.
import { readHashBytes, writeHashBytes } from "@integraledger/lcp-core";
import { decode, encode, encodeForSigning } from "ripple-binary-codec";
import { actBytes, ownNetwork, type BuiltAct, type ReadSignedAct } from "../../shared/act.js";
import { fromHex, sameBytes, toHex } from "../../shared/bytes.js";
import { bytes, decimal, object, string, uint } from "../../shared/members.js";
import { refused, shown } from "../../shared/refusal.js";
import { KEY_LENGTH, account, addressOf, isNetwork, isSignatureOver } from "./accounts.js";

/** Where H rides in a signed act on this rail: its 32 bytes, in the field a Payment has for what it pays. */
export const H_PLACE = { transaction: "Payment", field: "InvoiceID" } as const;

/** H as it is written in its place, in the ledger's JSON: its hexadecimal digits, in capitals. */
export function hashInPlace(h: Uint8Array): string {
  return digitsOf(writeHashBytes(h));
}

/** An amount as the ledger's JSON writes it: XRP in drops, or a value of a currency that an account issues. */
export type Amount = string | { currency: string; issuer: string; value: string };

/** What an act says beside H. */
export interface Terms {
  /** The buyer's account, which pays the amount and the ledger's fee. */
  from: string;
  /** For whom at the account that pays, where the payer says so. */
  sourceTag?: number;
  to: string;
  /** For whom at the account paid, where the payer says so. */
  destinationTag?: number;
  amount: Amount;
  /** The most the payer gives for it, where that is said. */
  sendMax?: Amount;
  /** In drops. */
  fee: bigint;
  /**
   * The one thing the act uses up: the next number of its account's, or a number that the account has set aside as a
   * ticket.
   */
  number: number;
  byTicket: boolean;
  /** The last ledger in which the act can land. */
  lastLedger: number;
  /** The key that signs, in the 33 bytes by which the ledger writes one. It is part of what is signed. */
  publicKey: Uint8Array;
}

/** A signed act: its terms, H, and the signature. */
export interface SignedAct extends Terms {
  hash: Uint8Array;
  signature: Uint8Array;
}

type Json = Record<string, unknown>;
const digitsOf = (bytes: Uint8Array): string => toHex(bytes).toUpperCase();
const jsonOf = (act: Uint8Array): Json => decode(digitsOf(act));

// A value of an issued currency, in digits. It has many written forms, and the ledger one.
const VALUE = /^[0-9]+(\.[0-9]+)?(e[+-]?[0-9]{1,3})?$/i;

// All the XRP that there ever was, in drops.
const ALL_DROPS = 10n ** 17n;
function dropsToWrite(value: unknown, name: string): string {
  const drops = uint(value, 64, name);
  if (drops > ALL_DROPS) {
    throw refused("out-of-range", `${name} is ${drops} drops, and there are ${ALL_DROPS}`);
  }
  return drops.toString();
}

// Each member is looked at before the ledger's own library has it: that takes an empty text for an account, and a
// hexadecimal number for an amount.
function amountToWrite(amount: unknown, name: string): Amount | undefined {
  if (amount === undefined) return undefined;
  if (typeof amount === "string") return dropsToWrite(decimal(amount, name), name);
  const { currency, issuer, value } = object(amount, name);
  if (!VALUE.test(string(value, `${name}.value`))) {
    throw refused("bad-form", `${name}.value is not a number in decimal digits: ${shown(value)}`);
  }
  return {
    currency: string(currency, `${name}.currency`),
    issuer: account(issuer, `${name}.issuer`),
    value: value as string,
  };
}
const numberToWrite = (value: number | undefined, name: string): number | undefined =>
  value === undefined ? undefined : Number(uint(value, 32, name));

// A member that is undefined is left out.
function written(payment: Json): Uint8Array<ArrayBuffer> {
  try {
    return fromHex(encode(payment));
  } catch (error) {
    throw refused("bad-form", `the ledger cannot write this ${H_PLACE.transaction}`, error);
  }
}

// What a key signs of an act, signed already or not: all of it but the signature, behind the ledger's own four bytes.
const messageOf = (act: Uint8Array): Uint8Array<ArrayBuffer> => fromHex(encodeForSigning(jsonOf(act)));

/**
 * The act a buyer is to sign. `act` is the Payment in the ledger's own bytes, with no signature in it yet. `toSign` is
 * what the key signs, as the ledger's own library takes it: an ed25519 key signs these bytes, and a secp256k1 key the
 * first half of their SHA-512. A wallet that signs a Payment in JSON is given `hashInPlace(h)` as its InvoiceID
 * instead.
 */
export function buildAct(terms: Terms, h: Uint8Array): BuiltAct<Uint8Array<ArrayBuffer>> {
  object(terms, "the terms");
  const number = numberToWrite(terms.number, "number");
  if (typeof terms.byTicket !== "boolean") {
    throw refused("wrong-type", "byTicket is not true or false");
  }
  const act = written({
    TransactionType: H_PLACE.transaction,
    Account: account(terms.from, "from"),
    SourceTag: numberToWrite(terms.sourceTag, "sourceTag"),
    Destination: account(terms.to, "to"),
    DestinationTag: numberToWrite(terms.destinationTag, "destinationTag"),
    Amount: amountToWrite(terms.amount, "amount"),
    SendMax: amountToWrite(terms.sendMax, "sendMax"),
    Fee: dropsToWrite(terms.fee, "fee"),
    ...(terms.byTicket ? { Sequence: 0, TicketSequence: number } : { Sequence: number }),
    LastLedgerSequence: numberToWrite(terms.lastLedger, "lastLedger"),
    [H_PLACE.field]: hashInPlace(h),
    SigningPubKey: digitsOf(bytes(terms.publicKey, "publicKey", KEY_LENGTH)),
  });
  readPayment(act, UNSIGNED);
  return { act, toSign: messageOf(act) };
}

/** A signed act's bytes: the Payment as the ledger writes it, with the signature of the key it names. */
export function encodeSignedAct(act: Uint8Array, signature: Uint8Array): Uint8Array<ArrayBuffer> {
  const own = actBytes(act, LONGEST);
  readPayment(own, UNSIGNED);
  const signed = written({ ...jsonOf(own), TxnSignature: digitsOf(bytes(signature, "the signature")) });
  decodeSignedAct(signed);
  return signed;
}

// Every field an act may have. Any other can change what is paid, by whom, or when it can land.
const UNSIGNED = [
  "TransactionType",
  "Account",
  "Destination",
  "Amount",
  "Fee",
  "Sequence",
  "LastLedgerSequence",
  "InvoiceID",
  "SigningPubKey",
];
const SIGNED = [...UNSIGNED, "TxnSignature"];
const MAY = ["Flags", "DestinationTag", "SourceTag", "SendMax", "TicketSequence"];
// What an act of all these fields has at the most: 3 bytes of its type, 22 for each of two accounts, 49 for each of two
// amounts, 9 for the fee, 34 for H, 35 for the key, 74 for its signature, and 32 for the six numbers.
const LONGEST = 329;
// The one flag that changes nothing. Older wallets set it.
const CANONICAL_SIGNATURE = 0x80000000;

// Of nothing less than nothing, and of no issued currency that calls itself the ledger's own.
function amountIn(value: unknown, field: string): Amount {
  if (typeof value === "string" && !value.startsWith("-")) {
    return value;
  }
  const { currency, issuer, value: of, ...more } = typeof value === "string" ? {} : (value as Json);
  if (
    typeof currency !== "string" ||
    typeof issuer !== "string" ||
    typeof of !== "string" ||
    of.startsWith("-") ||
    currency === "XRP" ||
    Object.keys(more).length > 0
  ) {
    throw refused("not-this-act", `its ${field} is neither XRP nor a currency that an account issues`);
  }
  return { currency, issuer, value: of };
}

/**
 * What bytes say that are one Payment with H in it, for one key to sign, that ends at a ledger it names. `must` is what
 * it has to hold. Anything else is refused. So are bytes that the ledger would write in another way: it names an act by
 * the bytes it writes itself, and one act would have two names.
 */
function readPayment(bytes: Uint8Array, must: readonly string[]): Terms & { hash: Uint8Array } {
  let json: Json;
  let again: Uint8Array;
  try {
    json = jsonOf(bytes);
    again = fromHex(encode(json));
  } catch (error) {
    throw refused("bad-form", "the bytes are not a transaction", error);
  }
  if (!sameBytes(again, bytes)) {
    throw refused("bad-form", "the bytes are not the ones the ledger writes for this transaction");
  }
  if (json["TransactionType"] !== H_PLACE.transaction) {
    throw refused(
      "not-this-act",
      `the transaction is a ${shown(json["TransactionType"])}, not a ${H_PLACE.transaction}`,
    );
  }
  if (json[H_PLACE.field] === undefined) {
    throw refused("no-hash", `the ${H_PLACE.transaction} has no ${H_PLACE.field}, where H is`);
  }
  const lacking = must.filter((field) => json[field] === undefined);
  const beside = Object.keys(json).filter((field) => !must.includes(field) && !MAY.includes(field));
  if (lacking.length > 0 || beside.length > 0) {
    throw refused(
      "not-this-act",
      `the ${H_PLACE.transaction} ${[...lacking.map((field) => `has no ${field}`), ...beside.map((field) => `has ${field}`)].join(" and ")}`,
    );
  }
  const { Flags: flags = 0, Sequence: sequence, TicketSequence: ticket, Fee: fee } = json;
  if (flags !== 0 && flags !== CANONICAL_SIGNATURE) {
    throw refused("not-this-act", `its Flags are ${shown(flags)}: one of them changes what is paid`);
  }
  if ((sequence === 0) !== (ticket !== undefined)) {
    throw refused("not-this-act", "it uses neither the next number of its account alone, nor a ticket alone");
  }
  if (typeof fee !== "string") {
    throw refused("not-this-act", "its Fee is not in XRP");
  }
  const publicKey = fromHex(json["SigningPubKey"] as string);
  if (publicKey.length !== KEY_LENGTH) {
    throw refused("not-this-act", "it is not signed by one key");
  }
  return {
    from: json["Account"] as string,
    ...(json["SourceTag"] === undefined ? {} : { sourceTag: json["SourceTag"] as number }),
    to: json["Destination"] as string,
    ...(json["DestinationTag"] === undefined ? {} : { destinationTag: json["DestinationTag"] as number }),
    amount: amountIn(json["Amount"], "Amount"),
    ...(json["SendMax"] === undefined ? {} : { sendMax: amountIn(json["SendMax"], "SendMax") }),
    fee: BigInt(fee),
    number: (ticket ?? sequence) as number,
    byTicket: ticket !== undefined,
    lastLedger: json["LastLedgerSequence"] as number,
    hash: readHashBytes(fromHex(json[H_PLACE.field] as string)),
    publicKey,
  };
}

/**
 * What a signed act's bytes say of the payment. No signature is checked. A transaction that is anything but one Payment
 * with H in it is refused.
 */
export function decodeSignedAct(bytes: Uint8Array): SignedAct {
  const own = actBytes(bytes, LONGEST);
  return { ...readPayment(own, SIGNED), signature: fromHex(jsonOf(own)["TxnSignature"] as string) };
}

/**
 * H, the account that signed and the account the act pays, with the signature checked against the key that the act
 * names. `proved` says whether that key is the one that the account's address was made of. Whether the account has
 * barred it since, or lets another key sign, the ledger alone says: `addressOf` of the key is what to look for there.
 * An act of this rail does not show for which of its networks it was signed.
 */
export async function readSignedAct(bytes: Uint8Array, network: string): Promise<ReadSignedAct<SignedAct>> {
  ownNetwork(network, isNetwork);
  const act = decodeSignedAct(bytes);
  const { hash, from, to, publicKey, signature } = act;
  if (!isSignatureOver(messageOf(bytes), publicKey, signature)) {
    throw refused("wrong-signer", "the signature is not that of the key it names over this transaction");
  }
  return { hash, signer: from, named: to, proved: addressOf(publicKey) === from, act };
}
