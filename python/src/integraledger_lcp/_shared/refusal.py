from typing import Literal

Refusal = Literal[
    # A value is not of the type that is asked for, or a member is absent.
    "wrong-type",
    # Text or bytes are not in their one written form.
    "bad-form",
    # A whole number is outside what its field holds.
    "out-of-range",
    # The bytes are something other than one payment of the rail's.
    "not-this-act",
    # The signature is not that of the key or the account that the act names for it.
    "wrong-signer",
    # The signature is of a kind whose account the unit does not read.
    "unsupported-signature",
    # The act shows that it is for another network.
    "wrong-network",
    # The message is of another scheme, method or network than the pairing joins.
    "not-this-pairing",
    # The message is of another version of its protocol.
    "wrong-version",
    # H, or the link to the ATR, already stands where it is to be placed.
    "already-placed",
    # Two values that must be the same are not.
    "disagree",
    # Bytes that are to be JSON are not UTF-8.
    "not-json",
    # A parameter is named twice.
    "duplicate-member",
]
"""The words that name a refusal. A refusal raised by LCP-Core carries LCP-Core's own word."""


def refused(code: Refusal, message: str) -> ValueError:
    """An error whose `code` is the word that names the refusal. Its message explains it and is not fixed."""
    error = ValueError(message)
    error.code = code  # type: ignore[attr-defined]
    return error
