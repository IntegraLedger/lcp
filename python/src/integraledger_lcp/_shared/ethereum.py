"""What the rails share that name an account by the last 20 bytes of its key's hash, as Ethereum does."""

import re

from Crypto.Hash import keccak
from eth_keys.constants import SECPK1_N
from eth_keys.datatypes import Signature
from eth_keys.exceptions import BadSignature

from integraledger_lcp._shared.members import string
from integraledger_lcp._shared.refusal import Refusal, refused, shown


def keccak256(data: bytes) -> bytes:
    return keccak.new(digest_bits=256, data=data).digest()


def hex_of(data: bytes) -> str:
    return "0x" + data.hex()


def bytes_of(digits: str) -> bytes:
    """The bytes of 0x-prefixed hex, which is known to be such."""
    return bytes.fromhex(digits[2:])


def word(value: int) -> bytes:
    """A whole number in 32 bytes, as a contract is given it."""
    return value.to_bytes(32, "big")


def hex_in(value: object, path: str, length: int | None = None) -> str:
    """Whole bytes as 0x-prefixed hex digits, given in lower case: so many of them, or one at the least."""
    text = string(value, path)
    if re.fullmatch(r"0x([0-9a-fA-F]{2})+", text) is None or (length is not None and len(text) != 2 + 2 * length):
        raise refused("bad-form", f"{path} is not {length or 'whole'} bytes of 0x-prefixed hex")
    return text.lower()


def address(value: object, path: str) -> str:
    """An account's address, in lower case."""
    return hex_in(value, path, 20)


def chain_in(network: object) -> int | None:
    """The network's number in its CAIP-2 name, which has 32 digits at the most."""
    found = re.fullmatch(r"eip155:([1-9][0-9]{0,31})", network) if isinstance(network, str) else None
    return None if found is None else int(found[1])


def is_network(name: str) -> bool:
    """Whether a CAIP-2 name can be one of this rail's networks."""
    return chain_in(name) is not None


def chain_of(network: object, otherwise: Refusal) -> int:
    """The number of a network of this kind. Any other name is refused, by the word that the unit has for it."""
    chain = chain_in(string(network, "the network"))
    if chain is None:
        raise refused(otherwise, f"{shown(network)} is not a network of Ethereum's kind")
    return chain


def signer_of(digest: bytes, signature: str) -> str:
    """The account whose key made a signature over a digest: r, s, and v as 27 or 28. A signature in its second valid
    form, with s in the upper half of the curve's order, is refused, and so is one that no key can have made."""
    data = bytes_of(hex_in(signature, "the signature", 65))
    r, s, v = int.from_bytes(data[:32], "big"), int.from_bytes(data[32:64], "big"), data[64]
    if v not in (27, 28):
        raise refused("bad-form", f"the signature's v is {v}, not 27 or 28")
    try:
        key = Signature(vrs=(v - 27, r, s)).recover_public_key_from_msg_hash(digest)
    except BadSignature as error:
        raise refused("wrong-signer", "the signature is one that no key can have made") from error
    if 2 * s > SECPK1_N:
        raise refused("bad-form", "the signature is in its second form: its s is above half the curve's order")
    return key.to_address()
