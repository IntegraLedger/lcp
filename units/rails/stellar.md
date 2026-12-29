# `rails/stellar`: Stellar

**The standard place for H: a second call under the token's `transfer`, in the authorization that the buyer signs.** The
buyer signs an authorization of one call, `transfer(from, to, amount)` of the token's contract. Under it stands one
more, to the same contract, by the name `lcp`, with H's 32 bytes as its one argument. Nobody ever makes that call, and
no token needs a function of that name. But it is in what the buyer signed, so the ledger takes no transfer from which
it was taken away or in which it was changed.

**Why there, and not in the memo.** The ledger takes no memo on a transaction that calls a contract
([`TransactionFrame.cpp`](https://github.com/stellar/stellar-core/blob/3c9814a3f4f4ad2acd85ba053836c110d9700c78/src/transactions/TransactionFrame.cpp#L342)).
And all that the buyer signs is the authorization
([CAP-46-11](https://github.com/stellar/stellar-protocol/blob/2f46a44460e3b5bf8cad2c71ac74b1b220e24834/core/cap-0046-11.md)):
the transaction around it, its source, its preconditions, its fee and its signature, is that of whoever sends it, who
can leave out anything that stands beside the authorization.

## In a landed transaction

In the transaction's envelope, as the ledger's own tools write XDR as JSON, H is at

```text
tx.tx.operations[0].body.invoke_host_function.auth[i].root_invocation.sub_invocations[0].function.contract_fn.args[0].bytes
```

where `auth[i]` is the authorization whose credentials name the buyer. Where a second account pays the fee by a fee
bump, the same stands under `tx_fee_bump.tx.inner_tx.tx` in the place of the first `tx`. It is to be the SHA-256 of the
file, as it is.

**That an authorization stands in a transaction does not show that it was used.** The ledger looks at none that no call
asked for. The transaction has to make the transfer that was authorized, and to have succeeded.

**The ledger takes more than one payment with the same H:** what it takes once is the authorization's own nonce, or,
where the buyer sends the transaction itself, that one's sequence number. On the test network
`07aa53d4856e6a4a53c4af7e975227853405dfc43220e8de0bc89dbb4b39aaa5` and
`8dbe81ebc9171eefd65db0766463d70f6501aa691dcc9de4b8e6aa7cea5a6727` have one H.

**An example, on the test network:** `ea0a1910a9d76b8b15ab4b6df51881e416b3f8de7064977a63085788270a100e` carries the H
`b9a59073ef43f660acc9a68e9e25c469868ed362c7424a0c84e578fafcfaa584`.

A payment of an account that is a contract, on the test network:
`e494d30663013583c6e1397c1ef5f29ed327f832773d7acb64fa05c8d996e685`.

## The terms, and where each stands in a landed transaction

| Term | What it is | Where, in `auth[i]` |
|---|---|---|
| `network` | The network. The buyer signs for its passphrase | In no field: the network that the transaction is on |
| `contract` | The token's contract | `root_invocation.function.contract_fn.contract_address` |
| `from` | The buyer's account, a key's (`G…`) or a contract (`C…`) | `credentials.address_v2.address`, or `credentials.address.address`; argument 1 of the transfer |
| `to` | The account paid | Argument 2 of the transfer |
| `amount` | How much, in the token's smallest unit | Argument 3 of the transfer |
| `nonce` | A number of the buyer's choosing, which the ledger takes once | `credentials.….nonce` |
| `lastLedger` | The last ledger in which it can land | `credentials.….signature_expiration_ledger` |
| H | | `root_invocation.sub_invocations[0].function.contract_fn.args[0].bytes` |

## What it was built against

The ledger's XDR as `@stellar/stellar-sdk` 17.5.0 has it, with both kinds of credentials that name an account; SEP-43
for what a wallet is given to sign. The cases are in [`vectors/rails/stellar.json`](../../vectors/rails/stellar.json),
the example above among them.
