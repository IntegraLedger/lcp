# `pairings/mpp-charge-solana`: MPP's `charge` by the method `solana`

**Where H is in the act:** the data of the memo, in base64url: [`rails/solana`](../rails/solana.md). In the message the
act is `payload.transaction`.

**Who puts it there.** The seller asks for it as `request.externalId`. The method's draft says that a client should
write that text into the transaction's memo, and that of
[`@solana/mpp`](https://www.npmjs.com/package/@solana/mpp/v/0.7.0) 0.7.0 does. So an ordinary client signs H, and does
not know what it is.

| In the message | What it is |
|---|---|
| `method`, `intent` | `solana`, `charge` |
| `request.externalId` | H in base64url: what a client signs. See that it is the H that the challenge names |
| `request.methodDetails.network` | `mainnet` or `devnet`; `mainnet` where none is named |
| `request.methodDetails.feePayer`, `request.methodDetails.feePayerKey` | `true`, and the account that pays the fee |
| `request.methodDetails.tokenProgram` | The Token program, named |
| `payload` | `type: "transaction"`, and the act's bytes in base64 as `transaction` |

## What it was built against

[`draft-solana-charge-00`](https://github.com/tempoxyz/mpp-specs/blob/79040523362718e3c864c9465b7725e985406e73/specs/methods/solana/draft-solana-charge-00.md)
as `tempoxyz/mpp-specs` has it at `79040523362718e3c864c9465b7725e985406e73`.
