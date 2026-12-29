# `pairings/x402-exact-solana`: x402's `exact` on Solana

**Where H is in the act:** the data of the memo, in base64url: [`rails/solana`](../rails/solana.md). In the message the
act is `payload.transaction`.

**Who puts it there.** The seller asks for it as `accepts[].extra.memo`, and a client that follows x402 copies that text
into the transaction as it stands. So an ordinary client signs H, and does not know what it is.

| In the message | What it is |
|---|---|
| `accepted.scheme` | `exact` |
| `accepted.extra.memo` | H in base64url: what a client signs. Where `accepted.extra.atrHash` names another H, the offer is refused |
| `accepted.extra.feePayer` | The account that pays the fee |
| `accepted.extra.splits` | None, or an empty list: an act pays one account |
| `accepted.extra.transactionVersions` | None, or a list that holds 0 |
| `payload.transaction` | The act's bytes, in base64 |

**An offer to an ordinary client has no `transactionVersions`, or `[0]`.** An act is a transaction of version 0. x402's
own client writes the highest version that the list holds
([`utils.ts`](https://github.com/x402-foundation/x402/blob/33e812fb5665ae815c639818a2047ddf618ce929/typescript/packages/mechanisms/svm/src/utils.ts#L183)),
and its server copies the list from what its facilitator says that it takes
([`scheme.ts`](https://github.com/x402-foundation/x402/blob/33e812fb5665ae815c639818a2047ddf618ce929/typescript/packages/mechanisms/svm/src/exact/server/scheme.ts#L148)).
So where the list is `[0, 1]` the client's payment is of version 1, and is refused here with `not-this-act`. `networkOf`
takes such an offer all the same, since an act that is built here is good for it.

## What it was built against

x402 version 2,
[`specs/schemes/exact/scheme_exact_svm.md`](https://github.com/x402-foundation/x402/blob/33e812fb5665ae815c639818a2047ddf618ce929/specs/schemes/exact/scheme_exact_svm.md)
as `x402-foundation/x402` has it at `33e812fb5665ae815c639818a2047ddf618ce929`.
