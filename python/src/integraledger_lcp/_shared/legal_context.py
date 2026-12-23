from typing import TypedDict

from integraledger_lcp._shared.refusal import refused


class ReadLegalContext(TypedDict):
    """H and the link to the ATR, as a protocol's message holds them."""

    hash: bytes
    legalContextUrl: str


def json_text(data: bytes, name: str) -> str:
    """The JSON text that these bytes are in UTF-8. A byte-order mark at its start is kept, so that LCP-Core's
    `read_json` refuses it."""
    try:
        return data.decode("utf-8")
    except UnicodeDecodeError as error:
        raise refused("not-json", f"{name}'s bytes are not UTF-8") from error
