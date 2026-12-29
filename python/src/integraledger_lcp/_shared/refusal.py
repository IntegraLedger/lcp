from typing import Any, Literal, cast

from integraledger_lcp_core import Refusal

Word = Literal[
    # A value is not of the type that is asked for, or a member is absent.
    "wrong-type",
    # Text or bytes are not in their one written form.
    "bad-form",
    # A whole number is outside what its field holds.
    "out-of-range",
    # The bytes are something other than one payment of the rail's.
    "not-this-act",
    # Nothing stands in H's place in the request of a charge.
    "no-hash",
    # The signature is not that of the key or the account that the act names for it.
    "wrong-signer",
    # The signature is of a kind whose account the unit does not read.
    "unsupported-signature",
    # The act shows that it is for another network.
    "wrong-network",
    # The message is of another scheme, method or network than the pairing joins.
    "not-this-pairing",
    # The message does not say that it is of the version of its protocol that is read here.
    "wrong-version",
    # Something already stands where H, or the link to the ATR, is to be placed.
    "already-placed",
    # Two values that must be the same are not.
    "disagree",
    # Bytes that are to be JSON are not UTF-8.
    "not-json",
    # A parameter is named twice.
    "duplicate-member",
]
"""The words that name a refusal. A refusal raised by LCP-Core carries LCP-Core's own word."""


def refused(code: Word, message: str) -> Refusal:
    """An error whose `code` is the word that names the refusal. Its message explains it and is not fixed."""
    return Refusal(cast(Any, code), message)  # LCP-Core's type for `code` names LCP-Core's own words alone.


def shown(value: object) -> str:
    """A value as a refusal's message shows it: a plain one as it is, and of any other only its type. What a stranger
    sent is never asked to write itself: it can fail at that, and Python fails to write a number of some thousand
    digits."""
    plain = value is None or isinstance(value, str | float) or (isinstance(value, int) and value.bit_length() <= 256)
    return repr(value) if plain else f"of the type {type(value).__name__}"
