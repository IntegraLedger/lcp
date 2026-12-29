# integraledger-lcp

Integra's tested approach to the [Legal Context Protocol](https://legalcontextprotocol.org/): the best way to
implement it on each payment protocol and on each ledger that is here. It says where an agreement's hash goes in a
payment.

A buyer and a seller agree to an Agentic Transaction Record (ATR). **H** is the SHA-256 of its exact bytes. When the
buyer signs a payment that carries H, that payment is the public, lasting proof of what was agreed. The protocol says
that H is carried. This package says where, for each ledger and each protocol it covers, and does the three things that
follow: it builds what the buyer signs, it writes the signed act, and it reads H back with who signed and who is paid.

```sh
pip install integraledger-lcp
```

With it come [`integraledger-lcp-core`](https://github.com/IntegraLedger/lcp-core), which makes H and reads and writes
its forms, and `eth-account`, whose accounts sign. Python 3.12 or later. The import name is `integraledger_lcp`.
[`@integraledger/lcp`](https://github.com/IntegraLedger/lcp/tree/main/typescript), the TypeScript package, covers more
ledgers. What both cover they do alike, by the same vectors.

## Every ledger, the same way

Each ledger is one module, `integraledger_lcp.rails.<name>`, and each has the same names. Who has read one knows them
all. [A page for each unit](https://github.com/IntegraLedger/lcp/tree/main/units) says why H goes where it does, and
what a landed transaction shows, by the names that TypeScript has.

| Name | What it is |
|---|---|
| `H_PLACE` | Where H goes |
| `hash_in_place(h)` | H as it is written there, to give to the ledger's own library if you build payments with that |
| `build_act(terms, h)` | `{"act", "toSign"}`: a payment that carries H, and what the buyer's key or wallet is given to sign |
| `encode_signed_act(act, signature)` | The signed payment's bytes. The signature is text: `0x` and hex digits |
| `decode_signed_act(data)` | What those bytes say of the payment. No signature is checked |
| `read_signed_act(data, network)` | `{"hash", "signer", "named", "proved", "act"}`: H, the account that the act names as its signer, the account paid, whether the bytes alone prove that this signer's own key signed, and all that the act says, as `decode_signed_act` gives it |
| `is_network(name)` | Whether a [CAIP-2](https://chainagnostic.org/CAIPs/caip-2) name can be one of this ledger's networks |

| Module | Where H goes | What the key signs: `toSign` | With an account of `eth-account` |
|---|---|---|---|
| `rails.evm` | The nonce of an EIP-3009 `TransferWithAuthorization` | EIP-712 typed data | `sign_typed_data(full_message=…)` |
| `rails.tempo` | The memo of a TIP-20 `transferWithMemo` | 32 bytes, as they stand. For an account whose owners can be replaced, its wallet makes of them what each owner signs | `unsafe_sign_hash(…)` |

What an act can say differs between the ledgers, and so do its `terms`: the type `Terms` of each module names them, with
a word on each. A member by a name that the ledger's terms have not is passed over. Addresses come back in lower case.

## The buyer's side: before you sign

`build_act` builds what it is told to, and reads no agreement. Before the key signs, see that:

1. **The ATR is the one that the offer names.** `read_payment_required` for x402, and `read_challenge` for MPP, give H
   and the link. Fetch the ATR, hash it, and compare. The link may point to any https host: the hash vouches for the
   ATR, and not the host.
2. **The offer asks for what the ATR says:** the amount, the asset, the payee and the network. How long your payment
   stays good is the seller's wish too. Set a limit of your own.
3. **A client of another make signs that same H,** where you pay with one. An ordinary client copies it from the
   seller's message on MPP's `tempo`, and does not know what it is: `terms_of(request)["hash"]` is the H that it signs.
   On MPP's `evm` it makes its nonce of the challenge's `id` and `realm`: these must be `challenge_for(h, "charge",
   network, token)`. For x402 an ordinary client knows of no H: build the payment here, or put `hash_in_place(h)` in its
   place with another library.

Whoever builds a payment for MPP's `evm` here gives `build_act` the 32 bytes of `nonce_for(h, "charge", network, token)`
in the place of H: that method has none for H itself.

## The seller's side: reading is not judging

`read_signed_act` knows nothing of your sale, and this package asks no ledger. An act that carries another H, or pays
someone else, or pays a hundredth of the price, reads as well as the right one. Before you give anything for an act, see
that:

1. **`hash` is your H, made for this one sale.** Keep H for an act while that one is landing, and count the sale as paid
   when it has: one that never lands must not use the sale up. On MPP's `evm`, `hash` is the `nonce_for` of your H.
   There `read_act(data, network, h)` says whether the act carries your H itself or that nonce, and refuses any other.
2. **`named` is the account you are to be paid at,** in lower case.
3. **The asset, the amount and the time are what you asked for.** `decode_signed_act` gives them.
4. **The fee is one that you would pay,** where your side pays it. On `rails.tempo` the buyer has written it: `gasLimit`
   times `maxFeePerGas`, which divided by 10^12 is in the smallest unit of a token with six decimals. Where you offered
   to pay no fee, `feePayerSignature` is `"none"`.
5. **The signature is the payer's.** `proved: False` says that nobody is shown to have signed: a forgery reads the same
   as a good signature that only the ledger can judge. Ask before you sign for a fee, or refuse:

   | Module | `proved` | What to ask the ledger |
   |---|---|---|
   | `rails.evm` | True for the signature of the account's own key in the form that tokens take, and false for all else | Whether the account is a contract that takes the signature: its `isValidSignature`, given the EIP-712 hash of `build_act(act, act["hash"])["toSign"]` and `act["signature"]`, answers `0x1626ba7e`. An account with no code answers nothing: refuse |
   | `rails.tempo` | True for a key's signature, and false for that of an account whose owners can be replaced (TIP-1107), which names the account. A signature by another key of this kind is some other account's: where you expect one buyer, compare `signer` | Where true, whether the key still signs for its account: `getConfigCommitment(signer)` of `0xAACC000000000000000000000000000000000000` answers zero. Where false, whether the owners signed: `verifyConfigurableAccount(signer, toSign, act["signature"])` of `0x5165300000000000000000000000000000000000`, with the `toSign` of `build_act(act, act["hash"])`, answers true. A revert is a no |

   `act` is what `decode_signed_act` gives. An account can have barred its own key since, or carry code that a token
   asks whatever key signed: that too is the ledger's to say.
6. **The ledger takes it, on your network, and pays you.** On `rails.tempo` the act is sent as it stands where the buyer
   pays the fee, and else waits for the signature of whoever does. On `rails.evm` it waits for a transaction around it.
   Have the ledger try it before you sign for that: an act can be made to fail, and you would pay for it. On
   `rails.tempo`, tell the trial who signed for an account whose owners can be replaced
   (`configurableAccountSimulation`): it counts too little gas otherwise. Then the ledger's own record says what moved.
7. **You give to the right one.** An act is public once it is on its way. Whoever shows it need not be its signer.

An act shows for which network it was signed, and is refused for another. An act of `rails.evm` in x402 or MPP stands
beside no network: give `signed_act_from_payload` what you offered yourself, and never what a stranger's message repeats
of it. A signature for another chain then gives `proved: False`.

## Protocols, and a protocol on a ledger

A protocol's module puts H and the link to the ATR into its messages and reads them back: `protocols.x402` (version 2)
and `protocols.mpp` (the `Payment` HTTP authentication scheme). A pairing carries one ledger's signed act in one
protocol's payment.

| | `pairings.x402_exact_evm` | `pairings.mpp_charge_evm`, `pairings.mpp_charge_tempo` |
|---|---|---|
| Names | `SCHEME` | `METHOD`, `INTENT` |
| The seller's side | `extra_for(…)`: what `extra` must hold | `request_for(terms, h)`; on `evm`, `request_for(terms)` |
| Reading that | `network_of(accepted)` | `terms_of(request)` |
| The act into a payment | `payload_from_signed_act(data, …)` | `payload_from_signed_act(data, …)` |
| And out of it | `signed_act_from_payload(payload, …)` | `signed_act_from_payload(payload, …)` |

**From the header, and back into it.** `HEADERS` has each protocol's names. For x402, `encode_payment_required_header`
and `decode_payment_signature_header` are the seller's, and their two counterparts the buyer's. For MPP the seller makes
a challenge that holds `encode_request(request_for(…))`; `place_legal_context` puts H and the link into it,
`encode_challenge_header` writes it, and `decode_credential_header` reads what comes back. The buyer has
`decode_challenge_header`, `decode_request` and `encode_credential_header`. `read_payment_payload` and `read_credential`
give the H and the link that a buyer's message names, to find the sale by.

**An agreement by itself.** Where a sale is paid in a way that carries no H, as by card, the buyer signs the agreement
alone first, and the price is paid after it. It is an ordinary act for nothing. On every ledger the signed act is the
proof, and never a token's record of a transfer. On MPP's `evm` its challenge and its nonce are made with `"agreement"`
in the place of `"charge"`.

**Whoever settles has to take H where it stands.** Ask that of a facilitator that you did not write. On MPP's `evm`,
`nonce_for` makes the nonce as the method's own library `mppx` does at both ends. The method's draft writes it another
way, which that library does not take.

## An example: a buyer pays by x402 on Base, and the seller reads it

```python
from eth_account import Account
from integraledger_lcp.pairings.x402_exact_evm import domain_of, payload_from_signed_act, signed_act_from_payload
from integraledger_lcp.protocols.x402 import (
    PaymentRequirements,
    decode_payment_required_header,
    decode_payment_signature_header,
    encode_payment_required_header,
    encode_payment_signature_header,
    place_legal_context,
    read_payment_required,
)
from integraledger_lcp.rails.evm import build_act, decode_signed_act, encode_signed_act, read_signed_act
from integraledger_lcp_core import hash_atr, hashes_equal

now = 1893456000  # Each side takes the time from its own clock.

# The seller offers an agreement. Its id is of this one sale, so that no other sale has the same H.
atr = b"3f2a6c1e-8b4d-4e7a-9c0f-1d2e3f4a5b6c: the seller's report on tides, for 0.01 USDC. No refunds."
h = hash_atr(atr)
asked: PaymentRequirements = {
    "scheme": "exact",
    "network": "eip155:84532",
    "amount": "10000",
    "asset": "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
    "payTo": "0x70997970C51812dc3A010C7d01b50e0d17dc79C8",
    "maxTimeoutSeconds": 60,
    "extra": {"name": "USDC", "version": "2"},
}
link = "https://seller.example/atr/k7VdYqZw1uJmH6cnR0aA-g"
offer = encode_payment_required_header(
    place_legal_context(
        {"x402Version": 2, "resource": {"url": "https://seller.example/report"}, "accepts": [asked]}, h, link
    )
)

# The buyer reads the offer, and fetches the ATR that it names. What it asks for must be what the ATR says.
offered = decode_payment_required_header(offer)
named = read_payment_required(offered)
fetched = atr  # from named["legalContextUrl"]
if named is None or not hashes_equal(hash_atr(fetched), named["hash"]):
    raise SystemExit("it names another agreement")
[accepted] = offered["accepts"]
buyer = Account.from_key("0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80")
built = build_act(
    {
        "domain": domain_of(accepted),
        "from": buyer.address,
        "to": accepted["payTo"],
        "value": int(accepted["amount"]),
        "validAfter": 0,
        "validBefore": now + int(accepted["maxTimeoutSeconds"]),
    },
    named["hash"],
)
signature = buyer.sign_typed_data(full_message=built["toSign"]).signature
signed = encode_signed_act(built["act"], signature.to_0x_hex())
payment = encode_payment_signature_header(
    {
        "x402Version": 2,
        "accepted": accepted,
        "payload": payload_from_signed_act(signed, accepted),
        "extensions": offered.get("extensions", {}),
    }
)

# The seller reads who agreed to what, and holds each point to what it asked for itself.
payload = decode_payment_signature_header(payment)["payload"]
data = signed_act_from_payload(payload, asked)
read = read_signed_act(data, asked["network"])
act = decode_signed_act(data)
as_asked = (
    hashes_equal(read["hash"], h)
    and read["named"] == asked["payTo"].lower()
    and act["value"] == int(asked["amount"])
    and act["validAfter"] < now < act["validBefore"]
)
print(as_asked, read["proved"], read["signer"])
```

```text
True True 0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266
```

The rest is the ledger's to say.

## What it leaves to you

Nothing here reads a ledger, calls a service, reads a clock or holds a key. The same input always gives the same output.

What strangers send is read in time that grows with its length: some milliseconds for a signature, and about one more
for each thousand characters. Bound the header first: honest ones have some 2,000.

## Refusals

A function refuses what it is given by a `Refusal`, the `ValueError` of `integraledger_lcp_core`, whose `code` is one
fixed word. Its message explains it and is not fixed. The type of `code` names the words of `integraledger_lcp_core`
alone. Where a type checker holds your code, take the word as text: `word: str = refusal.code`.

| The word | What is wrong |
|---|---|
| `wrong-type` | A value is of another type than is asked for, or is not there |
| `bad-form` | Text or bytes are not in their one written form |
| `out-of-range` | A whole number is outside what its field holds |
| `not-this-act` | The bytes are something other than one payment, or do more |
| `no-hash` | Nothing stands in H's place in the request of a charge. What stands there and is no H is `bad-form` or `wrong-type` |
| `wrong-signer` | The signature is not that of the key or the account that the act names for it |
| `unsupported-signature` | The signature is of a kind whose account is not read here |
| `wrong-network` | The network is none of this ledger's, or the act shows that it is for another |
| `not-this-pairing` | The message is of another scheme, method or network than the pairing joins |
| `wrong-version` | The message does not say that it is of the version of its protocol that is read here |
| `already-placed` | Something already stands where H, or the link, is to be placed |
| `disagree` | Two values that must be the same are not |
| `not-json` | Bytes that are to be JSON are not UTF-8 |
| `duplicate-member` | A parameter is named twice |

A refusal that `integraledger-lcp-core` raises carries that package's own word, such as `wrong-length` for an H that is
not 32 bytes.

## Vectors

The repository holds [`vectors/`](https://github.com/IntegraLedger/lcp/tree/main/vectors), with one file for each
module, and for those of the ledgers that only the TypeScript package covers: cases for every function and every
refusal, with acts that landed on public ledgers among them. They are independent of any language. A case is
`{ name, function, input, output }`, or `refusal` in the place of `output`; bytes are written `{ "bytes": "<hex>" }` and
whole numbers past what JSON holds `{ "whole": "<decimal>" }`. Whoever writes this in another language can start there.

## License

[Apache-2.0](./LICENSE)
