"""x402's `exact` scheme on the networks of Ethereum's kind, by its transfer method for tokens that have EIP-3009."""

from typing import TypedDict

from integraledger_lcp_core import read_hash_hex

from integraledger_lcp._shared.ethereum import chain_of
from integraledger_lcp._shared.members import decimal, record, string
from integraledger_lcp._shared.refusal import refused, shown
from integraledger_lcp.protocols.x402 import PaymentRequirements
from integraledger_lcp.rails.evm import Domain, decode_signed_act, encode_signed_act, hash_in_place

__all__ = [
    "ASSET_TRANSFER_METHOD",
    "SCHEME",
    "ExactEvmAuthorization",
    "ExactEvmPayload",
    "domain_of",
    "extra_for",
    "network_of",
    "payload_from_signed_act",
    "signed_act_from_payload",
]

SCHEME = "exact"
"""The x402 scheme this pairing joins."""

ASSET_TRANSFER_METHOD = "eip3009"
"""Its asset transfer method, which holds where none is named."""

ExactEvmAuthorization = TypedDict(
    "ExactEvmAuthorization",
    {"from": str, "to": str, "value": str, "validAfter": str, "validBefore": str, "nonce": str},
)
"""The authorization as it travels in a payload: every value a string."""


class ExactEvmPayload(TypedDict):
    """`PaymentPayload.payload` for this pairing: the authorization, and its signature."""

    signature: str
    authorization: ExactEvmAuthorization


def extra_for(name: str, version: str) -> dict[str, str]:
    """The `extra` members the scheme needs: the name and the version of the token's EIP-712 domain."""
    return {"name": name, "version": version}


def network_of(accepted: PaymentRequirements) -> str:
    """The network that accepted requirements name. Requirements of another scheme, rail or transfer method are
    refused."""
    members = record(accepted, "accepted")
    if members.get("scheme") != SCHEME:
        raise refused("not-this-pairing", f"accepted.scheme is {shown(members.get('scheme'))}, not {SCHEME}")
    network = string(members.get("network"), "accepted.network")
    chain_of(network, "not-this-pairing")
    method = record(members.get("extra", {}), "accepted.extra").get("assetTransferMethod", ASSET_TRANSFER_METHOD)
    if method != ASSET_TRANSFER_METHOD:
        raise refused(
            "not-this-pairing", f"accepted.extra.assetTransferMethod is {shown(method)}, not {ASSET_TRANSFER_METHOD}"
        )
    return network


def domain_of(accepted: PaymentRequirements) -> Domain:
    """The token's EIP-712 domain, which accepted requirements give and a payload does not."""
    network = network_of(accepted)
    extra = record(accepted.get("extra"), "accepted.extra")
    return {
        "name": string(extra.get("name"), "accepted.extra.name"),
        "version": string(extra.get("version"), "accepted.extra.version"),
        "chainId": chain_of(network, "not-this-pairing"),
        "verifyingContract": string(accepted.get("asset"), "accepted.asset").lower(),
    }


def payload_from_signed_act(signed_act: bytes, accepted: PaymentRequirements) -> ExactEvmPayload:
    """`PaymentPayload.payload` with a signed act in it. The act must be on the domain that the accepted requirements
    give."""
    act = decode_signed_act(signed_act)
    if act["domain"] != domain_of(accepted):
        raise refused("disagree", "the signed act's domain is not the one that the accepted requirements give")
    return {
        "signature": act["signature"],
        "authorization": {
            "from": act["from"],
            "to": act["to"],
            "value": str(act["value"]),
            "validAfter": str(act["validAfter"]),
            "validBefore": str(act["validBefore"]),
            "nonce": hash_in_place(act["hash"]),
        },
    }


def signed_act_from_payload(payload: object, accepted: PaymentRequirements) -> bytes:
    """A signed act's bytes, from `PaymentPayload.payload` and the requirements that it answers. A seller gives those it
    offered, and never those that the message repeats: the network and the token's domain are taken from them."""
    carried = record(payload, "payload")
    authorization = record(carried.get("authorization"), "payload.authorization")
    return encode_signed_act(
        {
            "domain": domain_of(accepted),
            "from": string(authorization.get("from"), "payload.authorization.from"),
            "to": string(authorization.get("to"), "payload.authorization.to"),
            "value": decimal(authorization.get("value"), "payload.authorization.value"),
            "validAfter": decimal(authorization.get("validAfter"), "payload.authorization.validAfter"),
            "validBefore": decimal(authorization.get("validBefore"), "payload.authorization.validBefore"),
            "hash": read_hash_hex(string(authorization.get("nonce"), "payload.authorization.nonce")),
        },
        string(carried.get("signature"), "payload.signature"),
    )
