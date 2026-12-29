# A page for each unit

This is the place of record for each approach: where H stands on each ledger and in each payment protocol, why it stands
there, and what a landed payment then shows. H is the SHA-256 of the exact bytes of the file that was agreed to. Whoever
holds that file and can read the ledger checks an agreement by these pages with nobody's help, in any language.

Each rail's page has a table of that ledger's terms, and of the field of a landed transaction in which each stands. Each
protocol's page says where H and the link to the file are in the messages. Each pairing's page says who puts H into the
act.

**The check, on every ledger:**

1. Take the SHA-256 of the file's exact bytes.
2. Find the transaction that carries the buyer's act, and see that it succeeded.
3. Compare that value with the one in the place that the rail's page names.

If they are the same, the account that signed the act agreed to that file, at the time that the ledger gives. Whoever
only sends the transaction or pays its fee agreed to nothing. On one pairing the value in the place is made from H by a
rule: [MPP's `charge` by the method `evm`](./pairings/mpp-charge-evm.md).

| Rails | Protocols | Pairings with x402's `exact` | Pairings with MPP's `charge` |
|---|---|---|---|
| [EVM](./rails/evm.md) | [x402](./protocols/x402.md) | [EVM](./pairings/x402-exact-evm.md) | [EVM](./pairings/mpp-charge-evm.md) |
| [Tempo](./rails/tempo.md) | [MPP](./protocols/mpp.md) | | [Tempo](./pairings/mpp-charge-tempo.md) |
| [Solana](./rails/solana.md) | | [Solana](./pairings/x402-exact-solana.md) | [Solana](./pairings/mpp-charge-solana.md) |
| [Stellar](./rails/stellar.md) | | [Stellar](./pairings/x402-exact-stellar.md) | |
| [Hedera](./rails/hedera.md) | | [Hedera](./pairings/x402-exact-hedera.md) | |
| [XRP Ledger](./rails/xrpl.md) | | [XRP Ledger](./pairings/x402-exact-xrpl.md) | |
| [Cardano](./rails/cardano.md) | | [Cardano](./pairings/x402-exact-cardano.md) | |
| [Algorand](./rails/algorand.md) | | [Algorand](./pairings/x402-exact-algorand.md) | |

What a signature proves on each ledger, and what only the ledger can say, is one table in the [TypeScript package's
page](../typescript/README.md#the-sellers-side-reading-is-not-judging).
