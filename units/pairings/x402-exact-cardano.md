# `pairings/x402-exact-cardano`: x402's `exact` on Cardano

**Where H is in the act:** the CIP-20 message, label 674 of the metadata: [`rails/cardano`](../rails/cardano.md). In the
message the act is `payload.transaction`.

**Who puts it there.** The scheme has no member for H, and an ordinary client knows of none: the buyer builds the
payment here, or gives `hashInPlace(h)` to a wallet's library as the metadata under label 674.

| In the message | What it is |
|---|---|
| `accepted.scheme`, `accepted.extra.assetTransferMethod` | `exact`, and `default` or nothing: a transfer to an address |
| `accepted.network` | `cardano:mainnet`, `cardano:preprod` or `cardano:preview`, the scheme's own names |
| `accepted.extra.areFeesSponsored` | `false`: the buyer pays the fee |
| `payload.transaction` | The act's bytes, in base64 |
| `payload.nonce` | One of the act's inputs, as `<a transaction's id>#<the output's place>` |

## What it was built against

x402 version 2,
[`specs/schemes/exact/scheme_exact_cardano.md`](https://github.com/x402-foundation/x402/blob/33e812fb5665ae815c639818a2047ddf618ce929/specs/schemes/exact/scheme_exact_cardano.md)
as `x402-foundation/x402` has it at `33e812fb5665ae815c639818a2047ddf618ce929`, by its method `default` alone. The two
others pay a contract.
