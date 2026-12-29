# `rails/xrpl`: the XRP Ledger

**The standard place for H: the field `InvoiceID` of a `Payment`,** which the ledger has for what a payment is for. It
is 32 bytes, and H stands there whole and unchanged. The ledger's JSON writes it as 64 hexadecimal digits in capitals.
The buyer signs the whole transaction.

## In a landed transaction

Read `InvoiceID` of the transaction. It is to be the SHA-256 of the file, as it is.

**See that the transaction's result is `tesSUCCESS`:** one that failed is on the ledger too, with its `InvoiceID`, as
`823C9337234F0866A0F91D17D8A35729070ABB5C59D500C86D7E0526C93DDCA7` is on the test network.

**The ledger takes more than one payment with the same H:** what it takes once is the account's number, or a ticket's.
On the test network `9118F1627D977432465B5823D81504C23D004094073DEA1E063CFA7F8FFF0F53` and
`756EE031A4F1E415FF7ADBCF05EEFC6F5AFEFD91997C1C842196C821CA4BAFAE` have one `InvoiceID`.

**An example, on the test network:** `06EB99377956D417CA01880076EB8099A7D7CB3664DACA23F406F29095F665C1` carries the H
`509ad9e5dc521a3b678a8a611703c66cb3d267765f42e942fd4e8e0a4ea05976`.

## The terms, and where each stands in a landed transaction

| Term | What it is | Where |
|---|---|---|
| `from` | The buyer's account, which pays the amount and the fee | `Account` |
| `sourceTag` | For whom at that account, where the payer says so | `SourceTag` |
| `to` | The account paid | `Destination` |
| `destinationTag` | For whom at that account, where the payer says so | `DestinationTag` |
| `amount` | XRP in drops, or a value of a currency that an account issues | `Amount`, which newer versions of the API call `DeliverMax`. What arrived is `delivered_amount` |
| `sendMax` | The most that the payer gives for it, where that is said | `SendMax` |
| `fee` | The ledger's fee, in drops | `Fee` |
| `number`, `byTicket` | The one thing it uses up: the account's next number, or a ticket's | `Sequence`, or `TicketSequence` beside a `Sequence` of 0 |
| `lastLedger` | The last ledger in which it can land | `LastLedgerSequence` |
| `publicKey` | The key that signed, in the ledger's 33 bytes | `SigningPubKey` |
| H | | `InvoiceID` |

**An amount whose issuer is the payee itself stands for any issuer that the payee accepts** ([the ledger's own
page](https://github.com/XRPLF/xrpl-dev-portal/blob/3e22f0003335ebc3f5acade81c3ab3b9fef11959/docs/references/protocol/transactions/types/payment.md#special-issuer-values-for-sendmax-and-amount)).
So a payee that issues a currency, and also trusts another issuer for the same code, can be paid in that one's.

A signed act is the transaction as it stands on the ledger, byte for byte. Its signature is in `TxnSignature`. Where the
key is not the one that the account's address is made of, `proved` is false, and the ledger says whether the account
lets it sign. A transaction with any field beside these is refused, a memo too. Only `Flags` may stand there, where it
is 0 or `0x80000000`, which say nothing of the payment. With any other it is refused with `not-this-act`.

A payment that the account's regular key signed, on the test network:
`7F9354D7FA7057A4B72D334549A5F372A9DC06347F6132B6D1FBCFBD2B9A2461`.

## What it was built against

The ledger's binary form as `ripple-binary-codec` 3.0.0 and `ripple-address-codec` 6.0.0 have it, and what a node of
`xrpld` 3.5.0 took and refused. The cases are in [`vectors/rails/xrpl.json`](../../vectors/rails/xrpl.json), the example
and the failed one above among them.
