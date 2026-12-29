# `rails/solana`: Solana

**The standard place for H: the data of the transaction's one memo,** an instruction of the Memo program
`MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr`. H stands there in base64url without padding, 43 characters, and nothing
stands beside it. The buyer signs the whole message of the transaction.

**Why in this form.** The program takes text, and H's bytes are none. And the memo's work grows with its length, while
x402's own client asks for 20,000 units of work for one transfer, whatever the memo is
([`constants.ts`](https://github.com/x402-foundation/x402/blob/33e812fb5665ae815c639818a2047ddf618ce929/typescript/packages/mechanisms/svm/src/constants.ts#L40)).
A payment with these 43 characters used 17,388 units: it is the example below. One with H in hexadecimal digits, 66
characters, used 25,332 (`3eAVor5B3m2srFumXxTdVwTtyBf42BRpWbpFvd29sbnaAADCwoQe76ed5a61ATBJgECh4K66GMzgmYH7ZPqKy8tP` on
devnet), so an ordinary client could not have made it.

## In a landed transaction

Find the one instruction of the Memo program: its data, read as text, is H in base64url. A node writes it too in
`meta.logMessages`, as `Program log: Memo (len 43): "…"`. Decoded, it is to be the SHA-256 of the file, as it is.

**See that the transaction succeeded:** `meta.err` is `null`. One that failed is on the ledger too, with its memo, and
moved nothing: `41PoC9DruWMVuiahTVECobELSu55582RDhGfhRejCiyG9JTQ1ZzsRkxuD3WwtiVgV2Vy3k831jnQv3ZLZFd2VWM2` on devnet,
whose memo is not in this form, but `0x` and 64 hexadecimal digits.

A memo by itself proves nothing, for anybody can write one. What counts is that the transaction which holds it is signed
by the buyer.

**The ledger takes more than one payment with the same H:** what it takes once is the transaction, which names a recent
blockhash. On devnet `3QfagjrKnemeBzNQKGhuehBhaBYH3QV1E6HGYroGKLWuGsikPXceEBMpezmftYTuuS4EreNJWPHi7v1k6ff4CsQb` and
`3jqYPWWHSQV9QShCgzhCcQguKC13fyMDjunPhcugyHFUvbEptMmC81ycSevx11BFhkpCuvm2KcN8MrvhqaVzjupx` have one memo, again of `0x`
and 64 hexadecimal digits.

**An example, on devnet:** `2NbT4eysWLdbPvuFmK2Tdz7QzZKWN5g2Kdmz2vGHWueHVrSMoFXEoNw4XBktMPkcyDsRDAhE2fPDFJrFCr2ot9Mk`
carries the H `41203bccb283b4d7f9478f98830e607aafb1682d44bd2777d5b77ae8c1a4439a`, as
`QSA7zLKDtNf5R4-Ygw5geq-xaC1EvSd31bd66MGkQ5o`.

## The terms, and where each stands in a landed transaction

An act is a transaction of version 0 with four instructions and no other: a compute unit limit and a compute unit price,
in either order, one `transferChecked` of the Token program, and the memo. x402's client writes the limit first, and
[`@solana/mpp`](https://www.npmjs.com/package/@solana/mpp/v/0.7.0) 0.7.0 the price.

| Term | What it is | Where |
|---|---|---|
| `feePayer` | The account that pays the ledger's fee, and signs after the buyer | The first of the message's accounts |
| `signer` | The buyer's account, which signs | The second of the accounts; the authority of `transferChecked`, its account 4 |
| `from`, `to` | The token accounts that the value moves between, and never wallets | `transferChecked`: accounts 1 and 3 |
| `mint` | The token | `transferChecked`: account 2 |
| `amount`, `decimals` | How much in the mint's smallest unit, and the number of the mint's decimals | `transferChecked`: its data |
| `lifetime` | The blockhash that it names: it can land only while the ledger holds that one as recent | The message's `recentBlockhash` |
| `computeUnitLimit` | The most units of work it may use | The instruction of the Compute Budget program that sets the limit |
| `microLamportsPerComputeUnit` | What is given for each unit, in millionths of a lamport | The one that sets the price |
| H | | The data of the memo |

The act is what the buyer has signed and the fee's payer has not. A landed transaction differs from it in that one's
signature alone, which is also the transaction's name. To read a landed one here, put 64 zeros in the place of that
signature, the bytes from 1 to 64, counted from 0.

## In a Cloudflare Worker

`@solana/kit` imports `events`, `path` and `fs/promises` of Node.js there. So a Worker with this unit has a
compatibility date of 2026-08-04 or later, or the flag `nodejs_compat`.

## What it was built against

Transactions of version 0, the Token program and the Memo program. `@solana/kit` 8.7.0. The cases are in
[`vectors/rails/solana.json`](../../vectors/rails/solana.json), the example above among them.
