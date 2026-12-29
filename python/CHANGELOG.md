# Changelog

Every release of `integraledger-lcp`, newest first. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Before 1.0.0, a minor release could remove or rename modules
and their names and change a function's arguments or answers; a patch release did not.

## [1.0.0] - 2026-12-30

### Added

- `read_signed_act` of every rail gives `act` too: all that the act says, as `decode_signed_act` gives it.
- `pairings.mpp_charge_evm`: `read_act(signed_act, network, h)` says whether an act carries H itself or H's nonce, and
  then what it is for, beside what `read_signed_act` says. It refuses an act that carries neither.
- `pairings.mpp_charge_tempo`: `signed_act_from_payload` reads what the method's Go client, `mpp-go`, sends where the
  seller's side pays the fee.

### Changed

- It depends on `integraledger-lcp-core` 1.0.0, which makes H of a file of any format and makes no file itself.
- The readers of x402 and MPP read JSON by that version's rule, wherever in a message it stands. A number is refused, by
  `inexact-number`, where it is another number once it is held as a double and written again in its shortest form. So
  `1152921504606847000` is now taken, `1152921504606846976` is refused as before, and `0.10000000000000001` is now
  refused. Three more are refused, each by its word: a negative zero (`negative-zero`), a lone surrogate
  (`lone-surrogate`) and a noncharacter of Unicode (`noncharacter`).
- The package holds what is run, and no longer the vectors. They are in the repository, in
  [`vectors/`](https://github.com/IntegraLedger/lcp/tree/main/vectors).

## [0.11.0] - 2026-12-24

This is a breaking release. Every rail now has the same names, Tempo and MPP are new, and code written for 0.10.0 needs
the changes listed here. What 0.10.0 had is there under these names:

| 0.10.0 | Now |
|---|---|
| `build_transfer_with_authorization(domain, authorization, h)` | `build_act(terms, h)`, which gives `{"act", "toSign"}`: `toSign` is the typed data |
| `TRANSFER_WITH_AUTHORIZATION_TYPES` | `toSign["types"]` |
| `encode_signed_act(act)` | `encode_signed_act(act, signature)` |
| `decode_signed_act(data)`, with the members `domain`, `message` and `signature` | The same name. The members of `message` stand beside `domain`, and `hash` is H, in bytes, in the place of `nonce` |
| `read_signed_act(data)` | `read_signed_act(data, network)`, which gives `proved` too |
| `domain_from_requirements(accepted)` | `domain_of(accepted)` |
| `REQUIRED_EXTRA`, `NETWORK_NAMESPACE` | `extra_for(name, version)`, `network_of(accepted)` |
| The types `Eip3009Domain`, `Authorization`, `TransferWithAuthorization`, `TransferWithAuthorizationTypedData` | `Domain`, `Terms`, `Act`, `TypedData` |

### Changed

- **On EVM, `read_signed_act` answers for a signature that is not the payer's own key's, where 0.10.0 refused it.** The
  account can be a contract, whose signature only its ledger can judge. `proved` says whether the account's own key
  signed. Whoever took an answer for proof must look at `proved`.
- **The bytes of a signed act on EVM are others**: the signature stands in them whole, whatever its length, and not as
  `v`, `r` and `s`. Bytes that 0.10.0 wrote are refused. An act in an x402 payload is what it was.
- A key's signature on EVM whose `v` is written as 0 or 1 is written with 27 or 28, as tokens take it.
- An act for another network than the one asked about is refused.
- The words `high-s` and `unrecoverable` are gone. `no-hash`, `not-this-act`, `unsupported-signature` and
  `wrong-network` are new.
- The chain's number of an `eip155` name is not 0 and has 32 digits at the most. A number written as text in a payload
  has 78 at the most.
- What a stranger can send is answered, or refused by an error with a `code`, whatever stands in it. Every refusal is the
  `Refusal` of `integraledger-lcp-core`, which is a `ValueError`.
- The page says what a seller must see to beside what the package reads, and what to ask each ledger.
- The vectors stand in a folder for each kind, `integraledger_lcp/vectors/rails/evm.json`, and in one form, which the
  README describes.

### Added

- `integraledger_lcp.rails.tempo`: H as the memo of a TIP-20 `transferWithMemo`, in a Tempo Transaction.
- `integraledger_lcp.protocols.mpp`: H and the link to the ATR in the `Payment` HTTP authentication scheme.
- `integraledger_lcp.pairings.mpp_charge_evm` and `integraledger_lcp.pairings.mpp_charge_tempo`: MPP's `charge` by the
  methods `evm` and `tempo`.
- On every rail, `hash_in_place(h)` and `is_network(name)`.
- Dependencies on `eth-keys` 0.8.0 and `pycryptodome` 3.24.1, both of which `eth-account` already brought.

## [0.10.0] - 2026-12-16

The first release on PyPI. Its version is that of the TypeScript package, `@integraledger/lcp` 0.10.0, which passes the
same vectors.

### Added

There are three kinds of module and no others: a rail, an outside protocol, and a pairing of one protocol with one rail.
The import name is `integraledger_lcp`.

| Module | Names |
|---|---|
| `integraledger_lcp.rails.evm` | `H_PLACE`, `TRANSFER_WITH_AUTHORIZATION_TYPES`, `build_transfer_with_authorization`, `encode_signed_act`, `decode_signed_act`, `read_signed_act`, and the types `Eip3009Domain`, `Authorization`, `TransferWithAuthorization`, `TransferWithAuthorizationTypedData`, `SignedAct`, `ReadSignedAct` |
| `integraledger_lcp.protocols.x402` | `X402_VERSION`, `PLACES`, `LEGAL_CONTEXT_SCHEMA`, `HEADERS`, `place_legal_context`, `read_payment_required`, `read_payment_payload`, `encode_payment_required_header`, `decode_payment_required_header`, `encode_payment_signature_header`, `decode_payment_signature_header`, and the types `ResourceInfo`, `PaymentRequirements`, `Extension`, `PaymentRequired`, `PaymentPayload`, `ReadLegalContext` |
| `integraledger_lcp.pairings.x402_exact_evm` | `SCHEME`, `NETWORK_NAMESPACE`, `ASSET_TRANSFER_METHOD`, `REQUIRED_EXTRA`, `domain_from_requirements`, `payload_from_signed_act`, `signed_act_from_payload`, and the types `ExactEvmAuthorization`, `ExactEvmPayload` |

- A rail imports no protocol, a protocol imports no rail, and a pairing imports exactly one rail and one protocol. The
  build refuses a package that crosses these lines.
- A refusal is an exception whose `code` is one fixed word naming it.
- `integraledger_lcp/vectors/`: a copy of the shared vectors, a case for every export of every module.
- A dependency on `integraledger-lcp-core` 0.1.0, and on `eth-account` 0.14.0.
