import re
from typing import TypedDict

from integraledger_lcp.protocols.x402 import PaymentRequirements
from integraledger_lcp.rails.evm import Eip3009Domain, decode_signed_act, encode_signed_act

SCHEME = "exact"
"""The x402 scheme this pairing joins."""

NETWORK_NAMESPACE = "eip155"
"""The CAIP-2 namespace of the networks this pairing runs on; the reference is the decimal chain id."""

ASSET_TRANSFER_METHOD = "eip3009"
"""The x402 asset transfer method this pairing joins: the rail's EIP-3009 transfer authorization."""

REQUIRED_EXTRA = ("name", "version")
"""The `extra` members x402 requires for this method: the token's EIP-712 domain name and version."""

ExactEvmAuthorization = TypedDict(
    "ExactEvmAuthorization",
    {"from": str, "to": str, "value": str, "validAfter": str, "validBefore": str, "nonce": str},
)
"""The authorization as it travels in an x402 payload: every value a string."""


class ExactEvmPayload(TypedDict):
    """`PaymentPayload.payload` for this pairing."""

    signature: str
    authorization: ExactEvmAuthorization


_NETWORK_FORM = re.compile(r"eip155:(0|[1-9][0-9]*)")
_DECIMAL_FORM = re.compile(r"0|[1-9][0-9]*")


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


def _decimal(value: object, path: str) -> int:
    text = _string(value, path)
    if _DECIMAL_FORM.fullmatch(text) is None:
        raise _refused("bad-form", f"{path} is not a decimal integer: {text}")
    return int(text)


def domain_from_requirements(accepted: PaymentRequirements) -> Eip3009Domain:
    """The token's EIP-712 domain, from the payment requirements this pairing accepts."""
    requirements = _object(accepted, "accepted")
    if requirements.get("scheme") != SCHEME:
        raise _refused("not-this-pairing", f"accepted.scheme is {requirements.get('scheme')!r}, not {SCHEME}")
    network = _NETWORK_FORM.fullmatch(_string(requirements.get("network"), "accepted.network"))
    if network is None:
        raise _refused("not-this-pairing", f"accepted.network is not {NETWORK_NAMESPACE}:<chain id>: {requirements.get('network')}")
    extra = _object(requirements.get("extra"), "accepted.extra")
    if "assetTransferMethod" in extra and extra["assetTransferMethod"] != ASSET_TRANSFER_METHOD:
        raise _refused("not-this-pairing", f"accepted.extra.assetTransferMethod is {extra['assetTransferMethod']!r}, not {ASSET_TRANSFER_METHOD}")
    return {
        "name": _string(extra.get("name"), "accepted.extra.name"),
        "version": _string(extra.get("version"), "accepted.extra.version"),
        "chainId": int(network.group(1)),
        "verifyingContract": _string(requirements.get("asset"), "accepted.asset"),
    }


def _same_domain(a: Eip3009Domain, b: Eip3009Domain) -> bool:
    return (
        a["name"] == b["name"]
        and a["version"] == b["version"]
        and a["chainId"] == b["chainId"]
        and a["verifyingContract"].lower() == b["verifyingContract"].lower()
    )


def payload_from_signed_act(signed_act: bytes, accepted: PaymentRequirements) -> ExactEvmPayload:
    """`PaymentPayload.payload` carrying a signed act. The act's domain must be the one the accepted requirements give,
    because the payload carries the domain only through them."""
    act = decode_signed_act(signed_act)
    if not _same_domain(act["domain"], domain_from_requirements(accepted)):
        raise _refused("disagree", "the signed act's domain is not the one the accepted requirements give")
    message = act["message"]
    return {
        "signature": act["signature"],
        "authorization": {
            "from": message["from"],
            "to": message["to"],
            "value": str(message["value"]),
            "validAfter": str(message["validAfter"]),
            "validBefore": str(message["validBefore"]),
            "nonce": message["nonce"],
        },
    }


def signed_act_from_payload(payload: object, accepted: PaymentRequirements) -> bytes:
    """A signed act's bytes, from `PaymentPayload.payload` and the requirements it accepted."""
    carried = _object(payload, "payload")
    authorization = _object(carried.get("authorization"), "payload.authorization")
    return encode_signed_act(
        {
            "domain": domain_from_requirements(accepted),
            "message": {
                "from": _string(authorization.get("from"), "payload.authorization.from"),
                "to": _string(authorization.get("to"), "payload.authorization.to"),
                "value": _decimal(authorization.get("value"), "payload.authorization.value"),
                "validAfter": _decimal(authorization.get("validAfter"), "payload.authorization.validAfter"),
                "validBefore": _decimal(authorization.get("validBefore"), "payload.authorization.validBefore"),
                "nonce": _string(authorization.get("nonce"), "payload.authorization.nonce"),
            },
            "signature": _string(carried.get("signature"), "payload.signature"),
        }
    )
