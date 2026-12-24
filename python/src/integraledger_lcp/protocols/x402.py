"""x402, version 2 (x402-foundation/x402): where H and the link to the ATR ride in a PaymentRequired and a PaymentPayload."""

import copy
from collections.abc import Mapping
from typing import Any, Literal, NotRequired, TypedDict, cast

from integraledger_lcp_core import (
    canonical_json,
    decode_base64,
    encode_base64,
    hashes_equal,
    read_hash_hex,
    read_json,
    read_legal_context,
    write_hash_hex,
    write_legal_context,
)

from integraledger_lcp._shared.legal_context import ReadLegalContext, json_text
from integraledger_lcp._shared.members import record, string
from integraledger_lcp._shared.refusal import refused, shown

__all__ = [
    "HEADERS",
    "LEGAL_CONTEXT_SCHEMA",
    "PLACES",
    "X402_VERSION",
    "Extension",
    "PaymentPayload",
    "PaymentRequired",
    "PaymentRequirements",
    "ReadLegalContext",
    "ResourceInfo",
    "decode_payment_required_header",
    "decode_payment_signature_header",
    "encode_payment_required_header",
    "encode_payment_signature_header",
    "place_legal_context",
    "read_payment_payload",
    "read_payment_required",
]

X402_VERSION = 2
"""The x402 version these messages are."""

_HASH, _LINK, _EXTENSION = "atrHash", "legalContextUrl", "legalContext"

PLACES = {"extra": {"hash": _HASH, "legalContextUrl": _LINK}, "extension": _EXTENSION}
"""Where H and the link to the ATR ride in an x402 message: members of every `accepts[].extra` of a PaymentRequired,
echoed in a PaymentPayload's `accepted.extra`, and the entry under this key in the top-level `extensions` map of
both."""

LEGAL_CONTEXT_SCHEMA = {
    "type": "object",
    "properties": {
        "type": {"type": "string"},
        "value": {"type": "string"},
        "legalContextUrl": {"type": "string", "format": "uri"},
    },
    "required": ["type", "value", "legalContextUrl"],
}
"""The JSON Schema inlined as the `schema` of the `legalContext` extension entry."""

HEADERS = {"paymentRequired": "PAYMENT-REQUIRED", "paymentSignature": "PAYMENT-SIGNATURE"}
"""The HTTP headers that carry a PaymentRequired and a PaymentPayload."""


class ResourceInfo(TypedDict):
    url: str
    description: NotRequired[str]
    mimeType: NotRequired[str]
    serviceName: NotRequired[str]
    tags: NotRequired[list[str]]
    iconUrl: NotRequired[str]


class PaymentRequirements(TypedDict):
    scheme: str
    network: str
    amount: str
    asset: str
    payTo: str
    maxTimeoutSeconds: int | float
    extra: NotRequired[dict[str, Any]]


class Extension(TypedDict):
    info: dict[str, Any]
    schema: dict[str, Any]


class PaymentRequired(TypedDict):
    x402Version: Literal[2]
    error: NotRequired[str]
    resource: ResourceInfo
    accepts: list[PaymentRequirements]
    extensions: NotRequired[dict[str, Extension]]


class PaymentPayload(TypedDict):
    x402Version: Literal[2]
    resource: NotRequired[ResourceInfo]
    accepted: PaymentRequirements
    payload: Mapping[str, Any]
    extensions: NotRequired[dict[str, Extension]]


def _version(message: dict[str, Any], path: str) -> None:
    if message.get("x402Version") != X402_VERSION:
        raise refused("wrong-version", f"{path}.x402Version is {shown(message.get('x402Version'))}, not {X402_VERSION}")


def _requirements(value: object, path: str) -> None:
    entry = record(value, path)
    for name in ("scheme", "network", "amount", "asset", "payTo"):
        string(entry.get(name), f"{path}.{name}")
    timeout = entry.get("maxTimeoutSeconds")
    if not isinstance(timeout, int | float) or isinstance(timeout, bool):
        raise refused("wrong-type", f"{path}.maxTimeoutSeconds is not a number")
    if "extra" in entry:
        record(entry["extra"], f"{path}.extra")


def _extensions(message: dict[str, Any], path: str) -> None:
    for key, entry in record(message.get("extensions", {}), f"{path}.extensions").items():
        at = f"{path}.extensions[{shown(key)}]"
        extension = record(entry, at)
        record(extension.get("info"), f"{at}.info")
        record(extension.get("schema"), f"{at}.schema")


def _resource(value: object, path: str) -> None:
    string(record(value, path).get("url"), f"{path}.url")


def _payment_required(value: object) -> PaymentRequired:
    message = record(value, "PaymentRequired")
    _version(message, "PaymentRequired")
    _resource(message.get("resource"), "PaymentRequired.resource")
    accepts = message.get("accepts")
    if not isinstance(accepts, list):
        raise refused("wrong-type", "PaymentRequired.accepts is not a list")
    for i, entry in enumerate(accepts):
        _requirements(entry, f"PaymentRequired.accepts[{i}]")
    _extensions(message, "PaymentRequired")
    return cast(PaymentRequired, message)


