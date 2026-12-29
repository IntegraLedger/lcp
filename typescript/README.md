# @integraledger/lcp

Integra's tested approach to the [Legal Context Protocol](https://legalcontextprotocol.org/): the best way to
implement it on each payment protocol and on each ledger that is here. It says where an agreement's hash goes in a
payment.

A buyer and a seller agree to an Agentic Transaction Record (ATR). **H** is the SHA-256 of its exact bytes. When the
buyer signs a payment that carries H, that payment is the public, lasting proof of what was agreed. The protocol says
that H is carried. This package says where, for each ledger and each protocol it covers, and does the three things that
follow: it builds what the buyer signs, it writes the signed act, and it reads H back with who signed and who is paid.

```sh
npm install @integraledger/lcp @integraledger/lcp-core viem   # viem is the library for Ethereum's kind of network
```

[`@integraledger/lcp-core`](https://github.com/IntegraLedger/lcp-core) makes H and reads and writes its forms. Beside
the two goes the library of each ledger that you use, and of no other: the table below names them. Node.js 24.22.1 or
later, as an ES module or by `require`.

## Every ledger, the same way

Each ledger is one entry point, `@integraledger/lcp/rails/<name>`, and each has the same names. Who has read one knows
them all. [A page for each unit](https://github.com/IntegraLedger/lcp/tree/main/units) says why H goes where it does,
and what a landed transaction shows.

| Name | What it is |
|---|---|
| `H_PLACE` | Where H goes |
| `hashInPlace(h)` | H as it is written there, to give to the ledger's own library if you build payments with that |
| `buildAct(terms, h)` | `{ act, toSign }`: a payment that carries H, and what the buyer's key or wallet is given to sign |
| `encodeSignedAct(act, signature)` | The signed payment's bytes |
| `decodeSignedAct(bytes)` | What those bytes say of the payment. No signature is checked |
| `readSignedAct(bytes, network)` | `{ hash, signer, named, proved, act }`: H, the account that the act names as its signer, the account paid, whether the bytes alone prove that this signer's own key signed, and all that the act says, as `decodeSignedAct` gives it |
| `isNetwork(name)` | Whether a [CAIP-2](https://chainagnostic.org/CAIPs/caip-2) name can be one of this ledger's networks. On `cardano` they are the names that x402 uses, such as `cardano:mainnet` |

| `rails/` | Install beside | Where H goes | What the key signs: `toSign` |
|---|---|---|---|
| `evm` | `viem` | The nonce of an EIP-3009 `TransferWithAuthorization` | EIP-712 typed data |
| `tempo` | `viem` | The memo of a TIP-20 `transferWithMemo` | 32 bytes, as they stand. For an account whose owners can be replaced, its wallet makes of them what each owner signs |
| `solana` | `@solana/kit` | The data of the memo beside a token transfer, in base64url | A message, as it stands |
| `stellar` | `@stellar/stellar-sdk` | A second call, `lcp`, under the authorized `transfer` | Its SHA-256. A wallet's `signAuthEntry` takes it in base64 and hashes it by itself |
| `hedera` | `@hiero-ledger/proto` | The transaction's memo, as `lcp:sha256:0x…` | A list: one body for each node, each signed by itself. An ed25519 key signs it as it stands, and an ECDSA key its keccak-256 |
| `xrpl` | `ripple-binary-codec`, `ripple-address-codec` | The `InvoiceID` of a `Payment` | An ed25519 key signs it as it stands, and a secp256k1 key the first half of its SHA-512 |
| `cardano` | nothing | The CIP-20 message, label 674 of the metadata | 32 bytes, as they stand. A wallet's `signTx` takes `act` instead, and `readWitnessSet` reads what it gives back, both of them written in hex there |
| `algorand` | `algorand-msgpack` | The lease of an asset's transfer | Bytes, as they stand |

What an act can say differs between the ledgers, and so do its `terms`: your editor shows them, with a word on each. A
member by a name that the ledger's terms have not is passed over. On `solana`, `from`, `to` and `named` are token
accounts, which `tokenAccountOf(owner, mint)` gives, and never wallets; and an act is exactly a compute limit and a
compute price, then one `transferChecked`, then one memo. On `cardano`, `signers` and `named` are lists. On `evm` and
`tempo`, addresses come back in lower case. On `stellar`, `from` can be a contract (`C…`): its signature is whatever
value its own code takes, written in the ledger's encoding, and a key's is its 64 bytes. That code is asked about both
calls, the `transfer` and `lcp` under it: a wallet with a rule for each call needs one that lets `lcp` pass.

Where a signature by itself does not give whose it is, the ledger's own rule for one is there too, for a message that is
no payment, such as a proof that its sender holds the key: `isSignatureOver(message, by, signature)` on `solana`,
`stellar`, `algorand` and `xrpl`, where `by` is the account's address, or on `xrpl` the bytes of its public key, and
`isSignedBy(key, message, signatures)` on `hedera`.

## The buyer's side: before you sign

`buildAct` builds what it is told to, and reads no agreement. Before the key signs, see that:

1. **The ATR is the one that the offer names.** `readPaymentRequired` for x402, and `readChallenge` for MPP, give H and
   the link. Fetch the ATR, hash it, and compare. The link may point to any https host: the hash vouches for the ATR,
   and not the host.
2. **The offer asks for what the ATR says:** the amount, the asset, the payee and the network. How long your payment
   stays good is the seller's wish too. Set a limit of your own.
3. **A client of another make signs that same H,** where you pay with one. An ordinary client copies it from the
   seller's message on `solana`, by x402 and by MPP, and on `tempo`, by MPP, and does not know what it is. On x402's
   `solana`, `networkOf(accepted)` refuses an offer that has it sign another H than it names. For MPP,
   `termsOf(request).hash` is the H that it signs. On MPP's `evm` it makes its nonce of the challenge's `id` and
   `realm`: these must be `challengeFor(h, "charge", network, token)`. In every other pairing an ordinary client knows
   of no H: build the payment here, or put `hashInPlace(h)` in its place with the ledger's own library.

Whoever builds a payment for MPP's `evm` here gives `buildAct` the 32 bytes of `nonceFor(h, "charge", network, token)`
in the place of H: that method has none for H itself.

## The seller's side: reading is not judging

`readSignedAct` knows nothing of your sale, and this package asks no ledger. An act that carries another H, or pays
someone else, or pays a hundredth of the price, reads as well as the right one. Before you give anything for an act, see
that:

1. **`hash` is your H, made for this one sale.** Keep H for an act while that one is landing, and count the sale as paid
   when it has: one that never lands must not use the sale up. On MPP's `evm`, `hash` is the `nonceFor` of your H.
   There `readAct(bytes, network, h)` says whether the act carries your H itself or that nonce, and refuses any other.
2. **`named` is the account you are to be paid at:** your token account on `solana`, and one of the list on `cardano`,
   where the output says how much of it is yours. On `xrpl` see to the `destinationTag` too.
3. **The asset, the amount and the time are what you asked for.** `decodeSignedAct` gives them. On `xrpl` compare
   amounts as numbers, for `10.00` comes back as `10`. On `solana` the time is a blockhash, and on `stellar`, `xrpl` and
   `algorand` the ledger's own count: ask the ledger.
4. **The fee is one that you would pay,** where your side pays it. The buyer has written it: `computeUnitLimit` times
   `microLamportsPerComputeUnit` on `solana`, in millionths of a lamport and beside the ledger's fee for each signature;
   `maxFee` on `hedera`, though [more can be
   charged](https://github.com/IntegraLedger/lcp/blob/main/units/rails/hedera.md); `feePayer.fee` on `algorand`;
   `gasLimit` times `maxFeePerGas` on `tempo`, which divided by 10^12 is in the smallest unit of a token with six
   decimals. See that `feePayer` is yours, and that the act takes nothing from it: on `hedera` your signature for the
   fee would be good for that too. On `tempo`, where you offered to pay no fee, `feePayerSignature` is `"none"`. On
   `stellar` the ledger's trial says what the transaction costs, and the work and the keeping of a contract that pays are
   in it.
5. **The signature is the payer's.** `proved: false` says that nobody is shown to have signed: a forgery reads the same
   as a good signature that only the ledger can judge. Ask before you sign for a fee, or refuse:

   | `rails/` | `proved` | What to ask the ledger |
   |---|---|---|
   | `stellar` | True for an account with a key: any other signature is refused. False for one that is a contract | Of a contract's act, whether the transaction around it would go: `simulateTransaction`, with the act in it, runs the contract's own check. A trial without the act in it checks nothing, and an act that stands in a transaction on the ledger proves nothing by that: the ledger looks at no authorization that no call used |
   | `solana` | Always true: any other signature is refused | Whether `signer` may spend from `from`. Its own token account is `tokenAccountOf(signer, mint)` |
   | `tempo` | True for a key's signature, and false for that of an account whose owners can be replaced (TIP-1107), which names the account. A signature by another key of this kind is some other account's: where you expect one buyer, compare `signer` | Where true, whether the key still signs for its account: `getConfigCommitment(signer)` of `0xAACC000000000000000000000000000000000000` answers zero. Where false, whether the owners signed: `verifyConfigurableAccount(signer, toSign, act.signature)` of `0x5165300000000000000000000000000000000000`, with the `toSign` of `buildAct(act, act.hash)`, answers true. A revert is a no |
   | `evm` | True for the signature of the account's own key in the form that tokens take, and false for all else | Whether the account is a contract that takes the signature: its `isValidSignature`, given the EIP-712 hash of `buildAct(act, act.hash).toSign` and `act.signature`, answers `0x1626ba7e`. An account with no code answers nothing: refuse |
   | `xrpl` | False where another key signed than the account's own | Whether the account lets `addressOf(act.publicKey)` sign |
   | `algorand` | The same, and for every salted key, as each Falcon key is: `act.saltedKey` is then there | Whether the account lets `act.signedBy` sign, and whether a salted key did sign. A node that tries the act says both |
   | `hedera` | Never true | The account's key. `readKey` reads it in the ledger's own encoding, and `isActSignedBy(bytes, key)` must then be true: it asks `isSignedBy` of every body |
   | `cardano` | Always true, and only of the keys in `signers` | Whether those keys hold what the act spends. Anybody can sign for what is another's |

   `act` is what `decodeSignedAct` gives. An account can have barred its own key since, or carry code that a token asks
   whatever key signed: that too is the ledger's to say.
6. **The ledger takes it, on your network, and pays you.** Where the buyer pays the fee, as always on `xrpl` and
   `cardano`, the act is sent as it stands. Where another account does, on `solana`, `hedera`, `tempo` and `algorand`,
   it waits for that one's signature; and on `evm` and `stellar` for a transaction around it. Have the ledger try it
   before you sign for that: an act can be made to fail, and you would pay for it. On `tempo`, tell the trial who signed
   for an account whose owners can be replaced (`configurableAccountSimulation`): it counts too little gas otherwise.
   Then the ledger's own record says what moved.
7. **You give to the right one.** An act is public once it is on its way. Whoever shows it need not be its signer.

An act shows for which network it was signed, and is refused for another. Four do not: on `solana`, `hedera` and `xrpl`
the bytes do not say, and on `cardano` they say no more than whether it is the main network. An act of `evm` in x402 or
MPP stands beside no network: give `signedActFromPayload` what you offered yourself, and never what a stranger's message
repeats of it. A signature for another chain then gives `proved: false`. So does a contract's act on `stellar`, whatever
network it was signed for.

## Protocols, and a protocol on a ledger

A protocol's entry point puts H and the link to the ATR into its messages and reads them back: `protocols/x402` (version
2) and `protocols/mpp` (the `Payment` HTTP authentication scheme). A pairing carries one ledger's signed act in one
protocol's payment.

| | `pairings/x402-exact-<rail>` | `pairings/mpp-charge-<rail>` |
|---|---|---|
| On | every ledger above but Tempo | `evm`, `tempo`, `solana` |
| Names | `SCHEME` | `METHOD`, `INTENT` |
| The seller's side | `extraFor(…)`: what `extra` must hold | `requestFor(terms, h)`; on `evm`, `requestFor(terms)` |
| Reading that | `networkOf(accepted)` | `termsOf(request)` |
| The act into a payment | `payloadFromSignedAct(bytes, …)` | `payloadFromSignedAct(bytes, …)` |
| And out of it | `signedActFromPayload(payload, …)` | `signedActFromPayload(payload, …)` |

**From the header, and back into it.** `HEADERS` has each protocol's names. For x402, `encodePaymentRequiredHeader` and
`decodePaymentSignatureHeader` are the seller's, and their two counterparts the buyer's. For MPP the seller makes a
challenge that holds `encodeRequest(requestFor(…))`; `placeLegalContext` puts H and the link into it,
`encodeChallengeHeader` writes it, and `decodeCredentialHeader` reads what comes back. The buyer has
`decodeChallengeHeader`, `decodeRequest` and `encodeCredentialHeader`. `readPaymentPayload` and `readCredential` give
the H and the link that a buyer's message names, to find the sale by.

**An agreement by itself.** Where a sale is paid in a way that carries no H, as by card, the buyer signs the agreement
alone first, and the price is paid after it. It is an ordinary act for nothing, or for next to nothing: 0 on `evm`,
`tempo` and `solana`; 1 of the asset's smallest unit on `stellar`, `hedera` and `algorand`; one drop of XRP on `xrpl`;
and on `cardano` the least that an output may hold. Do not ask for 0 on `stellar`: a transaction there can hold an act
that no call has used, what shows its use is the transfer that the token records, and anyone can have a token record one
of 0 between two accounts that signed nothing. On every ledger the signed act is the proof, and never a token's record
of a transfer. On MPP's `evm` the challenge and the nonce of an agreement by itself are made with `"agreement"` in the
place of `"charge"`.

**Whoever settles has to take H where it stands.** Ask that of a facilitator that you did not write.

- x402's own reference facilitator refuses every call under a Stellar `transfer`, and with it every act of
  `pairings/x402-exact-stellar`.
- On MPP's `evm`, `nonceFor` makes the nonce as the method's own library `mppx` does at both ends. The method's draft
  writes it another way, which that library does not take.

## An example: a buyer pays by x402 on Base, and the seller reads it

```ts
import { hashAtr, hashesEqual } from "@integraledger/lcp-core";
import { domainOf, payloadFromSignedAct, signedActFromPayload } from "@integraledger/lcp/pairings/x402-exact-evm";
import {
  decodePaymentRequiredHeader,
  decodePaymentSignatureHeader,
  encodePaymentRequiredHeader,
  encodePaymentSignatureHeader,
  placeLegalContext,
  readPaymentRequired,
} from "@integraledger/lcp/protocols/x402";
import { buildAct, decodeSignedAct, encodeSignedAct, readSignedAct } from "@integraledger/lcp/rails/evm";
import { privateKeyToAccount } from "viem/accounts";

const now = 1893456000n; // Each side takes the time from its own clock.

// The seller offers an agreement. Its id is of this one sale, so that no other sale has the same H.
const atr = new TextEncoder().encode(
  "3f2a6c1e-8b4d-4e7a-9c0f-1d2e3f4a5b6c: the seller's report on tides, for 0.01 USDC. No refunds.",
);
const h = hashAtr(atr);
const asked = {
  scheme: "exact",
  network: "eip155:84532",
  amount: "10000",
  asset: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
  payTo: "0x70997970C51812dc3A010C7d01b50e0d17dc79C8",
  maxTimeoutSeconds: 60,
  extra: { name: "USDC", version: "2" },
};
const resource = { url: "https://seller.example/report" };
const link = "https://seller.example/atr/k7VdYqZw1uJmH6cnR0aA-g";
const offer = encodePaymentRequiredHeader(placeLegalContext({ x402Version: 2, resource, accepts: [asked] }, h, link));

// The buyer reads the offer, and fetches the ATR that it names. What it asks for must be what the ATR says.
const offered = decodePaymentRequiredHeader(offer);
const named = readPaymentRequired(offered);
const fetched = atr; // from named.legalContextUrl
if (named === null || !hashesEqual(hashAtr(fetched), named.hash)) throw new Error("it names another agreement");
const [accepted] = offered.accepts;
const buyer = privateKeyToAccount("0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80");
const { act, toSign } = buildAct(
  {
    domain: domainOf(accepted),
    from: buyer.address,
    to: accepted.payTo,
    value: BigInt(accepted.amount),
    validAfter: 0n,
    validBefore: now + BigInt(accepted.maxTimeoutSeconds),
  },
  named.hash,
);
const signed = encodeSignedAct(act, await buyer.signTypedData(toSign));
const payment = encodePaymentSignatureHeader({
  x402Version: 2,
  accepted,
  payload: payloadFromSignedAct(signed, accepted),
  extensions: offered.extensions,
});

// The seller reads who agreed to what, and holds each point to what it asked for itself.
const { payload } = decodePaymentSignatureHeader(payment);
const bytes = signedActFromPayload(payload, asked);
const read = await readSignedAct(bytes, asked.network);
const { value, validAfter, validBefore } = decodeSignedAct(bytes);
const asAsked =
  hashesEqual(read.hash, h) &&
  read.named === asked.payTo.toLowerCase() &&
  value === BigInt(asked.amount) &&
  validAfter < now &&
  now < validBefore;
console.log(asAsked, read.proved, read.signer);
```

```text
true true 0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266
```

The rest is the ledger's to say.

## What it leaves to you

Nothing here reads a ledger, calls a service, reads a clock or holds a key. The same input always gives the same output.

What strangers send is read in time that grows with its length: at the worst about two thousandths of a second for each
signature in it. Bound the header first: honest ones have some 2,000 characters, or 8,000 where a Falcon-1024 key
signed. On `hedera` they grow by some 450 for each node: 4,200 for seven nodes, and 14,700 for thirty. Node.js takes no
more than 16,384 of all headers together.

## Refusals

A function refuses what it is given by an `Error` whose `code` is one fixed word. Its message explains it and is not
fixed.

| The word | What is wrong |
|---|---|
| `wrong-type` | A value is of another type than is asked for, or is not there |
| `bad-form` | Text or bytes are not in their one written form |
| `out-of-range` | A whole number is outside what its field holds |
| `not-this-act` | The bytes are something other than one payment, or do more |
| `no-hash` | Of an act: what stands in H's place is no H that the act was signed with, or nothing stands there. Of the request of a charge: nothing stands there. What stands there and is no H is `bad-form` or `wrong-type` |
| `wrong-signer` | The signature is not that of the key or the account that the act names for it |
| `unsupported-signature` | The signature is of a kind whose account is not read here |
| `wrong-network` | The network is none of this ledger's, or the act shows that it is for another |
| `not-this-pairing` | The message is of another scheme, method or network than the pairing joins |
| `wrong-version` | The message does not say that it is of the version of its protocol that is read here |
| `already-placed` | Something already stands where H, or the link, is to be placed |
| `disagree` | Two values that must be the same are not |
| `not-json` | Bytes that are to be JSON are not UTF-8 |
| `duplicate-member` | A parameter is named twice |

A refusal that `lcp-core` raises carries that package's own word, such as `wrong-length` for an H that is not 32 bytes.

## Vectors

The repository holds [`vectors/`](https://github.com/IntegraLedger/lcp/tree/main/vectors), with one file for each entry
point: cases for every function and every refusal, with acts that landed on public ledgers among them. They are
independent of any language. A case is `{ name, function, input, output }`, or `refusal` in the place of `output`; bytes
are written `{ "bytes": "<hex>" }` and whole numbers past what JSON holds `{ "whole": "<decimal>" }`. Whoever writes
this in another language can start there.

## License

[Apache-2.0](./LICENSE)
