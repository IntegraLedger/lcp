# `pairings/x402-exact-stellar`: x402's `exact` on Stellar

**Where H is in the act:** the argument of the call `lcp` under the authorized `transfer`:
[`rails/stellar`](../rails/stellar.md). In the message the act is the one authorization in `payload.transaction`.

**Who puts it there.** The scheme has no member for H, and an ordinary client knows of none: the buyer builds the
payment here.

**Whoever settles has to admit it.** The scheme forbids a call under the transfer that authorizes more than the
transfer. This one moves nothing, but x402's own reference facilitator refuses every call that it finds there
([`scheme.ts`](https://github.com/x402-foundation/x402/blob/33e812fb5665ae815c639818a2047ddf618ce929/typescript/packages/mechanisms/stellar/src/exact/facilitator/scheme.ts#L793)),
and with it every act of this pairing. Ask that of a facilitator that you did not write.

| In the message | What it is |
|---|---|
| `accepted.scheme` | `exact` |
| `accepted.extra.areFeesSponsored` | `true`: whoever settles pays the fee |
| `payload.transaction` | A transaction in base64 that makes the one call that is authorized. Its source, fee and sequence are nobody's: whoever settles makes another around the same authorization |

## What it was built against

x402 version 2,
[`specs/schemes/exact/scheme_exact_stellar.md`](https://github.com/x402-foundation/x402/blob/33e812fb5665ae815c639818a2047ddf618ce929/specs/schemes/exact/scheme_exact_stellar.md)
as `x402-foundation/x402` has it at `33e812fb5665ae815c639818a2047ddf618ce929`.
