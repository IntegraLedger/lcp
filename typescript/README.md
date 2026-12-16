# @integraledger/lcp

The rail units, protocol units and pairings of the Legal Context Protocol, in
TypeScript.

Under the protocol, a buyer agrees to an Agentic Transaction Record (ATR), and H, the SHA-256 of the ATR's exact bytes,
is carried in the payment. The protocol does not say where H goes on a given rail or in a given outside protocol. Each
entry point of this package answers that one question for one rail, one protocol, or one protocol's payment on one rail,
and gives the functions that put H there and read it back.

Every function is deterministic. None reads a ledger, calls a service, reads a clock or holds a key. The ATR and H
themselves are [`@integraledger/lcp-core`](https://github.com/IntegraLedger/lcp-core)'s, which this package depends on.

```sh
npm install @integraledger/lcp
```

Node.js 24.22.1 or later. The package is an ES module.

## Entry points

There are three kinds, and no others: a rail, a protocol, and a pairing of one protocol with one rail. A rail imports no
protocol, a protocol imports no rail, and a pairing imports exactly one of each.

| Entry point | What it holds |
|---|---|
| `@integraledger/lcp/rails/evm` | The EVM rail: H as the nonce of an EIP-3009 `TransferWithAuthorization` |
| `@integraledger/lcp/protocols/x402` | x402 version 2: H and the link to the ATR in a `PaymentRequired` and a `PaymentPayload` |
| `@integraledger/lcp/pairings/x402-exact-evm` | x402's `exact` scheme on the EVM rail's EIP-3009 authorization |

### `@integraledger/lcp/rails/evm`

H rides whole, unchanged, as the authorization's `nonce` (`H_PLACE`).

- `buildTransferWithAuthorization(domain, authorization, h)` gives the EIP-712 typed data the buyer signs: a transfer
  authorization on the token's domain, with H as its nonce. `TRANSFER_WITH_AUTHORIZATION_TYPES` are its types.
- `encodeSignedAct(act)` and `decodeSignedAct(bytes)` give a signed act (the domain, the authorization and the 65-byte
  signature) in one byte form and back. The form is the ABI encoding of the domain followed by the arguments of
  `transferWithAuthorization(from, to, value, validAfter, validBefore, nonce, v, r, s)`. This byte form is Integra's
  own. It is no part of EIP-3009 or of x402, and it appears on no ledger and in no message of an outside protocol.
- `readSignedAct(bytes)` gives H, the account that signed, recovered from the signature, and the account the act names.
  It is asynchronous.

A signature in its high-s form, or one that no account can have made, is refused wherever one is read or written.
`chainId`, `value`, `validAfter` and `validBefore` are `bigint`s.

### `@integraledger/lcp/protocols/x402`

H and the link to the ATR ride as `atrHash` and `legalContextUrl` in every `accepts[].extra` of a `PaymentRequired`,
echoed in a `PaymentPayload`'s `accepted.extra`, and as the `legalContext` entry of the top-level `extensions` map
(`PLACES`, `LEGAL_CONTEXT_SCHEMA`).

- `placeLegalContext(message, h, legalContextUrl)` gives a copy of a `PaymentRequired` with H and the link in every
  place. A message that already holds any of them is refused.
- `readPaymentRequired(message)` and `readPaymentPayload(message)` give `{ hash, legalContextUrl }`. Every place must
  hold them, and all must agree. Where the `legalContext` entry holds a reference of a type not recognised, it is
  ignored (LCP §8.2) and the result is `null`.
- `encodePaymentRequiredHeader`, `decodePaymentRequiredHeader`, `encodePaymentSignatureHeader` and
  `decodePaymentSignatureHeader` give and read the `PAYMENT-REQUIRED` and `PAYMENT-SIGNATURE` header values (`HEADERS`).
  A header is refused for a byte-order mark at its start, a whole number too large to be held exactly, or a member
  named twice.

### `@integraledger/lcp/pairings/x402-exact-evm`

`SCHEME`, `NETWORK_NAMESPACE`, `ASSET_TRANSFER_METHOD` and `REQUIRED_EXTRA` name what the pairing joins.

- `domainFromRequirements(accepted)` gives the token's EIP-712 domain from the accepted requirements.
- `payloadFromSignedAct(signedAct, accepted)` carries a signed act's bytes as `PaymentPayload.payload`. Requirements
  whose domain is not the act's are refused.
- `signedActFromPayload(payload, accepted)` gives the act's bytes back.

## Example

```ts
import { placeLegalContext, readPaymentRequired, encodePaymentRequiredHeader } from "@integraledger/lcp/protocols/x402";
import { buildTransferWithAuthorization } from "@integraledger/lcp/rails/evm";

const h = Uint8Array.from(Buffer.from("aa981bedf8088c991597222e540344c32a50aae0964204a973f919f89371fd78", "hex"));

const required = placeLegalContext(
  {
    x402Version: 2,
    resource: { url: "https://seller.example/report", description: "One report", mimeType: "application/json" },
    accepts: [
      {
        scheme: "exact",
        network: "eip155:84532",
        amount: "10000",
        asset: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
        payTo: "0x70997970c51812dc3a010c7d01b50e0d17dc79c8",
        maxTimeoutSeconds: 300,
        extra: { name: "USDC", version: "2" },
      },
    ],
  },
  h,
  "https://seller.example/atr/k7VdYqZw1uJmH6cnR0aA-g",
);
const header = encodePaymentRequiredHeader(required);
console.log(readPaymentRequired(required)?.legalContextUrl);

const typedData = buildTransferWithAuthorization(
  { name: "USDC", version: "2", chainId: 84532n, verifyingContract: "0x036cbd53842c5426634e7929541ec2318f3dcf7e" },
  {
    from: "0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266",
    to: "0x70997970c51812dc3a010c7d01b50e0d17dc79c8",
    value: 10000n,
    validAfter: 0n,
    validBefore: 1893456000n,
  },
  h,
);
console.log(typedData.message.nonce);
```

```text
https://seller.example/atr/k7VdYqZw1uJmH6cnR0aA-g
0xaa981bedf8088c991597222e540344c32a50aae0964204a973f919f89371fd78
```

## Refusals

A function refuses an input by throwing an `Error` whose `code` is one fixed word naming the refusal, such as
`wrong-type`, `bad-form`, `high-s` or `disagree`. A refusal raised by `@integraledger/lcp-core` carries that package's
word. The message explains the refusal and is not fixed. Act on the `code`.

## Vectors

The package ships a copy of the shared vectors in `vectors/`: language-independent cases for every exported function
and constant of each entry point. The Python package, `integraledger-lcp`, is checked against the same files.

## License

[Apache-2.0](./LICENSE)
