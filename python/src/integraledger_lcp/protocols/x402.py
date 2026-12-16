import copy
from typing import Literal, NotRequired, TypedDict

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

X402_VERSION = 2
"""The x402 version these messages are."""

PLACES = {
    "extra": {"hash": "atrHash", "legalContextUrl": "legalContextUrl"},
    "extension": "legalContext",
}
"""Where H and the link to the ATR ride in an x402 message: members of every `accepts[].extra` of a PaymentRequired
(echoed in a PaymentPayload's `accepted.extra`), and the entry under this key in the top-level `extensions` map."""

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
    extra: NotRequired[dict]


class Extension(TypedDict):
    info: dict
    schema: dict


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
    payload: dict
    extensions: NotRequired[dict[str, Extension]]


class ReadLegalContext(TypedDict):
    """H and the link to the ATR, as read from a message."""

    hash: bytes
    legalContextUrl: str


def _refused(code: str, message: str, kind: type[Exception] = ValueError) -> Exception:
    """An error whose `code` is the fixed word that names the refusal. A refusal raised by LCP-Core carries LCP-Core's
    word. The message explains it and is not fixed."""
    error = kind(message)
    error.code = code  # type: ignore[attr-defined]
    return error


def _object(value: object, path: str) -> dict:
    if not isinstance(value, dict):
        raise _refused("wrong-type", f"{path} is not an object")
    return value


def _string(value: object, path: str) -> str:
    if not isinstance(value, str):
        raise _refused("wrong-type", f"{path} is not a string")
    return value


def _version(message: dict, path: str) -> None:
    version = message.get("x402Version")
    if isinstance(version, bool) or version != X402_VERSION:
        raise _refused("wrong-version", f"{path}.x402Version is {version!r}, not {X402_VERSION}")


def _requirements(value: object, path: str) -> PaymentRequirements:
    entry = _object(value, path)
    for name in ("scheme", "network", "amount", "asset", "payTo"):
        _string(entry.get(name), f"{path}.{name}")
    timeout = entry.get("maxTimeoutSeconds")
    if isinstance(timeout, bool) or not isinstance(timeout, (int, float)):
        raise _refused("wrong-type", f"{path}.maxTimeoutSeconds is not a number")
    if "extra" in entry:
        _object(entry["extra"], f"{path}.extra")
    return entry  # type: ignore[return-value]


def _extensions(message: dict, path: str) -> None:
    if "extensions" in message:
        for key, entry in _object(message["extensions"], f"{path}.extensions").items():
            extension = _object(entry, f"{path}.extensions.{key}")
            _object(extension.get("info"), f"{path}.extensions.{key}.info")
            _object(extension.get("schema"), f"{path}.extensions.{key}.schema")


def _resource(value: object, path: str) -> None:
    _string(_object(value, path).get("url"), f"{path}.url")


def _payment_required(value: object) -> PaymentRequired:
    message = _object(value, "PaymentRequired")
    _version(message, "PaymentRequired")
    _resource(message.get("resource"), "PaymentRequired.resource")
    accepts = message.get("accepts")
    if not isinstance(accepts, list):
        raise _refused("wrong-type", "PaymentRequired.accepts is not an array")
    for i, entry in enumerate(accepts):
        _requirements(entry, f"PaymentRequired.accepts[{i}]")
    _extensions(message, "PaymentRequired")
    return message  # type: ignore[return-value]


def _payment_payload(value: object) -> PaymentPayload:
    message = _object(value, "PaymentPayload")
    _version(message, "PaymentPayload")
    if "resource" in message:
        _resource(message["resource"], "PaymentPayload.resource")
    _requirements(message.get("accepted"), "PaymentPayload.accepted")
    _object(message.get("payload"), "PaymentPayload.payload")
    _extensions(message, "PaymentPayload")
    return message  # type: ignore[return-value]


def _from_extension(message: dict, path: str) -> ReadLegalContext | None:
    """H and the link from the legalContext extension, or None where its reference is of a type not recognised."""
    extensions = _object(message.get("extensions"), f"{path}.extensions")
    entry = _object(extensions.get(PLACES["extension"]), f"{path}.extensions.{PLACES['extension']}")
    found = read_legal_context(entry["info"])
    return None if found is None else {"hash": found[0], "legalContextUrl": found[1]}


def _agree_with_extra(found: ReadLegalContext, extra: object, path: str) -> None:
    members = _object(extra, path)
    hash_name, url_name = PLACES["extra"]["hash"], PLACES["extra"]["legalContextUrl"]
    h = read_hash_hex(_string(members.get(hash_name), f"{path}.{hash_name}"))
    url = _string(members.get(url_name), f"{path}.{url_name}")
    if not hashes_equal(h, found["hash"]):
        raise _refused("disagree", f"{path}.{hash_name} is not the H in the legalContext extension")
    if url != found["legalContextUrl"]:
        raise _refused("disagree", f"{path}.{url_name} is not the link in the legalContext extension")


def place_legal_context(message: PaymentRequired, h: bytes, legal_context_url: str) -> PaymentRequired:
    """A copy of the PaymentRequired with H and the link to the ATR placed in every `accepts[].extra` and in the
    `legalContext` extension. A message that already holds any of those members is refused."""
    # Each level the placing changes is copied, and nothing deeper is: the message is never changed, at any depth.
    placed = dict(_payment_required(message))
    placed["accepts"] = [dict(entry) for entry in placed["accepts"]]
    info = write_legal_context(h, legal_context_url)
    for i, entry in enumerate(placed["accepts"]):
        extra = entry.get("extra", {})
        for name in PLACES["extra"].values():
            if name in extra:
                raise _refused("already-placed", f"PaymentRequired.accepts[{i}].extra already holds {name}")
        entry["extra"] = {
            **extra,
            PLACES["extra"]["hash"]: write_hash_hex(h),
            PLACES["extra"]["legalContextUrl"]: legal_context_url,
        }
    extensions = placed.get("extensions", {})
    if PLACES["extension"] in extensions:
        raise _refused("already-placed", f"PaymentRequired.extensions already holds {PLACES['extension']}")
    placed["extensions"] = {
        **extensions,
        PLACES["extension"]: {"info": dict(info), "schema": copy.deepcopy(LEGAL_CONTEXT_SCHEMA)},
    }
    return placed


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
    return encode_base64(canonical_json(message).encode("utf-8"))


def _decode_header(value: str) -> object:
    """The message in a header value. Its JSON is read as LCP-Core's read_json reads it, so a byte-order mark at its
    start, a whole number too large to be held exactly and a member named twice are refused."""
    try:
        text = decode_base64(value).decode("utf-8")
    except UnicodeDecodeError as error:
        raise _refused("not-json", "the header's bytes are not UTF-8") from error
    return read_json(text)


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
