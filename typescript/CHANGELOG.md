# Changelog

Every release of `@integraledger/lcp`, newest first. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). While the version is 0.x, a minor release may remove or
rename entry points and exports and change a function's arguments or answers; a patch release does not.

Versions 0.1.0 to 0.9.1 were released from the repository
[IntegraLedger/integra-protocol](https://github.com/IntegraLedger/integra-protocol), and their entries are in its
`lcp/CHANGELOG.md`. From 0.10.0 the package is released from [IntegraLedger/lcp](https://github.com/IntegraLedger/lcp).

## [0.10.0] - 2026-12-16

This is a breaking release. The package is rewritten, and no entry point of 0.9.1 remains. Code written for 0.9.1 does
not run on 0.10.0 without change.

### The entry points, as they now are

There are three kinds of entry point and no others: a rail, an outside protocol, and a pairing of one protocol with one
rail.

| Entry point | Exports |
|---|---|
| `@integraledger/lcp/rails/evm` | `H_PLACE`, `TRANSFER_WITH_AUTHORIZATION_TYPES`, `buildTransferWithAuthorization`, `encodeSignedAct`, `decodeSignedAct`, `readSignedAct`, and the types `Hex`, `Eip3009Domain`, `Authorization`, `TransferWithAuthorization`, `TransferWithAuthorizationTypedData`, `SignedAct`, `ReadSignedAct` |
| `@integraledger/lcp/protocols/x402` | `X402_VERSION`, `PLACES`, `LEGAL_CONTEXT_SCHEMA`, `HEADERS`, `placeLegalContext`, `readPaymentRequired`, `readPaymentPayload`, `encodePaymentRequiredHeader`, `decodePaymentRequiredHeader`, `encodePaymentSignatureHeader`, `decodePaymentSignatureHeader`, and the types `ResourceInfo`, `PaymentRequirements`, `Extension`, `PaymentRequired`, `PaymentPayload`, `ReadLegalContext` |
| `@integraledger/lcp/pairings/x402-exact-evm` | `SCHEME`, `NETWORK_NAMESPACE`, `ASSET_TRANSFER_METHOD`, `REQUIRED_EXTRA`, `domainFromRequirements`, `payloadFromSignedAct`, `signedActFromPayload`, and the types `ExactEvmAuthorization`, `ExactEvmPayload` |

A rail imports no protocol, a protocol imports no rail, and a pairing imports exactly one rail and one protocol. The
build refuses a package that crosses these lines.

Each entry point answers both `import` and `require()`, as in 0.9.1.

### Removed

- Every entry point of 0.9.1: the package root (`@integraledger/lcp`), and `/a2a`, `/ack`, `/acp`, `/ap2`, `/aptos`,
  `/avm`, `/bounds`, `/card`, `/cardano`, `/casper`, `/ccd`, `/core`, `/discovery`, `/evm`, `/hedera`,
  `/legal-context-return`, `/lightning`, `/mpp`, `/near`, `/polkadot`, `/registry`, `/spend-permissions`, `/stacks`,
  `/starknet`, `/stellar`, `/sui`, `/svm`, `/tempo`, `/tron`, `/tvm`, `/ucp`, `/x402`, `/x402-batch-settlement`,
  `/x402-exact-solana`, `/x402-exact-stellar`, `/x402-exact-xrpl`, `/x402-upto-solana`, `/x402-upto-xrpl` and `/xrpl`.
  The EVM rail and x402 are now `/rails/evm` and `/protocols/x402`, with other exports; the x402 `exact` scheme on the
  EVM rail is `/pairings/x402-exact-evm`. No other rail, protocol or pairing is in this release.
- The ATR and H. Assembling and hashing the ATR, comparing hashes, the forms H is written in, and the seller's discovery
  document are in [`@integraledger/lcp-core`](https://github.com/IntegraLedger/lcp-core), which this package depends
  on.
- Reading a ledger, and the status of a payment. No function of this package reads a ledger or calls a service.
- The `profiles/` folder, `LICENSE-UNICODE`, and the optional peer dependencies on rail libraries.

### Added

- A refusal is an `Error` whose `code` is one fixed word naming it. The vectors name the word for every case that
  expects a refusal.
- `vectors/`: the shared vectors, a case for every export of every entry point. The Python package
  `integraledger-lcp` 0.10.0 is checked against the same files.
- A dependency on `@integraledger/lcp-core` 0.1.0, and on `viem` 2.58.13.
