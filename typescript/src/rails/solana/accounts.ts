// The accounts of this rail, and whether a signature is one's.
import {
  address,
  getAddressEncoder,
  getProgramDerivedAddress,
  getPublicKeyFromAddress,
  isAddress,
  verifySignature,
  type Address,
  type SignatureBytes,
} from "@solana/kit";
import { bytes, isWritten, string } from "../../shared/members.js";
import { refused } from "../../shared/refusal.js";

/** The programs an act calls. */
export const PROGRAMS = {
  computeBudget: address("ComputeBudget111111111111111111111111111111"),
  token: address("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"),
  memo: address("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"),
} as const;
const ASSOCIATED_TOKEN = address("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");

/**
 * Whether this is the CAIP-2 name of a network of this rail. Its reference is the start of its genesis block's hash.
 */
export function isNetwork(name: string): boolean {
  return isWritten(name, /^solana:[1-9A-HJ-NP-Za-km-z]{32}$/);
}

/** An account: 32 bytes in base58, which has one written form. */
export function account(value: unknown, name: string): Address {
  const written = string(value, name);
  if (!isAddress(written)) {
    throw refused("bad-form", `${name} is not an account of this rail, 32 bytes in base58: ${written}`);
  }
  return address(written);
}

/** The token account an owner holds a mint's tokens in: the one address that anyone derives for the two. */
export async function tokenAccountOf(owner: string, mint: string): Promise<Address> {
  const encoder = getAddressEncoder();
  const [derived] = await getProgramDerivedAddress({
    programAddress: ASSOCIATED_TOKEN,
    seeds: [
      encoder.encode(account(owner, "the owner")),
      encoder.encode(PROGRAMS.token),
      encoder.encode(account(mint, "the mint")),
    ],
  });
  return derived;
}

export const SIGNATURE_LENGTH = 64;

/** Whether a signature is this account's over these bytes. A signature of this rail gives no account by itself. */
export async function isSignatureOver(message: Uint8Array, by: string, signature: Uint8Array): Promise<boolean> {
  bytes(message, "the message");
  if (bytes(signature, "the signature").length !== SIGNATURE_LENGTH) {
    return false;
  }
  return verifySignature(
    await getPublicKeyFromAddress(account(by, "the signer")),
    signature as SignatureBytes,
    message,
  );
}
