# lcp

The canonical statement of Integra's tested approach: the best way to implement the
[Legal Context Protocol](https://legalcontextprotocol.org/) on each payment protocol and on each ledger that is here, in
TypeScript and Python.

Under the protocol, a buyer agrees to an Agentic Transaction Record (ATR), and H, the SHA-256 of the ATR's exact bytes,
is carried in the payment. H means the same thing on every rail and in every protocol. What a developer who reads the
protocol cannot know is the standard place for H on a given rail, or in a given outside protocol's messages. This
repository answers that question for each rail and each protocol it covers, as deterministic functions published for
anyone implementing the protocol.

- A **rail unit** names the standard place for H in a signed act on one ledger, builds what the buyer signs with H in
  that place, in the ledger's own format, and reads H back from a signed act's bytes, with the account that signed and
  the account it names.
- A **protocol unit** names the standard place for H and for the link to the ATR in one outside protocol's messages,
  places them in a message, in the protocol's own format, and reads them back.
- A **pairing** is the standard way H gets recorded when one outside protocol's payment runs on one rail: which scheme
  of the protocol and which instrument of the rail it joins, and how the rail's signed act travels inside the
  protocol's payment message.

No unit reads a ledger, calls a service, reads a clock or holds a key. H and the forms H is written in are in
[lcp-core](https://github.com/IntegraLedger/lcp-core), which both packages here depend on.

## The packages

| Language | Package | Folder |
|---|---|---|
| TypeScript | [`@integraledger/lcp`](https://www.npmjs.com/package/@integraledger/lcp) | [`typescript/`](./typescript) |
| Python | [`integraledger-lcp`](https://pypi.org/project/integraledger-lcp/) | [`python/`](./python) |

Every ledger is a rail with the same seven names, so who has read one knows them all. The page of each package says
where H goes on each, and has an example that runs.

| Kind | Units | In TypeScript | In Python |
|---|---|---|---|
| Rail | EVM, Tempo | yes | yes |
| Rail | Solana, Stellar, Hedera, the XRP Ledger, Cardano, Algorand | yes | |
| Protocol | x402 version 2, MPP (the `Payment` HTTP authentication scheme) | yes | yes |
| Pairing | x402 `exact` on EVM; MPP `charge` on EVM and Tempo | yes | yes |
| Pairing | x402 `exact` on the other rails but Tempo; MPP `charge` on Solana | yes | |

## A page for each unit

[`units/`](./units) says for each ledger, protocol and pairing where H stands and why there, and which field of a landed
transaction shows it. With the file and a reader of the ledger, anybody checks an agreement by it, in any language.

## The boundaries

A check of each package fails if a unit crosses a boundary: a rail imports no protocol, a protocol imports no rail, a
pairing imports exactly one rail and one protocol, and any of them may import lcp-core. It fails too if a unit imports a
package outside its short list, or names a network call, a clock, a timer, a read of the environment, a file read or
write, or randomness. In TypeScript the check is [`typescript/boundaries.mjs`](./typescript/boundaries.mjs), and in
Python [`python/boundaries.py`](./python/boundaries.py). Both run in CI, before every release.

## The vectors

[`vectors/`](./vectors) holds language-independent cases for every exported function and constant of every unit. Both
packages are checked against the same files. A developer implementing a unit in another language can start from them.

## License

[Apache-2.0](./LICENSE)
