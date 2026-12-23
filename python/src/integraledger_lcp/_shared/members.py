"""The members of a message, each held to its type. `path` says which one a refusal is about."""

import re
from typing import Any

from integraledger_lcp._shared.refusal import refused


def record(value: object, path: str) -> dict[str, Any]:
    if not isinstance(value, dict):
        raise refused("wrong-type", f"{path} is not an object")
    return value


def string(value: object, path: str) -> str:
    if not isinstance(value, str):
        raise refused("wrong-type", f"{path} is not a string")
    return value


def decimal(value: object, path: str) -> int:
    """A whole number written in decimal digits, in its one form."""
    text = string(value, path)
    if re.fullmatch(r"0|[1-9][0-9]*", text) is None:
        raise refused("bad-form", f"{path} is not a whole number in decimal digits: {text}")
    try:
        return int(text)
    except ValueError as error:  # Python reads no more than some thousands of digits.
        raise refused("out-of-range", f"{path} is a number of {len(text)} digits") from error


def uint(value: object, bits: int, path: str) -> int:
    """A whole number that so many bits hold, with no sign."""
    if not isinstance(value, int) or isinstance(value, bool):
        raise refused("wrong-type", f"{path} is not a whole number")
    if not 0 <= value < 1 << bits:
        raise refused("out-of-range", f"{path} is not a whole number that {bits} bits hold")
    return value
