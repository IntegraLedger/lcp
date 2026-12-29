# `pairings/x402-exact-algorand`: x402's `exact` on Algorand

**Where H is in the act:** the lease of the transfer: [`rails/algorand`](../rails/algorand.md). In the message the
transfer is the member of `payload.paymentGroup` that `payload.paymentIndex` names.

**Who puts it there.** The scheme has no member for the lease, and x402's own client sets none. The buyer builds the
payment here, or sets `hashInPlace(h)` as the lease with the ledger's own library. A signer that is given to x402's
client can do that too: it sets the lease in the transfer, makes the group's name again, and signs.

**x402's own facilitator takes an act that the account's own ed25519 key signed.** One by another key that the account
lets sign, and one by a salted key, are read here and refused there
([`scheme.ts`](https://github.com/x402-foundation/x402/blob/33e812fb5665ae815c639818a2047ddf618ce929/typescript/packages/mechanisms/avm/src/exact/facilitator/scheme.ts#L545)).

| In the message | What it is |
|---|---|
| `accepted.scheme` | `exact` |
| `accepted.extra.feePayer` | The account that pays the ledger's fee for the buyer, where there is one |
| `payload.paymentGroup` | Each transaction of the act by itself, in base64: the buyer's signed transfer, and the one that pays the fee, not signed yet, where there is one |
| `payload.paymentIndex` | Which of them is the transfer |

## What it was built against

x402 version 2,
[`specs/schemes/exact/scheme_exact_algo.md`](https://github.com/x402-foundation/x402/blob/33e812fb5665ae815c639818a2047ddf618ce929/specs/schemes/exact/scheme_exact_algo.md)
as `x402-foundation/x402` has it at `33e812fb5665ae815c639818a2047ddf618ce929`.
