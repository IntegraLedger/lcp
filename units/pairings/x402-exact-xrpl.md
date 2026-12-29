# `pairings/x402-exact-xrpl`: x402's `exact` on the XRP Ledger

**Where H is in the act:** the `InvoiceID` of the `Payment`: [`rails/xrpl`](../rails/xrpl.md). In the message the act is
`payload.signedTxBlob`.

**Who puts it there.** The buyer builds the payment here, or sets `hashInPlace(h)` as the `InvoiceID` with the ledger's
own library.

**An offer of this pairing names no `extra.invoiceId`.** That member is not the place for H: the scheme has a client
write the SHA-256 of its text into `InvoiceID`, so with H as the text another value than H would stand there. And where
an offer names one, whoever settles by the scheme compares `InvoiceID` with that SHA-256, and refuses an act that
carries H
([`scheme.ts`](https://github.com/x402-foundation/x402/blob/33e812fb5665ae815c639818a2047ddf618ce929/typescript/packages/mechanisms/xrpl/src/exact/facilitator/scheme.ts#L471)).

An act has no memo: x402's own facilitator refuses a payment that has one
([`scheme.ts`](https://github.com/x402-foundation/x402/blob/33e812fb5665ae815c639818a2047ddf618ce929/typescript/packages/mechanisms/xrpl/src/exact/facilitator/scheme.ts#L475)).

| In the message | What it is |
|---|---|
| `accepted.scheme`, `accepted.extra.assetTransferMethod` | `exact`, and `sequence`, `ticketSequence` or nothing |
| `accepted.asset`, `accepted.extra.issuer` | `XRP`, or a currency's code and the account that issues it |
| `accepted.extra.areFeesSponsored` | `false`: the buyer pays the fee |
| `payload.signedTxBlob` | The act's bytes, in hexadecimal digits |

## What it was built against

x402 version 2,
[`specs/schemes/exact/scheme_exact_xrpl.md`](https://github.com/x402-foundation/x402/blob/33e812fb5665ae815c639818a2047ddf618ce929/specs/schemes/exact/scheme_exact_xrpl.md)
as `x402-foundation/x402` has it at `33e812fb5665ae815c639818a2047ddf618ce929`.
