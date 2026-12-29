# `rails/hedera`: Hedera

**The standard place for H: the memo of the transaction's body.** The memo is text of at most 100 bytes, and H's bytes
are none. So H stands there in the written form that names its kind, `lcp:sha256:0x` and 64 lowercase hex digits, 77
bytes, and nothing stands beside it. That form is `writeHashLcpString` of
[lcp-core](https://github.com/IntegraLedger/lcp-core#the-functions). The buyer signs the whole body.

## In a landed transaction

The transaction's record has the memo as `memo`. A mirror node gives it as `memo_base64`: decoded, it is the text above.
The 64 digits are to be the SHA-256 of the file, as it is.

**See that the record's `result` is `SUCCESS`, and that the transfer stands in it, with the buyer's account debited.** A
transaction that failed is on the ledger too, with its memo, also where the account to be debited never signed:
`0.0.11751008-1797905655-716898096` on the test network is `INVALID_SIGNATURE`. A mirror node gives no signatures, so on
this ledger a transfer that succeeded is what shows that the buyer signed. One transaction id can have more than one
record, as `0.0.11751008-1797905659-957566934` has: look at the `CRYPTOTRANSFER`.

**The ledger takes more than one payment with the same H:** what it takes once is the transaction id. On the test
network `0.0.11751008-1797900319-184566355` and `0.0.11751008-1797900319-185845458` have one memo.

**An example, on the test network:** `0.0.11751008-1797978206-968718167` carries the H
`ded4f181d37f24dd31c1571fe89bdfae41757023e136587c8f05a9070c1001d6`.

## The terms, and where each stands in a landed transaction

An act is one body for each of the nodes that can be given it, alike but for the node, all with one transaction id. The
ledger takes one id once, so no more than one lands.

| Term | What it is | In the body | As a mirror node gives it |
|---|---|---|---|
| `nodes` | The nodes that can be given the act. One landed at one of them | `nodeAccountID` | `node` |
| `feePayer` | The account that pays the ledger's fee, and signs after the buyer | `transactionID.accountID` | The first part of `transaction_id` |
| `validStart` | The moment from which it can land | `transactionID.transactionValidStart` | `valid_start_timestamp` |
| `validDuration` | For how many seconds from then: 180 at the most, by the ledger's own setting | `transactionValidDuration` | `valid_duration_seconds` |
| `maxFee` | The highest fee that its payer agrees to, in tinybars | `transactionFee` | `max_fee` |
| `asset` | The token that is moved, or `0.0.0` for HBAR | `cryptoTransfer.tokenTransfers[0].token` | `token_transfers[].token_id` |
| `from`, `to`, `amount` | The buyer's account, the account paid, and how much | `cryptoTransfer`, the two amounts, one below 0 | `transfers` or `token_transfers` |
| H | | `memo` | `memo_base64` |

- **`nodes`:** each body has its own signature, so an act grows by some 450 characters of an HTTP header for each node.
  An act for one node can land at that one alone.
- **`validStart`:** when the act is sent, that moment has to be over. Until then the ledger refuses it
  ([`TransactionChecker.java`](https://github.com/hiero-ledger/hiero-consensus-node/blob/3ea2d874fef4882b34e2da9ad84fded2e9d24bc8/hedera-node/hedera-app/src/main/java/com/hedera/node/app/workflows/TransactionChecker.java#L582)).
- **`validDuration`:** `buildAct` builds more than 180 seconds too, and the ledger refuses it
  ([`transaction.maxValidDuration`](https://github.com/hiero-ledger/hiero-consensus-node/blob/3ea2d874fef4882b34e2da9ad84fded2e9d24bc8/hedera-node/hedera-config/src/main/java/com/hedera/node/config/data/HederaConfig.java#L56)).
- **`maxFee`** does not bound all that is charged. Where a token is paid to an account that must first be opened for it,
  that is charged beside: `0.0.9185802-1797900588-023376323` on the test network had a `max_fee` of 100000000 and was
  charged 113246013.
- **`amount`** is 1 or more. The ledger takes a transfer of nothing, and then its record names neither the buyer nor the
  payee, as in `0.0.11751008-1797905943-588080305` on the test network. The ledger asks for a signature of an account
  that is debited
  ([`TransferExecutor.java`](https://github.com/hiero-ledger/hiero-consensus-node/blob/3ea2d874fef4882b34e2da9ad84fded2e9d24bc8/hedera-node/hedera-token-service-impl/src/main/java/com/hedera/node/app/service/token/impl/handlers/transfer/TransferExecutor.java#L525)),
  and here none is.

## Whose key signed

An account of this ledger does not say its key: only the ledger does. So `readSignedAct` never says `proved`. Read the
account's key on the ledger, and ask `isActSignedBy(bytes, key)`: whether that key signed every body of the act, and
nobody else did.

`key` is what `readKey` gives of the ledger's own encoding. A mirror node has that encoding for a list of keys alone, as
`ProtobufEncoded`. For one key it gives its kind and its bytes in hex, and the key is written by hand:

| `_type` of a mirror node | `key` |
|---|---|
| `ED25519` | `{ kind: "ed25519", publicKey }` |
| `ECDSA_SECP256K1` | `{ kind: "ecdsaSecp256k1", publicKey }` |
| `ProtobufEncoded` | `readKey(bytes)` |

An account that was opened by an address, and has not signed yet, has no key on the ledger. Its key is then
`{ kind: "address", address }`, with the 20 bytes that it was opened by.

On the test network an ed25519 key signed `0.0.11751008-1798587946-984000878`, and two keys of a list of three, of which
two must sign, `0.0.11751008-1798587956-737584942`.

A signature stands beside its whole public key here. The ledger takes one beside a part of its key too, and that is
refused.

## In a Cloudflare Worker

Where a Worker is lent the `Buffer` of Node.js, the ledger's library writes with it, by a call that `workerd` takes from
release [1.20261216.1](https://github.com/cloudflare/workerd/releases/tag/v1.20261216.1) on
([`d93eb14`](https://github.com/cloudflare/workerd/commit/d93eb14409aba34105ab9e98840587581c906f60)). An earlier one
fails there with `ERR_OUT_OF_RANGE`.

## What it was built against

The ledger's protobuf messages as `@hiero-ledger/proto` 2.32.1 has them. The cases are in
[`vectors/rails/hedera.json`](../../vectors/rails/hedera.json), the example above among them.
