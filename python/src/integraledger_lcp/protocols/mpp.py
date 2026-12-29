"""The Payment authentication scheme of HTTP (MPP): where H and the link to the ATR ride in a challenge and a
credential."""

import re
from collections.abc import Mapping
from typing import Any, Literal, NotRequired, TypedDict, cast

from integraledger_lcp_core import (
    canonical_json,
    decode_base64_url,
    encode_base64_url,
    read_hash_hex,
    read_json,
    write_hash_hex,
)

from integraledger_lcp._shared.legal_context import ReadLegalContext, json_text
from integraledger_lcp._shared.members import record, string
from integraledger_lcp._shared.refusal import refused, shown

__all__ = [
    "HEADERS",
    "PLACES",
    "SCHEME",
    "Challenge",
    "Credential",
    "ReadLegalContext",
    "Request",
    "decode_challenge_header",
    "decode_credential_header",
    "decode_opaque",
    "decode_request",
    "encode_challenge_header",
    "encode_credential_header",
    "encode_opaque",
    "encode_request",
    "place_legal_context",
    "read_challenge",
    "read_credential",
]

SCHEME = "Payment"
"""The HTTP authentication scheme of the Payment protocol."""

_ALTERNATE = "Payment-Authorization"

HEADERS = {"challenge": "WWW-Authenticate", "credential": "Authorization", "alternateCredential": _ALTERNATE}
"""The HTTP fields that carry a challenge and a credential, and the one a challenge can select for the credential."""

_HASH, _LINK = "atrHash", "legalContextUrl"

PLACES = {"opaque": {"hash": _HASH, "legalContextUrl": _LINK}}
"""Where H and the link to the ATR ride in the Payment protocol's messages: members of the challenge's `opaque` map,
echoed unchanged in a credential's `challenge`."""


type Request = dict[str, Any]
"""What a challenge's `request` holds. Its members are the method's own."""


class Challenge(TypedDict):
    """A Payment challenge's parameters. `request` and `opaque` are their base64url text, as the challenge carries
    them."""

    id: str
    realm: str
    method: str
    intent: str
    request: str
    description: NotRequired[str]
    opaque: NotRequired[str]
    digest: NotRequired[str]
    expires: NotRequired[str]
    header: NotRequired[Literal["Payment-Authorization"]]


class Credential(TypedDict):
    """A Payment credential: the challenge echoed, the method's payload, and the payer's identifier where it gives
    one."""

    challenge: Challenge
    payload: Mapping[str, Any]
    source: NotRequired[str]


_REQUIRED = ("id", "realm", "method", "intent", "request")
_PARAMETERS = (*_REQUIRED, "description", "opaque", "digest", "expires", "header")
"""The challenge's parameters, in the order a challenge is written."""

_DATE_TIME = re.compile(
    r"([0-9]{4})-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])[Tt]([01][0-9]|2[0-3]):[0-5][0-9]:([0-5][0-9]|60)(\.[0-9]+)?"
    r"([Zz]|[+-]([01][0-9]|2[0-3]):[0-5][0-9])"
)


def _date_time(value: str, path: str) -> None:
    """An RFC 3339 date-time, with a day that its month has."""
    parts = _DATE_TIME.fullmatch(value)
    if parts is None:
        raise refused("bad-form", f"{path} is not an RFC 3339 date-time: {shown(value)}")
    year, month, day = int(parts[1]), int(parts[2]), int(parts[3])
    leap = year % 4 == 0 and (year % 100 != 0 or year % 400 == 0)
    if day > [31, 29 if leap else 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]:
        raise refused("bad-form", f"{path} names a day its month does not have: {shown(value)}")


def _encode_canonical(value: object) -> str:
    return encode_base64_url(canonical_json(value).encode())


def _decode_canonical(value: object, path: str) -> object:
    """The JSON value in base64url text whose JSON is in its JCS (RFC 8785) form. Any other spelling is refused."""
    text = json_text(decode_base64_url(string(value, path)), path)
    decoded = read_json(text)
    if canonical_json(decoded) != text:
        raise refused("bad-form", f"{path}'s JSON is not in its JCS (RFC 8785) form")
    return decoded


