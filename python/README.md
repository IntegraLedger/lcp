# integraledger-lcp

The rail units, protocol units and pairings of the Legal Context Protocol, in
Python.

Under the protocol, a buyer agrees to an Agentic Transaction Record (ATR), and H, the SHA-256 of the ATR's exact bytes,
is carried in the payment. The protocol does not say where H goes on a given rail or in a given outside protocol. Each
module of this package answers that one question for one rail, one protocol, or one protocol's payment on one rail,
and gives the functions that put H there and read it back.

Every function is deterministic. None reads a ledger, calls a service, reads a clock or holds a key. The ATR and H
themselves are [`integraledger-lcp-core`](https://github.com/IntegraLedger/lcp-core)'s, which this package depends on.

```sh
pip install integraledger-lcp
```

Python 3.12 or later. The import name is `integraledger_lcp`.

## Modules

There are three kinds, and no others: a rail, a protocol, and a pairing of one protocol with one rail. A rail imports no
protocol, a protocol imports no rail, and a pairing imports exactly one of each. The build refuses a package that
crosses these lines.

| Module | What it holds |
|---|---|
| `integraledger_lcp.rails.evm` | The EVM rail: H as the nonce of an EIP-3009 `TransferWithAuthorization` |
| `integraledger_lcp.protocols.x402` | x402 version 2: H and the link to the ATR in a `PaymentRequired` and a `PaymentPayload` |
| `integraledger_lcp.pairings.x402_exact_evm` | x402's `exact` scheme on the EVM rail's EIP-3009 authorization |

### `integraledger_lcp.rails.evm`

H rides whole, unchanged, as the authorization's `nonce` (`H_PLACE`).

- `build_transfer_with_authorization(domain, authorization, h)` gives the EIP-712 typed data the buyer signs: a
  transfer authorization on the token's domain, with H as its nonce. `TRANSFER_WITH_AUTHORIZATION_TYPES` are its types.
- `encode_signed_act(act)` and `decode_signed_act(data)` give a signed act (the domain, the authorization and the
  65-byte signature) in one byte form and back. The form is the ABI encoding of the domain followed by the arguments of
  `transferWithAuthorization(from, to, value, validAfter, validBefore, nonce, v, r, s)`. This byte form is Integra's
  own. It is no part of EIP-3009 or of x402, and it appears on no ledger and in no message of an outside protocol.
- `read_signed_act(data)` gives H, the account that signed, recovered from the signature, and the account the act
  names.

A signature in its high-s form, or one that no account can have made, is refused wherever one is read or written.
`chainId`, `value`, `validAfter` and `validBefore` are `int`s.

### `integraledger_lcp.protocols.x402`

H and the link to the ATR ride as `atrHash` and `legalContextUrl` in every `accepts[].extra` of a `PaymentRequired`,
echoed in a `PaymentPayload`'s `accepted.extra`, and as the `legalContext` entry of the top-level `extensions` map
(`PLACES`, `LEGAL_CONTEXT_SCHEMA`).

- `place_legal_context(message, h, legal_context_url)` gives a copy of a `PaymentRequired` with H and the link in
  every place. A message that already holds any of them is refused.
- `read_payment_required(message)` and `read_payment_payload(message)` give `{"hash", "legalContextUrl"}`. Every place
  must hold them, and all must agree. Where the `legalContext` entry holds a reference of a type not recognised, it is
  ignored (LCP §8.2) and the result is `None`.
- `encode_payment_required_header`, `decode_payment_required_header`, `encode_payment_signature_header` and
  `decode_payment_signature_header` give and read the `PAYMENT-REQUIRED` and `PAYMENT-SIGNATURE` header values
  (`HEADERS`). A header is refused for a byte-order mark at its start, a whole number too large to be held exactly, or a
  member named twice.

### `integraledger_lcp.pairings.x402_exact_evm`

`SCHEME`, `NETWORK_NAMESPACE`, `ASSET_TRANSFER_METHOD` and `REQUIRED_EXTRA` name what the pairing joins.

- `domain_from_requirements(accepted)` gives the token's EIP-712 domain from the accepted requirements.
- `payload_from_signed_act(signed_act, accepted)` carries a signed act's bytes as `PaymentPayload.payload`.
  Requirements whose domain is not the act's are refused.
- `signed_act_from_payload(payload, accepted)` gives the act's bytes back.

## Example

```python
from integraledger_lcp.protocols.x402 import encode_payment_required_header, place_legal_context, read_payment_required
from integraledger_lcp.rails.evm import build_transfer_with_authorization

h = bytes.fromhex("aa981bedf8088c991597222e540344c32a50aae0964204a973f919f89371fd78")

required = place_legal_context(
    {
        "x402Version": 2,
        "resource": {"url": "https://seller.example/report", "description": "One report", "mimeType": "application/json"},
        "accepts": [
            {
                "scheme": "exact",
                "network": "eip155:84532",
                "amount": "10000",
                "asset": "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
                "payTo": "0x70997970c51812dc3a010c7d01b50e0d17dc79c8",
                "maxTimeoutSeconds": 300,
                "extra": {"name": "USDC", "version": "2"},
            }
        ],
    },
    h,
    "https://seller.example/atr/k7VdYqZw1uJmH6cnR0aA-g",
)
header = encode_payment_required_header(required)
print(read_payment_required(required)["legalContextUrl"])

typed_data = build_transfer_with_authorization(
    {"name": "USDC", "version": "2", "chainId": 84532, "verifyingContract": "0x036cbd53842c5426634e7929541ec2318f3dcf7e"},
    {
        "from": "0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266",
        "to": "0x70997970c51812dc3a010c7d01b50e0d17dc79c8",
        "value": 10000,
        "validAfter": 0,
        "validBefore": 1893456000,
    },
    h,
)
print(typed_data["message"]["nonce"])
```

```text
https://seller.example/atr/k7VdYqZw1uJmH6cnR0aA-g
0xaa981bedf8088c991597222e540344c32a50aae0964204a973f919f89371fd78
```

## Refusals

A function refuses an input by raising an exception whose `code` attribute is one fixed word naming the refusal, such
as `wrong-type`, `bad-form`, `high-s` or `disagree`. A refusal raised by `integraledger-lcp-core` carries that
package's word. The message explains the refusal and is not fixed. Act on the `code`.

## Vectors

The wheel ships a copy of the shared vectors in `integraledger_lcp/vectors/`: language-independent cases for every
exported function and constant of each module. The TypeScript package, `@integraledger/lcp`, is checked against the
same files.

## License

[Apache-2.0](./LICENSE)
