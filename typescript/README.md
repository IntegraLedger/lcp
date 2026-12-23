# @integraledger/lcp

Where an agreement's hash goes in a payment, on each ledger and in each payment protocol, under the
[Legal Context Protocol](https://github.com/IntegraLedger/lcp).

A buyer and a seller agree to an Agentic Transaction Record (ATR). **H** is the SHA-256 of its exact bytes. When the
buyer signs a payment that carries H, that payment is the public, lasting proof of what was agreed. The protocol says
that H is carried. This package says where, for each ledger and each protocol it covers, and does the three things that
follow: it builds what the buyer signs, it writes the signed act, and it reads H back with who signed and who is paid.

```sh
npm install @integraledger/lcp viem   # viem is the library for Ethereum's kind of network
```

Beside it goes the library of each ledger that you use, and of no other: the table below names them. Node.js 24.22.1 or
later, as an ES module or by `require`. The ATR and H themselves are
[`@integraledger/lcp-core`](https://github.com/IntegraLedger/lcp-core)'s.

## Every ledger, the same way

Each ledger is one entry point, `@integraledger/lcp/rails/<name>`, and each has the same names. Who has read one knows
them all.

| Name | What it is |
|---|---|
| `H_PLACE` | Where H goes |
| `hashInPlace(h)` | H as it is written there, to give to the ledger's own library if you build payments with that |
| `buildAct(terms, h)` | `{ act, toSign }`: a payment that carries H, and what the buyer's key or wallet is given to sign |
| `encodeSignedAct(act, signature)` | The signed payment's bytes |
| `decodeSignedAct(bytes)` | All that those bytes say. No signature is checked |
| `readSignedAct(bytes, network)` | `{ hash, signer, named, proved }`: H, the account that signed, the account paid, and whether the bytes alone prove the signature |
| `isNetwork(name)` | Whether a [CAIP-2](https://chainagnostic.org/CAIPs/caip-2) name is one of this ledger's networks |

| `rails/` | Install beside | Where H goes | `proved` |
|---|---|---|---|
| `evm` | `viem` | The nonce of an EIP-3009 `TransferWithAuthorization` | Where the account's own key signed. Else the account can be a contract, which its ledger must be asked about (ERC-1271) |
| `tempo` | `viem` | The memo of a TIP-20 `transferWithMemo` | Always. Signatures of other kinds than secp256k1 are refused |
| `solana` | `@solana/kit` | The data of the one memo beside a token transfer, in base64url | Always |
| `stellar` | `@stellar/stellar-sdk` | A second call, `lcp`, under the authorized `transfer` | Always |
| `hedera` | `@hiero-ledger/proto` | The transaction's memo, as `lcp:sha256:0x…` | Never. Only the ledger knows an account's key: `isSignedBy` takes it |
| `xrpl` | `ripple-binary-codec`, `ripple-address-codec` | The `InvoiceID` of a `Payment` | Where the account's own key signed. Else the ledger says whether that key may |
| `cardano` | nothing | The CIP-20 message, label 674 of the metadata | Always, for each key. `signers` and `named` are lists: a transaction can have several of each, one of them for change |
| `algorand` | `algorand-msgpack` | The lease of an asset's transfer | Where the account's own key signed. Else the ledger says whether that key may |

`proved` speaks of the bytes alone. An account can have barred its own key since, on ledgers that let it: whether a key may
sign now is always the ledger's to say.

An act shows for which network it was signed, and is refused for another, except on Solana, Hedera and the XRP Ledger,
where the bytes do not say.

## Protocols, and a protocol on a ledger

A protocol's entry point puts H and the link to the ATR into its messages and reads them back: `protocols/x402`
(version 2) and `protocols/mpp` (the `Payment` HTTP authentication scheme). A pairing carries one ledger's signed act
in one protocol's payment.

| | `pairings/x402-exact-<rail>` | `pairings/mpp-charge-<rail>` |
|---|---|---|
| On | every ledger above but Tempo | `evm`, `tempo`, `solana` |
| Names | `SCHEME` | `METHOD`, `INTENT` |
| The seller's side | `extraFor(…)`: what `extra` must hold | `requestFor(terms, h)` |
| Reading that | `networkOf(accepted)` | `termsOf(request)` |
| The act into a payment | `payloadFromSignedAct(bytes, …)` | `payloadFromSignedAct(bytes, …)` |
| And out of it | `signedActFromPayload(payload, …)` | `signedActFromPayload(payload, …)` |

MPP's `evm` method has no place for H in its request: a client makes the nonce of the challenge's id and realm. So those
two are made from H (`challengeFor`), and the nonce stands for it (`nonceFor`).

## An example: a buyer pays by x402 on Base, and the seller reads it

```ts
import { hashAtr } from "@integraledger/lcp-core";
import { domainOf, payloadFromSignedAct, signedActFromPayload } from "@integraledger/lcp/pairings/x402-exact-evm";
import { placeLegalContext } from "@integraledger/lcp/protocols/x402";
import { buildAct, encodeSignedAct, readSignedAct } from "@integraledger/lcp/rails/evm";
import { privateKeyToAccount } from "viem/accounts";

// The seller offers an agreement.
const atr = new TextEncoder().encode("The seller's report on tides, for 0.01 USDC. No refunds.");
const h = hashAtr(atr);
const accepted = {
  scheme: "exact",
  network: "eip155:84532",
  amount: "10000",
  asset: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
  payTo: "0x70997970C51812dc3A010C7d01b50e0d17dc79C8",
  maxTimeoutSeconds: 60,
  extra: { name: "USDC", version: "2" },
} as const;
const resource = { url: "https://seller.example/report" };
const offer = placeLegalContext(
  { x402Version: 2, resource, accepts: [accepted] },
  h,
  "https://seller.example/atr/k7VdYqZw1uJmH6cnR0aA-g",
);

// The buyer has fetched the ATR, checked that its hash is the offer's, and agrees: it signs a payment that carries H.
const buyer = privateKeyToAccount("0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80");
const [required] = offer.accepts;
const { act, toSign } = buildAct(
  {
    domain: domainOf(required),
    from: buyer.address,
    to: required.payTo,
    value: BigInt(required.amount),
    validAfter: 0n,
    validBefore: 1893456000n,
  },
  h,
);
const signed = encodeSignedAct(act, await buyer.signTypedData(toSign));
const payload = payloadFromSignedAct(signed, required);

// The seller reads back who agreed to what.
const read = await readSignedAct(signedActFromPayload(payload, required), required.network);
console.log(Buffer.from(read.hash).toString("hex") === Buffer.from(h).toString("hex"), read.signer, read.named, read.proved);
```

```text
true 0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266 0x70997970c51812dc3a010c7d01b50e0d17dc79c8 true
```

## What it does not say

- **Reading H shows what was agreed, and not that anyone was paid.** Whether an act pays enough, whether its ledger would
  take it and whether it has landed are for whoever sells to find out. Nothing here reads a ledger, calls a service, reads
  a clock or holds a key: the same input always gives the same output.
- **One H is one sale.** Not every ledger refuses a second payment with the same H. Whoever sells counts each H once.
- **The link to an ATR may point to any https host.** Its hash vouches for it, and not the host: fetch it, hash it, and
  compare.

## Refusals

A function refuses what it is given by an `Error` whose `code` is one fixed word, such as `bad-form`, `no-hash` or
`wrong-signer`. Its message explains it and is not fixed. All of the words are in
[`shared/refusal.ts`](./src/shared/refusal.ts); a refusal that `lcp-core` raises carries that package's own.

## Vectors

[`vectors/`](../vectors) has one file for each entry point: cases for every function and every refusal, with acts that
landed on public ledgers among them. They are independent of any language. A case is
`{ name, function, input, output }`, or `refusal` in the place of `output`; bytes are written `{ "bytes": "<hex>" }` and
whole numbers past what JSON holds `{ "whole": "<decimal>" }`. Whoever writes this in another language can start there.

## License

[Apache-2.0](./LICENSE)
