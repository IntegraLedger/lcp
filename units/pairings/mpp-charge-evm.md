# `pairings/mpp-charge-evm`: MPP's `charge` by the method `evm`

**H itself has no place here. H's nonce stands for it.** A client of this method pays with an EIP-3009 authorization,
and does not choose its nonce: it makes it from the challenge's `id` and `realm`. So the two are made from H by the rule
here, and the nonce that comes of them is **H's nonce**: a value that anyone who holds the file makes again, with
nothing else to keep. It is not H, and nobody reads H out of it.

## H's nonce

It is made of H, of what the act is for, and of the network and the token that it stands on.

1. **The `id`** is four parts with a full stop between them:
   - H's 32 bytes in base64url without padding, 43 characters;
   - what the act is for: `charge`, or `agreement` for an agreement by itself, which moves nothing;
   - the network's number, in decimal digits, at most 2^53 - 1;
   - the token's address, `0x` and 40 lowercase hex digits.
2. **The `realm`** is `lcp:sha256:` and H as `0x` and 64 lowercase hex digits.
3. **The text** is the two as a JSON list with no spaces: `["`, the `id`, `","`, the `realm`, `"]`. Neither holds a
   character that JSON writes in another way.
4. **H's nonce** is the Keccak-256 (not SHA3-256) of that text's bytes.

For the H `0xaa981bedf8088c991597222e540344c32a50aae0964204a973f919f89371fd78`, a charge in the token
`0x036cbd53842c5426634e7929541ec2318f3dcf7e` on `eip155:84532`:

```text
id     qpgb7fgIjJkVlyIuVANEwypQquCWQgSpc_kZ-JNx_Xg.charge.84532.0x036cbd53842c5426634e7929541ec2318f3dcf7e
realm  lcp:sha256:0xaa981bedf8088c991597222e540344c32a50aae0964204a973f919f89371fd78
nonce  0x7babe8051362ab5466152ddb4ef75ccc15cab57e32053a6c0cdc5b65011a7736
```

`nonceFor(h, role, network, token)` gives the nonce, `challengeFor` with the same arguments the `id` and the `realm`,
and `ROLES` has the two words of what an act is for.

A token takes a nonce of one payer's once. So one payer's charges for one H in one token are taken once between them,
whatever they ask for, and an agreement by itself does not use that up. Another payer, token or network each has a nonce
of its own.

**Whoever builds this payment here gives `buildAct` the 32 bytes of `nonceFor` in the place of H.** With H itself there
the act is built all the same, and a server that runs the method's own library refuses it
([`Charge.ts`](https://github.com/wevm/mppx/blob/ba64205a85a6ee967d1ae1d89eabcbd0e7e34e29/src/evm/server/Charge.ts#L68)).

## Which of the two an act carries

`readAct(bytes, network, h)` says it to whoever holds the file, and so H: `carries` is `hash` where the nonce is H
itself, as it is in x402, and `hash-nonce` where it is H's nonce, with `role` beside it. `hash` is H in both, and
`act.hash` is what the nonce holds. A nonce that is neither is refused with `disagree`. On a network whose number is
2^53 or more MPP has no charge, so there is no H's nonce there: an act whose nonce is not H itself is refused with
`out-of-range`. `readSignedAct` of the rail knows of no H but the one that a nonce is, and gives H's nonce under the
name `hash`.

**From a landed transaction:** take the network and the token from the transaction, and the nonce as the page of
[`rails/evm`](../rails/evm.md#in-a-landed-transaction) says. Make H's nonce from the file by the rule, once for `charge`
and once for `agreement`, and compare.

**An example, on Base Sepolia:** `0x498113550b138c9e692dfabb1481c86d3369d9b7f89c88fabe61a75d95034157` is a charge for
the H `32855733bd5054cd590392dd69f638500e4d243e9b2fb987731252affd7fb138`. Its nonce is
`0x04ece1d06bb627a7be7a3db5e3b6d370d0693b6c9db521edaf5fd39b5ea56a15`, which the rule gives of that H for `charge`.

`0x6606125ca0989cd2c7e76d5a3a20b528272714749710f1422ed8d007d6ac87bb` is an agreement by itself, there too, for the H
`386ab647a2c2fc3b6ca52c50ad4bc6928a170499abf1327077c3d425745d9f21`. It moves nothing. Its nonce is
`0x967153749ae66d8956aa750a13c9d4b40a8d526962a3e60f9ee796527bc9a0f1`, which the rule gives of that H for `agreement`. A
contract paid in `0x2cd0534ecf617dbf29c2d7c4affe8cdb3441f3a9ec1c4470415a7fb1e7ec3082`.

## The draft and the library

The method's draft makes the nonce of the `id` and the `realm` one behind the other. Its library `mppx` makes it of the
two as a JSON list, at both ends
([`Types.ts`](https://github.com/wevm/mppx/blob/ba64205a85a6ee967d1ae1d89eabcbd0e7e34e29/src/evm/Types.ts#L127)). This
package follows the library: a nonce made the draft's way is refused by a server that runs it.

## In the messages

| In the message | What it is |
|---|---|
| `method`, `intent` | `evm`, `charge` |
| `id`, `realm` | As the rule has them |
| `request.methodDetails.credentialTypes` | A list that holds `authorization`. The method's other types carry nothing of H |
| `request.methodDetails.chainId`, `request.currency`, `request.methodDetails.authorization` | The token's EIP-712 domain: its network, its address, its `name` and `version` |
| `payload` | `type: "authorization"`, and `from`, `to`, `value`, `validAfter`, `validBefore`, `nonce`, `signature`, every one a string |

## What it was built against

[`draft-evm-charge-00`](https://github.com/tempoxyz/mpp-specs/blob/79040523362718e3c864c9465b7725e985406e73/specs/methods/evm/draft-evm-charge-00.md)
as `tempoxyz/mpp-specs` has it at `79040523362718e3c864c9465b7725e985406e73`, and `mppx` 0.24.3.
