# `protocols/mpp`: MPP, the `Payment` HTTP authentication scheme

**The standard place for H and for the link to the file: the challenge's `opaque` map,** which a credential repeats
unchanged.

| Message | Place | H | The link |
|---|---|---|---|
| Challenge | `opaque` | `atrHash`, as `0x` and 64 hex digits | `legalContextUrl` |
| Credential | `challenge.opaque` | `atrHash` | `legalContextUrl` |

`opaque` is a map of strings, as JSON in RFC 8785's form, in base64url without padding. The scheme has the server bind
the challenge's `id` to `opaque`, in a way of its own choosing ([Challenge
Binding](https://github.com/tempoxyz/mpp-specs/blob/79040523362718e3c864c9465b7725e985406e73/specs/core/draft-httpauth-payment-01.md#challenge-binding)).
So place H first, and make the `id` after it.

**This place tells the two parties which agreement is meant. It proves nothing.** What proves it is H, or the value made
from H, in the act that the buyer signs, and where that is depends on the method: see the page of the pairing.

## Text outside ASCII

**A description outside ASCII is refused.** A challenge travels in `WWW-Authenticate` as parameters in quotes (RFC
9110), and `encodeChallengeHeader` writes no character there but a tab, a space and the visible ones of ASCII. So `é`,
`€` or `日` in a `description` or a `realm` is refused with `bad-form`, and so it is by `decodeChallengeHeader`. Write
the description in ASCII, or leave it out: it is optional, and what the sale is about stands in the file.

The `request` and `opaque` are JSON in base64url, and may hold text in any language. The exceptions are those of
[lcp-core](https://github.com/IntegraLedger/lcp-core#reading-json): half of a surrogate pair is not written, and is
refused by the reader with `lone-surrogate`. A noncharacter of Unicode, such as U+FFFE, is written, and the reader then
refuses it with `noncharacter`.

## What it was built against

`draft-httpauth-payment-01`, as `tempoxyz/mpp-specs` has it at `79040523362718e3c864c9465b7725e985406e73`:
[`specs/core/draft-httpauth-payment-01.md`](https://github.com/tempoxyz/mpp-specs/blob/79040523362718e3c864c9465b7725e985406e73/specs/core/draft-httpauth-payment-01.md).
RFC 9110 for the header. A later version of the scheme would be another unit. The cases are in
[`vectors/protocols/mpp.json`](../../vectors/protocols/mpp.json).
