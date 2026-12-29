# `pairings/x402-exact-hedera`: x402's `exact` on Hedera

**Where H is in the act:** the memo of the transaction, as `lcp:sha256:0x…`: [`rails/hedera`](../rails/hedera.md). In
the message the act is `payload.transaction`.

**Who puts it there.** The scheme has no member for H, and the signer that x402's own client comes with writes no memo.
The buyer builds the payment here. Or it keeps that client, and gives it a signer that sets `hashInPlace(h)` as the memo
with the ledger's own library: the client asks its signer for the whole signed transaction
([`signer.ts`](https://github.com/x402-foundation/x402/blob/33e812fb5665ae815c639818a2047ddf618ce929/typescript/packages/mechanisms/hedera/src/signer.ts)).

| In the message | What it is |
|---|---|
| `accepted.scheme`, `accepted.extra.assetTransferMethod` | `exact`, and `cryptoTransfer` or nothing |
| `accepted.extra.feePayer` | The account that pays the ledger's fee, which the act names |
| `payload.transaction` | The act's bytes, the ledger's own list of transactions, in base64 |

## What it was built against

x402 version 2,
[`specs/schemes/exact/scheme_exact_hedera.md`](https://github.com/x402-foundation/x402/blob/33e812fb5665ae815c639818a2047ddf618ce929/specs/schemes/exact/scheme_exact_hedera.md)
as `x402-foundation/x402` has it at `33e812fb5665ae815c639818a2047ddf618ce929`, by its method `cryptoTransfer` alone.
