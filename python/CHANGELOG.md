# Changelog

Every release of `integraledger-lcp`, newest first. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). While the version is 0.x, a minor release may remove or
rename modules and their names and change a function's arguments or answers; a patch release does not.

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
