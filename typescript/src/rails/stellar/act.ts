// The act a buyer signs on this rail: the authorization of one token transfer, with H under it. Whoever sends it makes
// a transaction of its own around it, and pays the ledger's fee.
import { StrKey, buildAuthorizationEntryPreimage, hash, xdr } from "@stellar/stellar-sdk/base";
import { readHashBytes, writeHashBytes } from "@integraledger/lcp-core";
import { actBytes, ownNetwork, type BuiltAct, type ReadSignedAct } from "../../shared/act.js";
import { fromHex, sameBytes, toHex } from "../../shared/bytes.js";
import { string, uint } from "../../shared/members.js";
import { refused } from "../../shared/refusal.js";
import { PASSPHRASES, isNetwork, isSignatureOver } from "./accounts.js";

/**
 * Where H rides in a signed act on this rail. The buyer signs an authorization of one call, the token's `transfer`.
 * Under it stands a second call, by the name `lcp`, with H as its one argument. Nothing ever makes that call, and the
 * token has none of that name. But it is in what the buyer signed, so the ledger takes no transfer from which it was
 * taken away or in which it was changed.
 */
export const H_PLACE = { under: "transfer", call: "lcp", argument: "bytes" } as const;

/** H as it is written in its place: the bytes that the call's one argument holds. */
export function hashInPlace(h: Uint8Array): Uint8Array {
  return writeHashBytes(h);
}

/** What an act says beside H. */
export interface Terms {
  /** The network's CAIP-2 name. What the buyer signs holds its passphrase, and the signed act does not name it. */
  network: string;
  /** The token's contract. */
  contract: string;
  /** The buyer's account, which signs, and the account that is paid. */
  from: string;
  to: string;
  /** In the token's smallest unit. */
  amount: bigint;
  /**
   * A number of the buyer's choosing, in 64 bits with a sign. The ledger takes one of an account's once for as long as
   * it keeps it, which is until `lastLedger` at least.
   */
  nonce: bigint;
  /** The last ledger the act can land in. */
  lastLedger: number;
}

/** A signed act. */
export interface SignedAct extends Omit<Terms, "network"> {
  hash: Uint8Array;
  signature: Uint8Array;
}

type Json = { readonly [member: string]: xdr.JsonValue };
type Said = Omit<SignedAct, "signature">;
// Two kinds of credentials stand side by side on the ledger. What is signed for the second names the signer's account.
type Credentials = "address" | "address_v2";

const call = (contract: string, name: string, args: Json[], under: Json[] = []): Json => ({
  function: { contract_fn: { contract_address: contract, function_name: name, args } },
  sub_invocations: under,
});
const UNSIGNED = "void";
const signatureOf = (from: string, signature: Uint8Array): Json => ({
  vec: [
    {
      map: [
        { key: { symbol: "public_key" }, val: { bytes: toHex(StrKey.decodeEd25519PublicKey(from)) } },
        { key: { symbol: "signature" }, val: { bytes: toHex(signature) } },
      ],
    },
  ],
});
// The one form an act has, signed or not yet: every other authorization differs from it somewhere.
function written(said: Said, credentials: Credentials, signature?: Uint8Array): Uint8Array {
  const { contract, from, to, amount, hash: h, nonce, lastLedger } = said;
  const form = {
    credentials: {
      [credentials]: {
        address: from,
        nonce: nonce.toString(),
        signature_expiration_ledger: lastLedger,
        signature: signature === undefined ? UNSIGNED : signatureOf(from, signature),
      },
    },
    root_invocation: call(
      contract,
      H_PLACE.under,
      [{ address: from }, { address: to }, { i128: amount.toString() }],
      [call(contract, H_PLACE.call, [{ [H_PLACE.argument]: toHex(hashInPlace(h)) }])],
    ),
  };
  return xdr.SorobanAuthorizationEntry.fromJson(form).toXdr();
}

function member(value: unknown, path: string): Json {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw refused("not-this-act", `the authorization has no ${path}`);
  }
  return value as Json;
}
function text(value: unknown, path: string): string {
  if (typeof value !== "string") {
    throw refused("not-this-act", `the authorization has no ${path}`);
  }
  return value;
}
function list(value: unknown, count: number, path: string): Json[] {
  if (!Array.isArray(value) || value.length !== count) {
    throw refused("not-this-act", `the authorization has not ${count} ${path}`);
  }
  return value.map((each) => member(each, path));
}
function called(
  value: unknown,
  name: string,
  count: number,
  path: string,
): { made: Json; args: Json[]; under: unknown } {
  const { function: what, sub_invocations: under } = member(value, path);
  const made = member(member(what, `${path}'s function`)["contract_fn"], `${path}'s call of a contract`);
  if (made["function_name"] !== name) {
    throw refused(
      "not-this-act",
      `the authorization is of a call ${JSON.stringify(made["function_name"])}, not ${name}`,
    );
  }
  return { made, args: list(made["args"], count, `argument(s) of ${name}`), under };
}
function hashIn(argument: Json | undefined): Uint8Array {
  try {
    return readHashBytes(fromHex(text(argument?.[H_PLACE.argument], "bytes under the transfer")));
  } catch (error) {
    throw refused("no-hash", "what stands under the transfer is not H", error);
  }
}
function signatureIn(value: unknown): Uint8Array {
  const [signed] = list(member(value, "signature")["vec"], 1, "signature");
  const [, signature] = list(signed?.["map"], 2, "members of a signature");
  return fromHex(text(member(signature?.["val"], "signature")["bytes"], "signature's bytes"));
}