def _payment_payload(value: object) -> PaymentPayload:
    message = record(value, "PaymentPayload")
    _version(message, "PaymentPayload")
    if "resource" in message:
        _resource(message["resource"], "PaymentPayload.resource")
    _requirements(message.get("accepted"), "PaymentPayload.accepted")
    record(message.get("payload"), "PaymentPayload.payload")
    _extensions(message, "PaymentPayload")
    return cast(PaymentPayload, message)


def _from_extension(message: PaymentRequired | PaymentPayload, path: str) -> ReadLegalContext | None:
    """H and the link from the legalContext extension, or None where its reference is of a type not recognised."""
    extensions = record(message.get("extensions"), f"{path}.extensions")
    entry = record(extensions.get(_EXTENSION), f"{path}.extensions.{_EXTENSION}")
    found = read_legal_context(entry["info"])
    return None if found is None else {"hash": found[0], "legalContextUrl": found[1]}


def _agree_with_extra(found: ReadLegalContext, extra: object, path: str) -> None:
    members = record(extra, path)
    h = read_hash_hex(string(members.get(_HASH), f"{path}.{_HASH}"))
    link = string(members.get(_LINK), f"{path}.{_LINK}")
    if not hashes_equal(h, found["hash"]):
        raise refused("disagree", f"{path}.{_HASH} is not the H in the legalContext extension")
    if link != found["legalContextUrl"]:
        raise refused("disagree", f"{path}.{_LINK} is not the link in the legalContext extension")


def place_legal_context(message: PaymentRequired, h: bytes, legal_context_url: str) -> PaymentRequired:
    """A copy of the PaymentRequired with H and the link to the ATR placed in every `accepts[].extra` and in the
    `legalContext` extension. A message that already holds any of those members is refused."""
    # Each level the placing changes is copied, and nothing deeper is: the message is never changed, at any depth.
    checked = _payment_required(message)
    info = write_legal_context(h, legal_context_url)
    accepts: list[PaymentRequirements] = []
    for i, entry in enumerate(checked["accepts"]):
        extra = entry.get("extra", {})
        for name in (_HASH, _LINK):
            if name in extra:
                raise refused("already-placed", f"PaymentRequired.accepts[{i}].extra already holds {name}")
        accepts.append({**entry, "extra": {**extra, _HASH: write_hash_hex(h), _LINK: legal_context_url}})
    extensions = checked.get("extensions", {})
    if _EXTENSION in extensions:
        raise refused("already-placed", f"PaymentRequired.extensions already holds {_EXTENSION}")
    placed: Extension = {"info": {**info}, "schema": copy.deepcopy(LEGAL_CONTEXT_SCHEMA)}
    return {**checked, "accepts": accepts, "extensions": {**extensions, _EXTENSION: placed}}


def read_payment_required(message: object) -> ReadLegalContext | None:
    """H and the link to the ATR from a PaymentRequired. Every place must hold them, and all must agree. Where the
    legalContext extension holds a reference of a type not recognised, it is ignored (LCP §8.2) and the result is
    None."""
    checked = _payment_required(message)
    found = _from_extension(checked, "PaymentRequired")
    if found is None:
        return None
    for i, entry in enumerate(checked["accepts"]):
        _agree_with_extra(found, entry.get("extra"), f"PaymentRequired.accepts[{i}].extra")
    return found


def read_payment_payload(message: object) -> ReadLegalContext | None:
    """H and the link to the ATR from a PaymentPayload. Every place must hold them, and all must agree. Where the
    legalContext extension holds a reference of a type not recognised, it is ignored (LCP §8.2) and the result is
    None."""
    checked = _payment_payload(message)
    found = _from_extension(checked, "PaymentPayload")
    if found is None:
        return None
    _agree_with_extra(found, checked["accepted"].get("extra"), "PaymentPayload.accepted.extra")
    return found


def _encode_header(message: object) -> str:
    return encode_base64(canonical_json(message).encode())


def _decode_header(value: str) -> object:
    """The message in a header value. Its JSON is read as LCP-Core's `read_json` reads it, so a byte-order mark at its
    start, a whole number too large to be held exactly and a member named twice are refused."""
    return read_json(json_text(decode_base64(value), "the header"))


def encode_payment_required_header(message: PaymentRequired) -> str:
    """The PAYMENT-REQUIRED header value: base64 of the message's JSON."""
    return _encode_header(_payment_required(message))


def decode_payment_required_header(value: str) -> PaymentRequired:
    """A PaymentRequired from a PAYMENT-REQUIRED header value."""
    return _payment_required(_decode_header(value))


def encode_payment_signature_header(message: PaymentPayload) -> str:
    """The PAYMENT-SIGNATURE header value: base64 of the message's JSON."""
    return _encode_header(_payment_payload(message))


def decode_payment_signature_header(value: str) -> PaymentPayload:
    """A PaymentPayload from a PAYMENT-SIGNATURE header value."""
    return _payment_payload(_decode_header(value))
