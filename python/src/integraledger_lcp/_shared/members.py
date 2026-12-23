"""The members of a message, each held to its type. `path` says which one a refusal is about."""

import re
from typing import Any

from integraledger_lcp._shared.refusal import refused, shown


def record(value: object, path: str) -> dict[str, Any]:
    if not isinstance(value, dict):
        raise refused("wrong-type", f"{path} is not an object")
    return value


def string(value: object, path: str) -> str:
    if not isinstance(value, str):
        raise refused("wrong-type", f"{path} is not a string")
    return value


def array(value: object, path: str) -> list[Any]:
    """A list, of which each item is the reader's to look at."""
    if not isinstance(value, list):
        raise refused("wrong-type", f"{path} is not a list")
    return value


_MOST_DIGITS = 78
"""As many digits as the largest number of 256 bits has. No field of any rail holds more."""


def decimal(value: object, path: str) -> int:
    """A whole number written in decimal digits, in its one form."""
    text = string(value, path)
    if re.fullmatch(r"0|[1-9][0-9]*", text) is None:
        raise refused("bad-form", f"{path} is not a whole number in decimal digits: {shown(text)}")
    if len(text) > _MOST_DIGITS:
        raise refused("out-of-range", f"{path} has {len(text)} digits, and no field holds more than {_MOST_DIGITS}")
    return int(text)


def uint(value: object, bits: int, path: str) -> int:
    """A whole number that so many bits hold, with no sign."""
    if not isinstance(value, int) or isinstance(value, bool):
        raise refused("wrong-type", f"{path} is not a whole number")
    if not 0 <= value < 1 << bits:
        raise refused("out-of-range", f"{path} is not a whole number that {bits} bits hold")
    return value
