# Changelog

Every release of `@integraledger/lcp`, newest first. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Before 1.0.0, a minor release could remove or rename entry
points and exports and change a function's arguments or answers; a patch release did not.

Versions 0.1.0 to 0.9.1 were released from the repository
[IntegraLedger/integra-protocol](https://github.com/IntegraLedger/integra-protocol), and their entries are in its
`lcp/CHANGELOG.md`. From 0.10.0 the package is released from [IntegraLedger/lcp](https://github.com/IntegraLedger/lcp).

## [1.0.0] - 2026-12-30

### Added

- `readSignedAct` of every rail gives `act` too: all that the act says, as `decodeSignedAct` gives it.
- `pairings/mpp-charge-evm`: `readAct(signedAct, network, h)` says whether an act carries H itself or H's nonce, and then
  what it is for, beside what `readSignedAct` says. It refuses an act that carries neither.
- `pairings/mpp-charge-tempo`: `signedActFromPayload` reads what the method's Go client, `mpp-go`, sends where the
  seller's side pays the fee.
- `rails/hedera`: `isActSignedBy(bytes, key)`, whether an account's key signed every body of an act, and nobody else did.

### Changed

- It depends on `@integraledger/lcp-core` 1.0.0, which makes H of a file of any format and makes no file itself.
- The readers of x402 and MPP read JSON by that version's rule, wherever in a message it stands. A number is refused, by
  `inexact-number`, where it is another number once it is held as a double and written again in its shortest form. So
  `1152921504606847000` is now taken, `1152921504606846976` is refused as before, and `0.10000000000000001` is now
  refused. Three more are refused, each by its word: a negative zero (`negative-zero`), a lone surrogate
  (`lone-surrogate`) and a noncharacter of Unicode (`noncharacter`).
- A `bigint` in a message that is written, as in MPP's `request`, is written as a number where a double holds it, and is
  no longer refused by `no-json-form`.
- The package holds what is run, and no longer the vectors or source maps. The vectors are in the repository, in
  [`vectors/`](https://github.com/IntegraLedger/lcp/tree/main/vectors).

### Fixed

- Every entry point can be bundled for a browser. `@integraledger/lcp-core` 0.2.0 imported `node:crypto`, and so none
  could.
- The vectors of `rails/solana` said of one case that its act had landed on Solana's devnet, and it had not. The case
  now holds a payment that is there, and the vectors name its transaction.
- `pairings/x402-exact-solana`: the vectors said that their payment was one of a sale on devnet. It was written by hand,
  and they now say so.

## [0.11.0] - 2026-12-24

This is a breaking release. Every rail now has the same names, seven rails are new, and code written for 0.10.0 needs
the changes listed under "Changed" and "Removed".

### Added

- **Rails:** `rails/tempo`, `rails/solana`, `rails/stellar`, `rails/hedera`, `rails/xrpl`, `rails/cardano` and
  `rails/algorand`.
- **The protocol MPP,** the `Payment` HTTP authentication scheme: `protocols/mpp`.
- **Pairings:** x402's `exact` on every one of those rails but Tempo, and MPP's `charge` on `evm`, `tempo` and `solana`.
- **One shape for every rail:** `H_PLACE`, `hashInPlace`, `buildAct`, `encodeSignedAct`, `decodeSignedAct`,
  `readSignedAct` and `isNetwork`. `buildAct` gives what the buyer signs, and `hashInPlace` gives H as it is written in
  its place, for whoever builds payments with a ledger's own library.
- **Accounts that are contracts** (ERC-1271) on `rails/evm`. A signature can be of any length. `readSignedAct` answers
  `proved`: whether the bytes alone show that the account's own key signed. Where it is false, only the ledger can say.
- `termsOf` of MPP's pairings gives the H that a client signs for the request, beside what the charge asks for.

### Changed

- `rails/evm`: `buildTransferWithAuthorization(domain, authorization, h)` is `buildAct({ domain, ...authorization },
  h)`, and gives `{ act, toSign }`. `encodeSignedAct` takes the act and the signature. An act's members stand side by
  side, with H as `hash`; `Eip3009Domain` is `Domain`. `readSignedAct` takes the network's name too, and refuses an act
  for another.
- `rails/evm`: the byte form of a signed act holds the signature's bytes, and no longer `v`, `r` and `s`. That form is
  this package's own and stands in no protocol.
- `rails/evm`: `signer` is the account that the act names. A signature that another key made is no refusal any more,
  since that key can own the contract at the account: `proved` is false.
- `rails/evm`: a key's signature whose `v` is written as 0 or 1 is written with 27 or 28, as tokens take it.
- `pairings/x402-exact-evm`: `domainFromRequirements` is `domainOf`. `NETWORK_NAMESPACE` and `REQUIRED_EXTRA` are gone:
  `networkOf` reads the network, and `extraFor` gives the members of `extra`.
- The refusal words `high-s` and `unrecoverable` are gone. A signature in its second form is `bad-form`, and one that no
  key can have made is `wrong-signer`.
- Addresses and signatures of `rails/evm` are taken as `string` and given back as `0x…` in lower case. `0X` is refused.
- The chain's number of an `eip155` name has 32 digits at the most, and where MPP writes it as a number of JSON, 53
  bits.
- **A ledger's library is installed by whoever uses that ledger.** Each is an optional peer dependency: for `rails/evm`
  install `viem` beside this package.
- The bytes that a unit gives are typed `Uint8Array<ArrayBuffer>`, so that `fetch`, `Blob` and `crypto.subtle` take them.
- What a stranger can send is answered, or refused by an error with a `code`, whatever stands in it. The bytes of an act
  are copied before they are read.
- The page says what a seller must see to beside what the package reads, and what to ask each ledger.
- The vectors have one file for each entry point, in a folder for each kind, and one form for bytes and whole numbers.

### Removed

- `rails/evm`: `TRANSFER_WITH_AUTHORIZATION_TYPES`, which is `toSign.types` of what `buildAct` gives, and the types
  `Authorization`, `TransferWithAuthorization` and `TransferWithAuthorizationTypedData`: `Terms`, `Act` and `BuiltAct`
  are in their place.
- `pairings/x402-exact-evm`: the type `ExactEvmAuthorization`, which is the `authorization` of `ExactEvmPayload`.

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
