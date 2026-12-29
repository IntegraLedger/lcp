# `pairings/mpp-charge-tempo`: MPP's `charge` by the method `tempo`

**Where H is in the act:** the memo of `transferWithMemo`, H itself: [`rails/tempo`](../rails/tempo.md). In the message
the act is `payload.signature`.

**Who puts it there.** The seller asks for it as `request.methodDetails.memo`, and a client of the method puts that
value in its transfer. So an ordinary client signs H, and does not know what it is.

**The seller makes the request here.** The method's draft has the member `memo`, and the method's TypeScript library
`mppx` 0.24.3 takes none where a seller makes a charge with it
([`Methods.ts`](https://github.com/wevm/mppx/blob/ba64205a85a6ee967d1ae1d89eabcbd0e7e34e29/src/tempo/Methods.ts#L148)).

| In the message | What it is |
|---|---|
| `method`, `intent` | `tempo`, `charge` |
| `request.methodDetails.memo` | H, as `0x` and 64 hex digits: what a client signs. See that it is the H that the challenge names |
| `request.methodDetails.supportedModes` | `["pull"]`: the buyer hands its transaction over, and sends nothing |
| `request.methodDetails.chainId`, `request.methodDetails.feePayer` | The network's number, and whether the seller's side pays the fee |
| `payload` | `type: "transaction"`, and the signed transaction as `signature` |

A client may send a transaction that asks for a fee payer in the form that the fee payer signs, whose first byte is
`0x78`. The method's Go client, `mpp-go`, sends it in the ledger's own form, and behind it the sender's address and the
six bytes `feefeefeefee`
([`method.go`](https://github.com/tempoxyz/mpp-go/blob/23185a525e42d5da4ed5e77ee356b6371b274877/pkg/tempo/client/method.go#L800)).
`signedActFromPayload` reads each, and gives it in the ledger's own form.

A payment of the Go client, whose fee the seller's side paid, on the test network:
`0x2d10392533b3d4ab1d6db72b187586ac56ec9e25e1fb0e68605780da5854aa8c`.

## What it was built against

[`draft-tempo-charge-00`](https://github.com/tempoxyz/mpp-specs/blob/79040523362718e3c864c9465b7725e985406e73/specs/methods/tempo/draft-tempo-charge-00.md)
as `tempoxyz/mpp-specs` has it at `79040523362718e3c864c9465b7725e985406e73`.
