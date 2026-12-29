# `pairings/x402-exact-evm`: x402's `exact` on Ethereum's kind of network

**Where H is in the act:** the nonce of the EIP-3009 authorization, H itself: [`rails/evm`](../rails/evm.md). In the
message the nonce is `payload.authorization.nonce`.

**Who puts it there.** The scheme has no member that asks a client for a nonce, and an ordinary client takes a random
one. So the buyer builds the payment here, or puts `hashInPlace(h)` there with a library of its own.

| In the message | What it is |
|---|---|
| `accepted.scheme`, `accepted.extra.assetTransferMethod` | `exact`, and `eip3009` or nothing |
| `accepted.network`, `accepted.asset`, `accepted.extra.name`, `accepted.extra.version` | The token's EIP-712 domain, which the payload does not repeat |
| `payload.authorization` | `from`, `to`, `value`, `validAfter`, `validBefore`, `nonce`, every one a string |
| `payload.signature` | The payer's signature |

A seller gives the requirements that it offered itself, and never those that a message repeats: the network and the
token's domain are taken from them.

## What it was built against

x402 version 2,
[`specs/schemes/exact/scheme_exact_evm.md`](https://github.com/x402-foundation/x402/blob/f6d2fd33cf0ba7420cb24654b0da96eaf4ddb550/specs/schemes/exact/scheme_exact_evm.md)
as `x402-foundation/x402` has it at `f6d2fd33cf0ba7420cb24654b0da96eaf4ddb550`, by its method `eip3009` alone. The
scheme's other methods carry no H here.
