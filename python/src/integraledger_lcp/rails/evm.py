"""The act a buyer signs on this rail: the transfer authorization of a token that has EIP-3009, with H as its nonce.
Whoever holds it can give it to the token, and pays the ledger's fee for that."""

import copy
from typing import Any, Literal, TypedDict

from eth_account.messages import encode_typed_data
from integraledger_lcp_core import write_hash_bytes, write_hash_hex

from integraledger_lcp._shared.act import BuiltAct, ReadSignedAct, act_bytes
from integraledger_lcp._shared.ethereum import (
    address,
    bytes_of,
    chain_of,
    hex_in,
    hex_of,
    is_network,
    keccak256,
    signer_of,
    word,
)
from integraledger_lcp._shared.members import record, string, uint
from integraledger_lcp._shared.refusal import refused

__all__ = [
    "H_PLACE",
    "Act",
    "BuiltAct",
    "Domain",
    "ReadSignedAct",
    "SignedAct",
    "Terms",
    "TypedData",
    "build_act",
    "decode_signed_act",
    "encode_signed_act",
    "hash_in_place",
    "is_network",
    "read_signed_act",
]

H_PLACE = {"primaryType": "TransferWithAuthorization", "field": "nonce"}
"""Where H rides in a signed act on this rail: the whole of H, unchanged, as the authorization's nonce."""


def hash_in_place(h: bytes) -> str:
    """H as it is written in its place: the nonce."""
    return write_hash_hex(h)


class Domain(TypedDict):
    """The token's EIP-712 domain."""

    name: str
    version: str
    chainId: int
    verifyingContract: str


Terms = TypedDict(
    "Terms", {"domain": Domain, "from": str, "to": str, "value": int, "validAfter": int, "validBefore": int}
)
"""What an act says beside H. An address is taken with its letters in either case, and given in lower case. `value` is
in the token's smallest unit. The act can land between the two times, in seconds since 1970: after the one, and before
the other."""


class Act(Terms):
    """An act not yet signed: its terms, and H."""

    hash: bytes


class SignedAct(Act):
    """A signed act. The signature is in whatever form the account signs in: a key's is 65 bytes."""

    signature: str


_TYPES = {
    "EIP712Domain": [
        {"name": "name", "type": "string"},
        {"name": "version", "type": "string"},
        {"name": "chainId", "type": "uint256"},
        {"name": "verifyingContract", "type": "address"},
    ],
    "TransferWithAuthorization": [
        {"name": "from", "type": "address"},
        {"name": "to", "type": "address"},
        {"name": "value", "type": "uint256"},
        {"name": "validAfter", "type": "uint256"},
        {"name": "validBefore", "type": "uint256"},
        {"name": "nonce", "type": "bytes32"},
    ],
}


class TypedData(TypedDict):
    """What a buyer's wallet is given to sign, as EIP-712 typed data."""

    domain: Domain
    types: dict[str, list[dict[str, str]]]
    primaryType: Literal["TransferWithAuthorization"]
    message: dict[str, str | int]


def _text(value: object, path: str) -> str:
    """Text that has a UTF-8 form. One half of a surrogate pair has none."""
    text = string(value, path)
    try:
        text.encode()
    except UnicodeEncodeError as error:
        raise refused("bad-form", f"{path} has no UTF-8 form") from error
    return text


def _act_of(terms: object, h: Any) -> Act:
    members = record(terms, "terms")
    domain = record(members.get("domain"), "domain")
    return {
        "domain": {
            "name": _text(domain.get("name"), "domain.name"),
            "version": _text(domain.get("version"), "domain.version"),
            "chainId": uint(domain.get("chainId"), 256, "domain.chainId"),
            "verifyingContract": address(domain.get("verifyingContract"), "domain.verifyingContract"),
        },
        "from": address(members.get("from"), "from"),
        "to": address(members.get("to"), "to"),
        "value": uint(members.get("value"), 256, "value"),
        "validAfter": uint(members.get("validAfter"), 256, "validAfter"),
        "validBefore": uint(members.get("validBefore"), 256, "validBefore"),
        "hash": write_hash_bytes(h),
    }


def _to_sign_of(act: Act) -> TypedData:
    return {
        "domain": act["domain"],
        "types": copy.deepcopy(_TYPES),
        "primaryType": "TransferWithAuthorization",
        "message": {
            "from": act["from"],
            "to": act["to"],
            "value": act["value"],
            "validAfter": act["validAfter"],
            "validBefore": act["validBefore"],
            "nonce": hash_in_place(act["hash"]),
        },
    }


