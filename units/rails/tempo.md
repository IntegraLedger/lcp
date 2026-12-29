# `rails/tempo`: Tempo

**The standard place for H: the memo of a TIP-20 token's `transferWithMemo(address,uint256,bytes32)`,** in a Tempo
Transaction (type `0x76`) that makes this one call. The memo is 32 bytes, and H stands there whole and unchanged. The
sender signs the whole transaction.

## In a landed transaction

- **In the call.** The transaction's one call is to the token. Its input begins with `0x95777d59`, and the memo is the
  32 bytes from byte 68, counted from 0.
- **In the event.** The token records
  `TransferWithMemo(address indexed from, address indexed to, uint256 amount, bytes32 indexed memo)`, whose first topic
  is `0x57bc7354aa85aed339e000bccffabbc529466af35f0772c8f8ee1145927de7f0`. H is its fourth topic.

The SHA-256 of the file, as it is, is to be that value.

**The proof is the signed transaction, and never the event.**

- The token records the same event for `transferFromWithMemo`, whose `from` is not the one who sends. Anyone can call
  that for an amount of 0, and name any two accounts and any memo ([the token's
  code](https://github.com/tempoxyz/tempo/blob/2050144903c066df85c2654ae1438d6e882148fc/crates/precompiles/src/tip20/mod.rs#L911)).
- A payee can have a policy that blocks a payment
  ([TIP-1028](https://github.com/tempoxyz/tempo/blob/2050144903c066df85c2654ae1438d6e882148fc/tips/tip-1028.md)). The
  transaction then succeeds all the same. The money goes to `0xB10C000000000000000000000000000000000000`, the payee is
  not paid, and the token records no `TransferWithMemo`.

**The ledger takes more than one payment with the same H:** what it takes once is the transaction's nonce. On the test
network `0x98d3aea41ce566bb7f4580fc7626ec4adfeb6ff32751040daa3cd920149a8f76` and
`0x9ba5881a516a22bdc5af851f7ff92de371749b73f57c3c277d009266bd7f12c9` are one buyer's, with one memo.

**An example, on the test network:** `0x5e00e5a597e4b3ce81350c056e1e23779cd207caecedc8d7d1a87df89a2cf320` carries the H
`c109112d1d20bd7b923b09bc9d39afa592f6ab252ceff67ec3af96b2aadbb8dc`.

## The terms, and where each stands in a landed transaction

The transaction is `0x76` and the RLP of a list. The places below are those of that list, counted from 0.

| Term | What it is | Where |
|---|---|---|
| `chainId` | The network's number | 0 |
| `maxPriorityFeePerGas`, `maxFeePerGas` | Of what is given for each unit of gas, the most that is the block's maker's, and the most of all | 1, 2 |
| `gasLimit` | The most gas it may use | 3 |
| `token` | The token's contract | 4, the one call: its address |
| `to`, `amount` | The account paid, and how much in the token's smallest unit | 4, the call's input: arguments 1 and 2 |
| H | | 4, the call's input: argument 3, `memo` |
| `accessList` | What it says beforehand that it will read | 5 |
| `nonceKey`, `nonce` | Which of the sender's counters it uses, and the next number of that one | 6, 7 |
| `validBefore`, `validAfter` | The times between which it can land, in seconds since 1970, or `null` | 8, 9 |
| `feeToken` | The token its fee is paid in, or `null` | 10 |
| `feePayerSignature` | Whether another account pays the fee, and that one's signature | 11 |

The sender is in no field: the signature, which is the last of the list, says whose the transaction is.

**The fee and the amount are in different units.** Gas times its price, divided by 10^12 and rounded up, is the fee in
the smallest unit of a token with six decimals. In the first of the two payments above that product is 175839797952000,
and the fee is 176.

## Which accounts can sign

An act is read where the account's own secp256k1 key signed it, or where the account is one whose owners can be replaced
(TIP-1107). Tempo has other accounts too. One that signs by a passkey (WebAuthn) or by another P256 key, and one for
which an access key signs (Keychain), are refused with `unsupported-signature`.

A payment of an account whose owners can be replaced, on the test network:
`0x596ce104a53ec33c47934dcfc9eb03aca656acd0c0a898bcdf248f2f4db5ff36`.

## What it was built against

Tempo's specification of the Tempo Transaction, TIP-20, and
[TIP-1107](https://github.com/tempoxyz/tempo/blob/2050144903c066df85c2654ae1438d6e882148fc/tips/tip-1107.md). In
TypeScript `viem` 2.58.13; in Python `eth-keys` 0.8.0 and `pycryptodome` 3.24.1. The cases are in
[`vectors/rails/tempo.json`](../../vectors/rails/tempo.json), the example above among them.
