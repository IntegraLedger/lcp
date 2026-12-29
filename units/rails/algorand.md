# `rails/algorand`: Algorand

**The standard place for H: the lease of the transfer of an asset,** the field `lx` of an `axfer` transaction. It is 32
bytes, and H stands there whole and unchanged. Until the last round of a transfer that landed is over, the ledger takes
no other by the same account with the same lease: whoever signs twice for one H within that time pays once. The buyer
signs the whole transaction. The note is left to whoever writes one.

## In a landed transaction

A node gives the lease as `txn.txn.lx`, and an indexer as `lease`, both in base64. Decoded, it is to be the SHA-256 of
the file, as it is.

**An example, on the test network:** `5N3UUMEKYXWVQCX4GVNTERKSGUVG2CDLX5JJOHHZKBQIABU5HG6A` carries the H
`9a936dee9e63282cc3a3c2cce3197d49ae3f6e6c5827f77f8a6dc2bc7eebc6ca`.

## The terms, and where each stands in a landed transaction

| Term | What it is | Where |
|---|---|---|
| `genesisHash` | The hash of the network's first block, which names the network | `gh` |
| `from`, `to` | The buyer's account, and the account paid | `snd`, `arcv` |
| `asset`, `amount` | The asset by its number, and how much of it in its smallest unit | `xaid`, `aamt` |
| `firstRound`, `lastRound` | The rounds in which it can land, the first and the last | `fv`, `lv` |
| `fee` | What the buyer pays the ledger, in millionths of an Algo | `fee`, which is not there where it is nothing |
| `feePayer` | The account that pays the fee of both, where that is another, and how much | `snd` and `fee` of the other transaction of the group, a `pay` that moves nothing |
| H | | `lx` |

Two transactions that land together have the same `grp`. A transfer of 0 is refused here, though the ledger takes one:
an act is for 1 of the asset's smallest unit at the least.

## Who can sign

| What signed | Where the signature stands | Here |
|---|---|---|
| The account's own ed25519 key | `sig` | Read, and `proved` |
| Another ed25519 key that the account lets sign, which `sgnr` names | `sig` | Read, and not `proved`: the ledger says whether the account lets it |
| A salted key, as each Falcon key is | [`pqsig`](https://github.com/algorandfoundation/specs/blob/e34bd607281ca911cb8646f22aa412c953eef631/src/ledger/ledger-txn-authorization.md) | Read, and not `proved`: the ledger says whether it signed. `saltedKey` is then there |
| Several keys together, or a program | `msig`, `lsig` | Refused: it is no act |

On the test network a Falcon key signed `6AEHQZCWESBD2WWVNDDJ5HDHDNXDTTEA2I32X4MEBO6GERQXILAA`, and
`IQ5MORJICUZMZNXF5KKPGLXDETKET5XOVDRV6NUYFWG2PCSX5AIA` another key that the account lets sign. An indexer gives `sgnr`
as `auth-addr`.

## What it was built against

The ledger's own encoding, with `algorand-msgpack` 1.1.0, and what the ledger's own node took and refused. The cases are
in [`vectors/rails/algorand.json`](../../vectors/rails/algorand.json), the example above among them.
