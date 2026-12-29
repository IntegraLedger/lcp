from typing import TypedDict

from integraledger_lcp._shared.refusal import refused


class ReadSignedAct[Act](TypedDict):
    """What a signed act says, alike on every rail. `Act` is that rail's own `SignedAct`."""

    hash: bytes
    """H, the hash of the ATR that the act agrees to."""
    signer: str
    """The account that the act names as its signer."""
    named: str
    """The account the act pays."""
    proved: bool
    """Whether the bytes alone show that the signer's own key signed. Where they do not, the ledger alone can say who
    may sign for that account, and nothing is claimed here."""
    act: Act
    """All that the act says, as `decode_signed_act` gives it: its terms among it."""


class BuiltAct[Act, ToSign](TypedDict):
    """An act not yet signed. `act` is what `encode_signed_act` takes, and `toSign` is what a key or a wallet of the
    rail is given to sign."""

    act: Act
    toSign: ToSign


def act_bytes(value: object) -> bytes:
    """The bytes an act is read from. Only `bytes` are taken: nobody can write over them while they are read."""
    if not isinstance(value, bytes):
        raise refused("wrong-type", "an act is read from bytes")
    return value
