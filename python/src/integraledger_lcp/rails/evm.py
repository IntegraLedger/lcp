import re
from typing import Literal, TypedDict

from eth_account import Account
from eth_account.messages import encode_typed_data
from integraledger_lcp_core import read_hash_hex, write_hash_hex

H_PLACE = {"primaryType": "TransferWithAuthorization", "field": "nonce"}
"""Where H rides in a signed act on this rail: the whole of H, unchanged, as the authorization's nonce."""

TRANSFER_WITH_AUTHORIZATION_TYPES = {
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
"""The EIP-712 types of an EIP-3009 transfer authorization, with its domain."""


class Eip3009Domain(TypedDict):
    """The token's EIP-712 domain."""

    name: str
    version: str
    chainId: int
    verifyingContract: str


Authorization = TypedDict(
    "Authorization", {"from": str, "to": str, "value": int, "validAfter": int, "validBefore": int}
)
"""The authorization's terms, without its nonce."""

TransferWithAuthorization = TypedDict(
    "TransferWithAuthorization",
    {"from": str, "to": str, "value": int, "validAfter": int, "validBefore": int, "nonce": str},
)
"""The authorization the buyer signs: its terms, and H as its nonce."""


class TransferWithAuthorizationTypedData(TypedDict):
    """What the buyer signs, as EIP-712 typed data."""

    domain: Eip3009Domain
    types: dict
    primaryType: Literal["TransferWithAuthorization"]
    message: TransferWithAuthorization


class SignedAct(TypedDict):
    """A signed act: the domain, the authorization and the buyer's 65-byte signature (r, s, v)."""

    domain: Eip3009Domain
    message: TransferWithAuthorization
    signature: str


class ReadSignedAct(TypedDict):
    """What a signed act says: H, the account that signed it and the account it names."""

    hash: bytes
    signer: str
    named: str


_ORDER = 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141
_HALF_ORDER = _ORDER // 2
_PRIME = 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEFFFFFC2F
"""The order of secp256k1, half of it, and its field prime. A signature whose s is above half the order is high-s."""


def _on_curve(x: int) -> bool:
    """Whether x is the x-coordinate of a point of secp256k1 (y^2 = x^3 + 7): x^3 + 7 is a square modulo the prime."""
    return pow((x**3 + 7) % _PRIME, (_PRIME - 1) // 2, _PRIME) != _PRIME - 1


def _refused(code: str, message: str, kind: type[Exception] = ValueError) -> Exception:
    """An error whose `code` is the fixed word that names the refusal. A refusal raised by LCP-Core carries LCP-Core's
    word. The message explains it and is not fixed."""
    error = kind(message)
    error.code = code  # type: ignore[attr-defined]
    return error


_ADDRESS_FORM = re.compile(r"0x[0-9a-fA-F]{40}")
_SIGNATURE_FORM = re.compile(r"0x[0-9a-fA-F]{130}")
_WORD = 32
_HEAD_WORDS = 13


def _address(value: object, name: str) -> str:
    if not isinstance(value, str):
        raise _refused("wrong-type", f"{name} is not a string")
    if _ADDRESS_FORM.fullmatch(value) is None:
        raise _refused("bad-form", f"{name} is not a 20-byte 0x-prefixed hex address: {value!r}")
    return value.lower()


def _uint256(value: object, name: str) -> int:
    if not isinstance(value, int) or isinstance(value, bool):
        raise _refused("wrong-type", f"{name} is not an int")
    if not 0 <= value < 2**256:
        raise _refused("out-of-range", f"{name} is not a uint256: {value!r}")
    return value


def _text(value: object, name: str) -> str:
    if not isinstance(value, str):
        raise _refused("wrong-type", f"{name} is not a string")
    return value


def _record(value: object, name: str) -> dict:
    if not isinstance(value, dict):
        raise _refused("wrong-type", f"{name} is not an object")
    return value


def _domain(domain: Eip3009Domain) -> Eip3009Domain:
    members = _record(domain, "domain")
    return {
        "name": _text(members.get("name"), "domain.name"),
        "version": _text(members.get("version"), "domain.version"),
        "chainId": _uint256(members.get("chainId"), "domain.chainId"),
        "verifyingContract": _address(members.get("verifyingContract"), "domain.verifyingContract"),
    }


def _authorization(authorization: Authorization) -> Authorization:
    members = _record(authorization, "the authorization")
    return {
        "from": _address(members.get("from"), "from"),
        "to": _address(members.get("to"), "to"),
        "value": _uint256(members.get("value"), "value"),
        "validAfter": _uint256(members.get("validAfter"), "validAfter"),
        "validBefore": _uint256(members.get("validBefore"), "validBefore"),
    }


def _signature_parts(signature: object) -> tuple[int, bytes, bytes]:
    """The signature's parts. A signature that no account can have made is refused: r is not the x-coordinate of a
    point of the curve below its order, or s is 0. A signature in its high-s form is refused: it is the second
    signature of the same act."""
    if not isinstance(signature, str):
        raise _refused("wrong-type", "the signature is not a string")
    if _SIGNATURE_FORM.fullmatch(signature) is None:
        raise _refused("bad-form", "the signature is not 65 bytes of 0x-prefixed hex")
    raw = bytes.fromhex(signature[2:])
    if raw[64] not in (27, 28):
        raise _refused("bad-form", f"the signature's v is {raw[64]}, not 27 or 28")
    r = int.from_bytes(raw[:32], "big")
    s = int.from_bytes(raw[32:64], "big")
    if r == 0 or r >= _ORDER or not _on_curve(r):
        raise _refused("unrecoverable", "the signature's r is not the x-coordinate of a point of the curve")
    if s == 0:
        raise _refused("unrecoverable", "the signature's s is 0")
    if s > _HALF_ORDER:
        raise _refused("high-s", "the signature's s is above half the curve order")
    return raw[64], raw[:32], raw[32:64]


def _dynamic(data: bytes) -> bytes:
    return len(data).to_bytes(_WORD, "big") + data + bytes(-len(data) % _WORD)


def build_transfer_with_authorization(
    domain: Eip3009Domain, authorization: Authorization, h: bytes
) -> TransferWithAuthorizationTypedData:
    """The EIP-712 typed data the buyer signs: a transfer authorization on the token's domain, with H as its nonce."""
    return {
        "domain": _domain(domain),
        "types": TRANSFER_WITH_AUTHORIZATION_TYPES,
        "primaryType": "TransferWithAuthorization",
        "message": {**_authorization(authorization), "nonce": write_hash_hex(h)},
    }


def encode_signed_act(act: SignedAct) -> bytes:
    """A signed act's bytes: the ABI encoding of the domain followed by the arguments of
    transferWithAuthorization(from, to, value, validAfter, validBefore, nonce, v, r, s).

    This byte form is Integra's own. It is no part of EIP-3009 or of x402. It appears on no ledger and in no message
    of an outside protocol: what a ledger records, and what x402 carries, is the rail's and the protocol's own form."""
    members = _record(act, "the signed act")
    domain = _domain(members.get("domain"))
    message = _authorization(members.get("message"))
    nonce = read_hash_hex(_text(members["message"].get("nonce"), "nonce"))
    v, r, s = _signature_parts(members.get("signature"))
    name = _dynamic(domain["name"].encode("utf-8"))
    version = _dynamic(domain["version"].encode("utf-8"))
    head = [
        (_HEAD_WORDS * _WORD).to_bytes(_WORD, "big"),
        (_HEAD_WORDS * _WORD + len(name)).to_bytes(_WORD, "big"),
        domain["chainId"].to_bytes(_WORD, "big"),
        bytes(12) + bytes.fromhex(domain["verifyingContract"][2:]),
        bytes(12) + bytes.fromhex(message["from"][2:]),
        bytes(12) + bytes.fromhex(message["to"][2:]),
        message["value"].to_bytes(_WORD, "big"),
        message["validAfter"].to_bytes(_WORD, "big"),
        message["validBefore"].to_bytes(_WORD, "big"),
        nonce,
        v.to_bytes(_WORD, "big"),
        r,
        s,
    ]
    return b"".join(head) + name + version


def _word(data: bytes, index: int) -> bytes:
    if len(data) < (index + 1) * _WORD:
        raise _refused("bad-form", "the bytes end before the signed act does")
    return data[index * _WORD : (index + 1) * _WORD]


def _string_at(data: bytes, offset: int) -> str:
    if offset % _WORD:
        raise _refused("bad-form", "a string offset is not word-aligned")
    length = int.from_bytes(_word(data, offset // _WORD), "big")
    start = offset + _WORD
    if len(data) < start + length:
        raise _refused("bad-form", "the bytes end before a string does")
    try:
        return data[start : start + length].decode("utf-8")
    except UnicodeDecodeError as error:
        raise _refused("bad-form", "a string in the bytes is not UTF-8") from error


def decode_signed_act(data: bytes) -> SignedAct:
    """A signed act from its bytes, in the byte form `encode_signed_act` describes, which is Integra's own and no outside
    protocol's. Bytes that are not exactly the encoding of the act they decode to are refused."""
    if not isinstance(data, bytes):
        raise _refused("wrong-type", "a signed act is decoded from bytes", TypeError)
    words = [_word(data, i) for i in range(_HEAD_WORDS)]
    as_int = [int.from_bytes(word, "big") for word in words]
    act: SignedAct = {
        "domain": {
            "name": _string_at(data, as_int[0]),
            "version": _string_at(data, as_int[1]),
            "chainId": as_int[2],
            "verifyingContract": "0x" + words[3][12:].hex(),
        },
        "message": {
            "from": "0x" + words[4][12:].hex(),
            "to": "0x" + words[5][12:].hex(),
            "value": as_int[6],
            "validAfter": as_int[7],
            "validBefore": as_int[8],
            "nonce": "0x" + words[9].hex(),
        },
        "signature": "0x" + words[11].hex() + words[12].hex() + f"{as_int[10] % 256:02x}",
    }
    if as_int[10] > 255 or encode_signed_act(act) != data:
        raise _refused("bad-form", "the bytes are not a signed act in its one encoding")
    return act


def read_signed_act(data: bytes) -> ReadSignedAct:
    """H, the account that signed and the account named, from a signed act's bytes. The signer is recovered from the
    signature; an act whose signature does not recover to its `from` is refused, and so is a signature in its high-s
    form or one that recovers to no account."""
    act = decode_signed_act(data)
    typed = {
        "domain": dict(act["domain"]),
        "types": TRANSFER_WITH_AUTHORIZATION_TYPES,
        "primaryType": "TransferWithAuthorization",
        "message": dict(act["message"]),
    }
    try:
        signer = Account.recover_message(
            encode_typed_data(full_message=typed), signature=bytes.fromhex(act["signature"][2:])
        ).lower()
    except Exception as error:  # noqa: BLE001 - the library's refusal of a signature, given its word here
        raise _refused("unrecoverable", "the signature recovers to no account") from error
    if signer != act["message"]["from"]:
        raise _refused("wrong-signer", f"the signature recovers to {signer}, not to the authorization's from {act['message']['from']}")
    return {"hash": read_hash_hex(act["message"]["nonce"]), "signer": signer, "named": act["message"]["to"]}
