// The networks and the accounts of this rail, and whether a signature is an account's.
import { Networks, StrKey } from "@stellar/stellar-sdk/base";
import { isExactlySigned } from "../../shared/ed25519.js";
import { bytes, isNamed, string } from "../../shared/members.js";
import { refused } from "../../shared/refusal.js";

/** The networks of this rail by their CAIP-2 names, each with its passphrase, which is in all that is signed for it. */
export const PASSPHRASES: Readonly<Record<string, string>> = {
  "stellar:pubnet": Networks.PUBLIC,
  "stellar:testnet": Networks.TESTNET,
};

/** Whether this is the CAIP-2 name of a network of this rail. */
export function isNetwork(name: string): boolean {
  return isNamed(name, PASSPHRASES);
}

/** Whether a signature is, by this ledger's own rule, that of the key which this account is named by. */
export function isSignatureOver(message: Uint8Array, by: string, signature: Uint8Array): boolean {
  if (!StrKey.isValidEd25519PublicKey(string(by, "the signer"))) {
    throw refused("bad-form", `${by} is not an account with a key of its own`);
  }
  bytes(message, "the message");
  bytes(signature, "the signature");
  return isExactlySigned(message, StrKey.decodeEd25519PublicKey(by), signature);
}