def _string_map(value: object, path: str) -> dict[str, str]:
    members = record(value, path)
    for key, member in members.items():
        string(member, f"{path}[{shown(key)}]")
    return members


def _challenge(value: object, path: str) -> Challenge:
    """A challenge's parameters, each checked. Members that are not parameters are left as they are."""
    checked = record(value, path)
    for name in _PARAMETERS:
        if name in _REQUIRED or name in checked:
            string(checked.get(name), f"{path}.{name}")
    if checked["id"] == "":
        raise refused("bad-form", f"{path}.id is empty")
    if re.fullmatch(r"[a-z]+", checked["method"]) is None:
        raise refused("bad-form", f"{path}.method is not lowercase ASCII letters: {shown(checked['method'])}")
    if re.fullmatch(r"[A-Za-z0-9-]+", checked["intent"]) is None:
        raise refused("bad-form", f"{path}.intent is not ASCII letters, digits and hyphens: {shown(checked['intent'])}")
    record(_decode_canonical(checked["request"], f"{path}.request"), f"{path}.request")
    if "opaque" in checked:
        _string_map(_decode_canonical(checked["opaque"], f"{path}.opaque"), f"{path}.opaque")
    if "expires" in checked:
        _date_time(checked["expires"], f"{path}.expires")
    if checked.get("header", _ALTERNATE) != _ALTERNATE:
        raise refused("bad-form", f"{path}.header is not {_ALTERNATE}: {shown(checked['header'])}")
    return cast(Challenge, checked)


def _credential(value: object) -> Credential:
    checked = record(value, "Credential")
    _challenge(checked.get("challenge"), "Credential.challenge")
    record(checked.get("payload"), "Credential.payload")
    if "source" in checked:
        string(checked["source"], "Credential.source")
    return cast(Credential, checked)


def _from_opaque(challenge: Challenge, path: str) -> ReadLegalContext:
    if "opaque" not in challenge:
        raise refused("wrong-type", f"{path}.opaque is absent")
    members = decode_opaque(challenge["opaque"])
    h = read_hash_hex(string(members.get(_HASH), f"{path}.opaque.{_HASH}"))
    return {"hash": h, "legalContextUrl": string(members.get(_LINK), f"{path}.opaque.{_LINK}")}


def encode_request(request: Request) -> str:
    """The `request` parameter: base64url, without padding, of the request's JSON in its JCS (RFC 8785) form."""
    return _encode_canonical(record(request, "the request"))


def decode_request(value: str) -> Request:
    """The request from a `request` parameter. JSON not in its JCS form, and base64url not in its one form, are
    refused."""
    return record(_decode_canonical(value, "the request"), "the request")


def encode_opaque(opaque: dict[str, str]) -> str:
    """The `opaque` parameter: base64url, without padding, of a map of strings as JSON in its JCS (RFC 8785) form."""
    return _encode_canonical(_string_map(opaque, "the opaque map"))


def decode_opaque(value: str) -> dict[str, str]:
    """The map of strings from an `opaque` parameter. JSON not in its JCS form, and base64url not in its one form, are
    refused."""
    return _string_map(_decode_canonical(value, "the opaque map"), "the opaque map")


def place_legal_context(message: Challenge, h: bytes, legal_context_url: str) -> Challenge:
    """A copy of the challenge with H and the link to the ATR placed in its `opaque` map, which is created where the
    challenge has none. A map that already holds either member is refused. The challenge's `id` binds `opaque`, so it is
    bound after this placing."""
    checked = _challenge(message, "Challenge")
    string(legal_context_url, "legalContextUrl")
    members = decode_opaque(checked["opaque"]) if "opaque" in checked else {}
    for name in (_HASH, _LINK):
        if name in members:
            raise refused("already-placed", f"Challenge.opaque already holds {name}")
    return {**checked, "opaque": encode_opaque({**members, _HASH: write_hash_hex(h), _LINK: legal_context_url})}


def read_challenge(message: Challenge) -> ReadLegalContext:
    """H and the link to the ATR from a challenge's `opaque` map."""
    return _from_opaque(_challenge(message, "Challenge"), "Challenge")