/** What an authorization says, where it is an act or is to be one: signed, or not yet. */
function read(bytes: Uint8Array): { said: Said; credentials: Credentials; signature?: Uint8Array } {
  let json: Json;
  try {
    json = xdr.SorobanAuthorizationEntry.fromXdr(bytes).toJson() as Json;
  } catch (error) {
    throw refused("bad-form", "the bytes are not an authorization", error);
  }
  const held = member(json["credentials"], "credentials of an account");
  const credentials = "address_v2" in held ? "address_v2" : "address";
  const by = member(held[credentials], "credentials of an account");
  const transfer = called(json["root_invocation"], H_PLACE.under, 3, "call");
  const [, to, amount] = transfer.args;
  const [second] = list(transfer.under, 1, "call under the transfer");
  const carried = called(second, H_PLACE.call, 1, "call under the transfer");
  const from = text(by["address"], "address");
  if (!StrKey.isValidEd25519PublicKey(from)) {
    throw refused("not-this-act", `the authorization is by ${from}, which is not an account with a key of its own`);
  }
  const signature = by["signature"] === UNSIGNED ? undefined : signatureIn(by["signature"]);
  const said = {
    contract: text(transfer.made["contract_address"], "contract"),
    from,
    to: text(to?.["address"], "account the transfer names"),
    amount: BigInt(text(amount?.["i128"], "amount")),
    hash: hashIn(carried.args[0]),
    nonce: BigInt(text(by["nonce"], "nonce")),
    lastLedger: Number(by["signature_expiration_ledger"]),
  };
  // What was not looked at above, such as whose transfer it is or whose key signed, differs from the act's one form.
  if (!sameBytes(written(said, credentials, signature), bytes)) {
    throw refused(
      "not-this-act",
      "the authorization is of something other than one transfer by its signer, with H under it",
    );
  }
  return { said, credentials, ...(signature === undefined ? {} : { signature }) };
}

/** What is signed for an authorization: what it says, with the network in it. A key signs the hash of that. */
function preimageOf(authorization: Uint8Array, lastLedger: number, network: string): Uint8Array {
  const entry = xdr.SorobanAuthorizationEntry.fromXdr(authorization);
  return buildAuthorizationEntryPreimage(entry, lastLedger, PASSPHRASES[network] as string).toXdr();
}

/**
 * The act a buyer is to sign. `act` is the authorization with no signature in it yet. `toSign` is what a wallet's
 * `signAuthEntry` takes, in base64 (SEP-43). The wallet signs its SHA-256, and so does a key that has no wallet.
 */
export function buildAct({ network, ...terms }: Terms, h: Uint8Array): BuiltAct<Uint8Array> {
  ownNetwork(network, isNetwork);
  const { nonce } = terms;
  // With a sign, 64 bits hold what 63 do, and as many numbers below nothing: from -1, which is ~0.
  uint(nonce < 0n ? ~nonce : nonce, 63, "nonce, its sign apart,");
  const said = {
    contract: string(terms.contract, "contract"),
    from: string(terms.from, "from"),
    to: string(terms.to, "to"),
    amount: uint(terms.amount, 127, "amount"),
    hash: hashInPlace(h),
    nonce,
    lastLedger: Number(uint(terms.lastLedger, 32, "lastLedger")),
  };
  let act: Uint8Array;
  try {
    act = written(said, "address_v2");
  } catch (error) {
    throw refused("bad-form", "the terms name something that is no account or contract of this rail", error);
  }
  read(act);
  return { act, toSign: preimageOf(act, said.lastLedger, network) };
}

const SIGNATURE_LENGTH = 64;

/** A signed act's bytes: the authorization in the ledger's own encoding, with the buyer's signature in it. */
export function encodeSignedAct(act: Uint8Array, signature: Uint8Array): Uint8Array {
  const { said, credentials } = read(actBytes(act));
  if (signature.length !== SIGNATURE_LENGTH) {
    throw refused("bad-form", `the signature is ${signature.length} bytes, not ${SIGNATURE_LENGTH}`);
  }
  return written(said, credentials, signature);
}

/**
 * All that a signed act's bytes say: one authorization, of one transfer that its own signer makes, with H under it,
 * signed by the one key that the signer's account is named by. No signature is checked. Anything else is refused, an
 * authorization of anything more among them.
 */
export function decodeSignedAct(bytes: Uint8Array): SignedAct {
  const { said, signature } = read(actBytes(bytes));
  if (signature === undefined) {
    throw refused("not-this-act", "the authorization has no signature");
  }
  return { ...said, signature };
}

/**
 * H, the account that signed and the account the act pays. The signature is checked for this network, so an act signed
 * for another is refused. An account of this rail is named by its key, and the bytes show that this key signed. Its
 * owner may have barred that key since, or have the ledger ask for others beside it: only the ledger can say.
 */
export async function readSignedAct(bytes: Uint8Array, network: string): Promise<ReadSignedAct> {
  ownNetwork(network, isNetwork);
  const act = decodeSignedAct(bytes);
  if (!isSignatureOver(hash(preimageOf(bytes, act.lastLedger, network)), act.from, act.signature)) {
    throw refused("wrong-signer", `the signature is not ${act.from}'s over this authorization on ${network}`);
  }
  return { hash: act.hash, signer: act.from, named: act.to, proved: true };
}
