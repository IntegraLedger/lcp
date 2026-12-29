# `rails/cardano`: Cardano

**The standard place for H: the message of CIP-20 in the transaction's metadata,** under label 674, so that any explorer
shows it. A text there is 64 bytes at most, and the written form of H that names its kind, `writeHashLcpString` of
[lcp-core](https://github.com/IntegraLedger/lcp-core#the-functions), is 77. So it stands in two lines:
`{ "msg": ["lcp:sha256:0x", "<the 64 lowercase hex digits of H>"] }`. The metadata stands beside what is signed, and
what is signed holds its hash: the ledger takes no transaction whose metadata was taken away or changed.

## In a landed transaction

Read label 674 of the transaction's metadata. The second line of `msg` is to be the SHA-256 of the file, as it is, in
hex.

**See that the transaction is a valid one.** One whose script failed is in a block too: the block lists it under
`invalid_transactions`
([CDDL](https://github.com/IntersectMBO/cardano-ledger/blob/ee2f709102d1aeab90997d2fb402e2cfbcbba91b/eras/conway/impl/cddl/data/conway.cddl#L13)),
and `cardano-db-sync` gives its `valid_contract` as false ([its
schema](https://github.com/IntersectMBO/cardano-db-sync/blob/c49b7268a2f33ed0eb2e3341ad8fa15005fddfad/doc/schema.md#tx)).
An act of this unit holds no script, and cannot fail so.

**The ledger takes more than one payment with the same H:** what it takes once is each output that a transaction spends.
On preprod `e7fb6610e41d4504eb873fd21e93b56201a352514ceb8dbf3b129f774f83b435` and
`d955c93926cc60f0ed677d74948b5d18f07c5e0dbf3e7361e3bf9939910aff4d` have one message, and stand in one block.

**An example, on preprod:** `9ac5dcca646eb063cf0d144fd48c8f1bc3246bd6fe31f4101c8d2185881adf8c` carries the H
`f3b51db1841e11d7211d04f375bc1f6ee7779358f21c7c2d5e7d0debe028cea0`.

## The terms, and where each stands in a landed transaction

A transaction is a list of four: its body, its witnesses, whether it is valid, and its metadata. The body is a map by
number.

| Term | What it is | Where |
|---|---|---|
| `inputs` | What it spends, each as `<a transaction's id>#<the output's place>` | The body, 0 |
| `outputs` | Whom it pays, and how much. The buyer's change is one of them | The body, 1 |
| `fee` | The ledger's fee, in lovelace | The body, 2 |
| `validUntil` | The first slot in which it can no longer land | The body, 3 |
| `validFrom` | The first slot in which it can land, where it says one | The body, 8 |
| `signers` | The Blake2b hash, of 28 bytes, of each key that signed | The witnesses, 0: each key, and its signature beside it |
| H | | Label 674 of the metadata, whose hash is the body's 7 |

**Who agreed** is whoever's key signed and holds what was spent. An address holds the hash of its key, so look at the
addresses of the outputs that `inputs` names, and find a signer's hash in them. That its signers hold what it spends,
the ledger alone says. A signed act is the transaction as it stands on the ledger. It may be signed by several keys, and
it pays several addresses, so `signers` and `named` are lists.

**`size`** is the length of the whole transaction. For the least fee the ledger counts one byte less, since it leaves
out the part that says whether the transaction is valid
([`toCBORForSizeComputation`](https://github.com/IntersectMBO/cardano-ledger/blob/ee2f709102d1aeab90997d2fb402e2cfbcbba91b/eras/alonzo/impl/src/Cardano/Ledger/Alonzo/Tx.hs#L499)).

## What it was built against

Transactions of the Conway era
([CDDL](https://github.com/IntersectMBO/cardano-ledger/blob/ee2f709102d1aeab90997d2fb402e2cfbcbba91b/eras/conway/impl/cddl/data/conway.cddl#L16)),
[CIP-20](https://cips.cardano.org/cip/CIP-20) for the message, [CIP-30](https://cips.cardano.org/cip/CIP-30) for what a
wallet gives back, and what `cardano-node` 11.0.1 took and refused. The cases are in
[`vectors/rails/cardano.json`](../../vectors/rails/cardano.json), the example above among them.