def build_act(terms: Terms, h: bytes) -> BuiltAct[Act, TypedData]:
    """The act a buyer is to sign, and the typed data that its wallet is given: an authorization on the token's
    domain."""
    act = _act_of(terms, h)
    return {"act": act, "toSign": _to_sign_of(act)}


def _key_behind(act: Act, signature: str) -> str | None:
    """The account whose key made this signature over the act, or None where no key did."""
    typed: dict[str, Any] = {**_to_sign_of(act)}
    digest = keccak256(b"\x19" + b"".join(encode_typed_data(full_message=typed)))
    try:
        return signer_of(digest, signature)
    except ValueError:
        return None


def _as_tokens_take_it(act: Act, signature: str) -> str:
    """The signature as tokens take it. Some signers write a key's v as 0 or 1, which stand for 27 and 28. It is written
    so only where that makes it the signature of the act's own account: a contract's signature can end in 0 or 1 too,
    and mean something else."""
    v = {"00": "1b", "01": "1c"}.get(signature[-2:])
    if v is None:
        return signature
    written = signature[:-2] + v
    return written if _key_behind(act, written) == act["from"] else signature


_WORDS = 11
"""The words at the start of a signed act's bytes: one for each value, or for where it stands."""


def encode_signed_act(act: Act, signature: str) -> bytes:
    """A signed act's bytes: the ABI encoding of the token's domain, followed by the arguments of
    transferWithAuthorization(from, to, value, validAfter, validBefore, nonce, signature).

    This byte form is Integra's own. It is no part of EIP-3009 or of x402. It appears on no ledger and in no message of
    an outside protocol: what a ledger records, and what a protocol carries, is that one's own form."""
    checked = _act_of(act, record(act, "act").get("hash"))
    domain = checked["domain"]
    values: list[int | bytes] = [
        domain["name"].encode(),
        domain["version"].encode(),
        domain["chainId"],
        int(domain["verifyingContract"], 16),
        int(checked["from"], 16),
        int(checked["to"], 16),
        checked["value"],
        checked["validAfter"],
        checked["validBefore"],
        int.from_bytes(checked["hash"], "big"),
        bytes_of(_as_tokens_take_it(checked, hex_in(signature, "the signature"))),
    ]
    words, rest = b"", b""
    for value in values:
        if isinstance(value, bytes):
            words += word(_WORDS * 32 + len(rest))
            rest += word(len(value)) + value + bytes(-len(value) % 32)
        else:
            words += word(value)
    return words + rest


def decode_signed_act(data: bytes) -> SignedAct:
    """What a signed act's bytes say of the payment, in the byte form that `encode_signed_act` describes. No signature
    is checked. Bytes that are not exactly the encoding of the act they hold are refused."""
    given = act_bytes(data)
    # The bytes are read without looking at their form: what was read is written again, and must give the same bytes.
    values = [int.from_bytes(given[at : at + 32], "big") for at in range(0, _WORDS * 32, 32)]
    name, version, chain_id, contract, sender, to, value, valid_after, valid_before, nonce, signature = values

    def bytes_at(start: int) -> bytes:
        length = int.from_bytes(given[start : start + 32], "big")
        return given[start + 32 : start + 32 + length]

    try:
        domain = {"name": bytes_at(name).decode(), "version": bytes_at(version).decode()}
    except UnicodeDecodeError as error:
        raise refused("bad-form", "the domain's name or version is not UTF-8") from error
    act = _act_of(
        {
            "domain": {**domain, "chainId": chain_id, "verifyingContract": f"0x{contract:040x}"},
            "from": f"0x{sender:040x}",
            "to": f"0x{to:040x}",
            "value": value,
            "validAfter": valid_after,
            "validBefore": valid_before,
        },
        word(nonce),
    )
    signed: SignedAct = {**act, "signature": hex_of(bytes_at(signature))}
    if encode_signed_act(act, signed["signature"]) != given:
        raise refused("bad-form", "the bytes are not a signed act in its one encoding")
    return signed


def read_signed_act(data: bytes, network: str) -> ReadSignedAct[SignedAct]:
    """H, the account that the act is signed for and the account it pays. `proved` says that the first account's own key
    signed. Where it is false, that account can be a contract, which alone says whether a signature is its own
    (ERC-1271): whoever wants to know asks it on its ledger."""
    chain = chain_of(network, "wrong-network")
    act = decode_signed_act(data)
    if act["domain"]["chainId"] != chain:
        raise refused("wrong-network", f"the act is for the chain {act['domain']['chainId']}, and not for {network}")
    proved = _key_behind(act, act["signature"]) == act["from"]
    return {"hash": act["hash"], "signer": act["from"], "named": act["to"], "proved": proved, "act": act}
