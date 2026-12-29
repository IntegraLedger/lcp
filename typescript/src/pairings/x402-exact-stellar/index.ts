// x402's `exact` scheme on Stellar: the buyer signs an authorization, and whoever settles makes a transaction of its
// own around it and pays the fee.
import { TransactionBuilder, xdr } from "@stellar/stellar-sdk/base";
import { decodeBase64, encodeBase64 } from "@integraledger/lcp-core";
import type { PaymentRequirements } from "../../protocols/x402/index.js";
import { networkAccepted } from "../../protocols/x402/accepted.js";
import { H_PLACE, decodeSignedAct, isNetwork } from "../../rails/stellar/index.js";
import { sameBytes } from "../../shared/bytes.js";
import { object, string } from "../../shared/members.js";
import { refused } from "../../shared/refusal.js";

/** The x402 scheme this pairing joins. */
export const SCHEME = "exact";

/**
 * The `extra` members the scheme needs: that whoever settles pays the fee. It has none for H, which a client must know
 * to put in its place.
 *
 * H is a call of its own under the transfer, which moves nothing. The scheme forbids a call that authorizes more than the
 * transfer, and whoever settles has to admit this one: x402's own reference facilitator refuses every call that it finds
 * there.
 */
export function extraFor(): { areFeesSponsored: true } {
  return { areFeesSponsored: true };
}

/** The network that accepted requirements name. Requirements of another scheme or of another rail are refused. */
export function networkOf(accepted: PaymentRequirements): string {
  return networkAccepted(accepted, SCHEME, isNetwork);
}

// The account whose key is 32 zeros, which x402's own client names as the source.
const NOBODY = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";

/**
 * `PaymentPayload.payload` with a signed act in it. x402 carries a whole transaction, of which the buyer signs the act
 * alone. It makes the one call that is authorized, in nobody's name, and has no signature of its own.
 *
 * What only a ledger or a clock can tell is not in it: what the call reads and writes there, what that costs, and until
 * when the transaction may land. The scheme has whoever settles find these itself, whatever a client says of them.
 */
export function payloadFromSignedAct(signedAct: Uint8Array): { transaction: string } {
  const { contract, from, to, amount } = decodeSignedAct(signedAct);
  const args: xdr.JsonValue[] = [{ address: from }, { address: to }, { i128: amount.toString() }];
  const call = { contract_address: contract, function_name: H_PLACE.under, args };
  const act = xdr.SorobanAuthorizationEntry.fromXdr(signedAct).toJson();
  const tx = {
    source_account: NOBODY,
    fee: 100,
    seq_num: "1",
    cond: { time: { min_time: "0", max_time: "0" } },
    memo: "none",
    operations: [
      {
        source_account: null,
        body: { invoke_host_function: { host_function: { invoke_contract: call }, auth: [act] } },
      },
    ],
    ext: "v0",
  };
  return { transaction: encodeBase64(xdr.TransactionEnvelope.fromJson({ tx: { tx, signatures: [] } }).toXdr()) };
}

/**
 * A signed act's bytes, from `PaymentPayload.payload`: the one authorization in its transaction. The transaction must
 * make the call that is authorized and nothing else. Its source, its fee and its sequence are not looked at, since
 * whoever settles makes another around the same act.
 */
export function signedActFromPayload(payload: unknown): Uint8Array<ArrayBuffer> {
  const transaction = string(object(payload, "payload")["transaction"], "payload.transaction");
  let operations;
  try {
    // The network's passphrase is asked for by the library to give the transaction its name, which nothing here reads.
    ({ operations } = TransactionBuilder.fromXdr(encodeBase64(decodeBase64(transaction)), ""));
  } catch (error) {
    throw refused("bad-form", "payload.transaction is not a transaction", error);
  }
  const [made, ...more] = operations;
  if (made?.type !== "invokeHostFunction" || more.length > 0) {
    throw refused("not-this-act", "the transaction does not do one thing, a call of a contract");
  }
  const entries = made.auth ?? [];
  const [entry] = entries;
  if (entry === undefined || entries.length > 1) {
    throw refused("not-this-act", `the transaction has ${entries.length} authorizations; an act is one`);
  }
  // The ledger writes a call in the same bytes where it is made and where it is authorized.
  if (!sameBytes(made.func.toXdr(), entry.rootInvocation.function.toXdr())) {
    throw refused("not-this-act", "the transaction makes another call than the one that is authorized");
  }
  return new Uint8Array(entry.toXdr());
}
