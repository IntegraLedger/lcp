# `rails/evm`: Ethereum's kind of network

**The standard place for H: the nonce of an EIP-3009 `TransferWithAuthorization`.** The nonce is 32 bytes that the payer
chooses freely, and the token takes one of each payer's once. H is 32 bytes, and stands there whole and unchanged. The
payer signs the nonce with the rest of the authorization, so the payment cannot be made without H.

On MPP's method `evm` the nonce is not H, but a value made from H: see
[`pairings/mpp-charge-evm`](../pairings/mpp-charge-evm.md).

## In a landed transaction

- **In the call.** The token's `transferWithAuthorization` has the nonce as its sixth argument. In a transaction that
  calls the token itself it is the 32 bytes from byte 164 of the input, counted from 0, whichever of the two forms of
  the function was called (`0xe3ee160e` with the signature as v, r and s; `0xcf092995` with it as bytes). A contract may
  make the call too: then look at the event.
- **In the event.** The token records `AuthorizationUsed(address indexed authorizer, bytes32 indexed nonce)`, whose
  first topic is `0x98de503528ee59b575ef0c0a2576a82497bfc029a5685b209e9ec333479b10a5`. The payer is its second topic,
  and the nonce its third. A token that has `receiveWithAuthorization` records the same event for that call.

The SHA-256 of the file, as it is, is to be that value. An event is what the token's code says of itself, and is worth
as much as that code. The signature over the authorization is the proof.

**An example, on Base Sepolia:** `0x6dc6dbfef59c522394c8d74f7fbcd80c7792d51ccb38133a8f2b2ca5ef65de6f` carries the H
`54fb1b06b0fb0f55d7fa6c5d20b735c463cdf03e427145e825e876bf4053b092`.

## The terms, and where each stands in a landed transaction

| Term | What it is | Where |
|---|---|---|
| `domain.name`, `domain.version` | The name and the version of the token's EIP-712 domain. The payer signs for them | In no transaction. The token says them |
| `domain.chainId` | The network's number | The network that the transaction is on |
| `domain.verifyingContract` | The token's contract | The contract that is called, and the address of the event |
| `from` | The payer, who signs | Argument 1; the event's second topic |
| `to` | The account paid | Argument 2 |
| `value` | The amount, in the token's smallest unit | Argument 3 |
| `validAfter`, `validBefore` | The times between which it can land, in seconds since 1970: after the one, before the other | Arguments 4 and 5 |
| H | | Argument 6, `nonce`; the event's third topic |

## Where the payer is a contract

A contract judges its own signatures: it answers `isValidSignature` (ERC-1271), and its answer is of the block at which
it is asked. So whoever proves an agreement later from such an account's signature asks at the block in which the
payment landed. On Base Sepolia the account `0x8cf81f68dA025c572dF107a67B28859E323a7e8a` paid in
`0x567d255e92fc8fdc2ff303ee6118d5ad86b36c6f94e2efa90ba5b109c3b5b3b5`. At that block, 74940194, it takes the signature.
Its owner was replaced at block 74940291, by `0x2cb80a1680bd6380979ad6a3b699cf4bd290e287cba88997a51d1101db9b6dd9`, and
since then it refuses the same one.

A contract whose owner is a passkey paid in `0x1e91a9ae12f23938bed2045b7bcce06b09d19b98b87b5467be44dfd4bdc8026f`, on
Base Sepolia too.

A signature of no bytes is refused here.

## The byte form of a signed act

`encodeSignedAct` and `decodeSignedAct` need one form of bytes for an authorization, and EIP-3009 has none. **The form
here is this package's own.** It is the ABI encoding of `name`, `version`, `chainId`, `verifyingContract`, `from`, `to`,
`value`, `validAfter`, `validBefore`, `nonce` and the signature as `bytes`. It stands on no ledger and in no protocol's
message.

## What it was built against

[EIP-3009](https://eips.ethereum.org/EIPS/eip-3009), [EIP-712](https://eips.ethereum.org/EIPS/eip-712) and
[ERC-1271](https://eips.ethereum.org/EIPS/eip-1271). In TypeScript `viem` 2.58.13; in Python `eth-account` 0.14.0,
`eth-keys` 0.8.0 and `pycryptodome` 3.24.1. The cases are in [`vectors/rails/evm.json`](../../vectors/rails/evm.json),
the payment above among them.
