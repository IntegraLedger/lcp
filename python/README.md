# integraledger-lcp

Where an agreement's hash goes in a payment, on each ledger and in each payment protocol, under the
[Legal Context Protocol](https://github.com/IntegraLedger/lcp).

A buyer and a seller agree to an Agentic Transaction Record (ATR). **H** is the SHA-256 of its exact bytes. When the
buyer signs a payment that carries H, that payment is the public, lasting proof of what was agreed. The protocol says
that H is carried. This package says where, for each ledger and each protocol it covers, and does the three things that
follow: it builds what the buyer signs, it writes the signed act, and it reads H back with who signed and who is paid.

```sh
pip install integraledger-lcp
```

Python 3.12 or later. The import name is `integraledger_lcp`. The ATR and H themselves are
[`integraledger-lcp-core`](https://github.com/IntegraLedger/lcp-core)'s. The TypeScript package,
[`@integraledger/lcp`](https://github.com/IntegraLedger/lcp/tree/main/typescript), covers more ledgers. What both cover
they do alike: both pass the same vectors.

## Every ledger, the same way

Each ledger is one module, `integraledger_lcp.rails.<name>`, and each has the same names. Who has read one knows them
all.

| Name | What it is |
|---|---|
| `H_PLACE` | Where H goes |
| `hash_in_place(h)` | H as it is written there, to give to the ledger's own library if you build payments with that |
| `build_act(terms, h)` | `{"act", "toSign"}`: a payment that carries H, and what the buyer's key or wallet is given to sign |
| `encode_signed_act(act, signature)` | The signed payment's bytes |
| `decode_signed_act(data)` | All that those bytes say. No signature is checked |
| `read_signed_act(data, network)` | `{"hash", "signer", "named", "proved"}`: H, the account that signed, the account paid, and whether the bytes alone prove the signature |
| `is_network(name)` | Whether a [CAIP-2](https://chainagnostic.org/CAIPs/caip-2) name is one of this ledger's networks |

| Module | Where H goes | `proved` |
|---|---|---|
| `rails.evm` | The nonce of an EIP-3009 `TransferWithAuthorization` | Where the account's own key signed. Else the account can be a contract, which its ledger must be asked about (ERC-1271) |
| `rails.tempo` | The memo of a TIP-20 `transferWithMemo` | Always. Signatures of other kinds than secp256k1 are refused |

An act shows for which network it was signed, and is refused for another.

## Protocols, and a protocol on a ledger

A protocol's module puts H and the link to the ATR into its messages and reads them back: `protocols.x402` (version 2)
and `protocols.mpp` (the `Payment` HTTP authentication scheme). A pairing carries one ledger's signed act in one
protocol's payment.

| | `pairings.x402_exact_evm` | `pairings.mpp_charge_evm`, `pairings.mpp_charge_tempo` |
|---|---|---|
| Names | `SCHEME` | `METHOD`, `INTENT` |
| The seller's side | `extra_for(…)`: what `extra` must hold | `request_for(terms, …)` |
| Reading that | `network_of(accepted)` | `terms_of(request)` |
| The act into a payment | `payload_from_signed_act(data, …)` | `payload_from_signed_act(data, …)` |
| And out of it | `signed_act_from_payload(payload, …)` | `signed_act_from_payload(payload, …)` |

A client of MPP's method `evm` makes the act's nonce by itself, from the challenge's id and realm. `challenge_for(h, …)`
makes those two from H, and the act's `hash` is then `nonce_for(h, …)`, which stands for H.

## An example: a buyer pays by x402 on Base, and the seller reads it

```python
from eth_account import Account
from integraledger_lcp.pairings.x402_exact_evm import domain_of, payload_from_signed_act, signed_act_from_payload
from integraledger_lcp.protocols.x402 import place_legal_context
from integraledger_lcp.rails.evm import build_act, encode_signed_act, read_signed_act
from integraledger_lcp_core import hash_atr

# The seller offers an agreement.
atr = b"The seller's report on tides, for 0.01 USDC. No refunds."
h = hash_atr(atr)
accepted = {
    "scheme": "exact",
    "network": "eip155:84532",
    "amount": "10000",
    "asset": "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
    "payTo": "0x70997970C51812dc3A010C7d01b50e0d17dc79C8",
    "maxTimeoutSeconds": 60,
    "extra": {"name": "USDC", "version": "2"},
}
resource = {"url": "https://seller.example/report"}
offer = place_legal_context(
    {"x402Version": 2, "resource": resource, "accepts": [accepted]},
    h,
    "https://seller.example/atr/k7VdYqZw1uJmH6cnR0aA-g",
)

# The buyer has fetched the ATR, checked that its hash is the offer's, and agrees: it signs a payment that carries H.
buyer = Account.from_key("0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80")
[required] = offer["accepts"]
built = build_act(
    {
        "domain": domain_of(required),
        "from": buyer.address,
        "to": required["payTo"],
        "value": int(required["amount"]),
        "validAfter": 0,
        "validBefore": 1893456000,
    },
    h,
)
signature = buyer.sign_typed_data(full_message=built["toSign"]).signature
signed = encode_signed_act(built["act"], signature.to_0x_hex())
payload = payload_from_signed_act(signed, required)

# The seller reads back who agreed to what.
read = read_signed_act(signed_act_from_payload(payload, required), required["network"])
print(read["hash"] == h, read["signer"], read["named"], read["proved"])
```

```text
True 0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266 0x70997970c51812dc3a010c7d01b50e0d17dc79c8 True
```

## What it does not say

- **Reading H shows what was agreed, and not that anyone was paid.** Whether an act pays enough, whether its ledger
  would take it and whether it has landed are for whoever sells to find out. Nothing here reads a ledger, calls a
  service, reads a clock or holds a key: the same input always gives the same output.
- **One H is one sale.** Not every ledger refuses a second payment with the same H. Whoever sells counts each H once.
- **The link to an ATR may point to any https host.** Its hash vouches for it, and not the host: fetch it, hash it, and
  compare.

## Refusals

A function refuses what it is given by an exception whose `code` is one fixed word, such as `bad-form`, `not-this-act`
or `wrong-signer`. Its message explains it and is not fixed. All of the words are in
[`_shared/refusal.py`](./src/integraledger_lcp/_shared/refusal.py); a refusal that `integraledger-lcp-core` raises
carries that package's own.

## Vectors

[`vectors/`](../vectors) has one file for each module: cases for every function and every refusal, with acts that landed
on public ledgers among them. They are independent of any language. A case is `{ name, function, input, output }`, or
`refusal` in the place of `output`; bytes are written `{ "bytes": "<hex>" }` and whole numbers past what JSON holds
`{ "whole": "<decimal>" }`. The wheel holds a copy, `integraledger_lcp/vectors/`, with the files of the ledgers that
only the TypeScript package covers.

## License

[Apache-2.0](./LICENSE)