def read_credential(message: Credential) -> ReadLegalContext:
    """H and the link to the ATR from the `opaque` map a credential echoes."""
    return _from_opaque(_credential(message)["challenge"], "Credential.challenge")


_TOKEN = r"[!#$%&'*+.^_`|~0-9A-Za-z-]+"
_QUOTABLE = r"[\t\x20-\x7e]"
"""A character a quoted-string holds: a tab, a space or a visible ASCII character. A quote and a backslash stand behind
a backslash."""

_SCHEME = re.compile(rf"({_TOKEN}) [ \t]*")
_PARAMETER = re.compile(
    rf'({_TOKEN})[ \t]*=[ \t]*(?:({_TOKEN})|"((?:(?!["\\]){_QUOTABLE}|\\{_QUOTABLE})*)")[ \t]*(,[ \t]*|\Z)'
)
"""A parameter's name, its value as a token or as a quoted-string, and the comma after it or the end."""


def encode_challenge_header(message: Challenge) -> str:
    """The WWW-Authenticate field value of one Payment challenge: the scheme, then each parameter present as a
    quoted-string, in the order id, realm, method, intent, request, description, opaque, digest, expires, header. A
    member that is not a parameter, and a value with a character a quoted-string cannot hold, are refused."""
    checked: dict[str, Any] = {**_challenge(message, "Challenge")}
    for name in checked:
        if name not in _PARAMETERS:
            raise refused("bad-form", f"{shown(name)} is not a parameter of a Payment challenge")
    written = []
    for name in _PARAMETERS:
        if name in checked:
            if re.fullmatch(f"{_QUOTABLE}*", checked[name]) is None:
                raise refused("bad-form", f"Challenge.{name} holds a character a quoted-string cannot hold")
            quoted = re.sub(r'(["\\])', r"\\\1", checked[name])
            written.append(f'{name}="{quoted}"')
    return f"{SCHEME} {', '.join(written)}"


def decode_challenge_header(value: str) -> Challenge:
    """One Payment challenge from a WWW-Authenticate field value, read by RFC 9110's auth-param grammar. The scheme and
    the parameter names are matched without regard to case. Parameters that are not the Payment protocol's are ignored.
    A parameter named twice, a field value holding anything after the challenge's parameters, and a character outside
    visible ASCII, a space and a tab are refused."""
    text = string(value, "the challenge header")
    scheme = _SCHEME.match(text)
    if scheme is None or scheme[1].lower() != SCHEME.lower():
        raise refused("bad-form", "the challenge header is not the Payment scheme followed by a space")
    parameters: dict[str, str] = {}
    at, comma = scheme.end(), ","
    while comma:
        found = _PARAMETER.match(text, at)
        if found is None:
            raise refused("bad-form", f"the challenge header is not one Payment challenge: no parameter at {at}")
        name, token, quoted, comma = found.groups()
        if name.lower() in parameters:
            raise refused("duplicate-member", f"the challenge header names {name.lower()} twice")
        parameters[name.lower()] = re.sub(r"\\(.)", r"\1", quoted) if token is None else token
        at = found.end()
    return _challenge({name: parameters[name] for name in _PARAMETERS if name in parameters}, "Challenge")


def encode_credential_header(message: Credential) -> str:
    """The credential's field value: the scheme, a space, and base64url, without padding, of the credential's JSON in
    its JCS (RFC 8785) form."""
    return f"{SCHEME} {_encode_canonical(_credential(message))}"


def decode_credential_header(value: str) -> Credential:
    """A credential from its field value. The scheme is matched without regard to case. Its JSON is read as LCP-Core's
    `read_json` reads it, so these are refused: a byte-order mark at its start, a member named twice, and a number that
    is another number once it is held as a double and written again in its shortest form."""
    scheme, _, encoded = string(value, "the credential header").partition(" ")
    encoded = encoded.lstrip(" ")
    if scheme.lower() != SCHEME.lower() or encoded == "":
        raise refused("bad-form", "the credential header is not the Payment scheme, a space and a credential")
    return _credential(read_json(json_text(decode_base64_url(encoded), "the credential")))
