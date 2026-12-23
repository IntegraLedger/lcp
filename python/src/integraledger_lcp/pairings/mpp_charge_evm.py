"""MPP's `charge` by the method `evm`, paid with an EIP-3009 authorization. A client of this method makes the
authorization's nonce from the challenge's id and realm: so those two are made from H, and the nonce stands for it."""

from typing import Final, Literal, TypedDict

from integraledger_lcp_core import canonical_json, encode_base64url, read_hash_hex, write_hash_bytes, write_hash_hex

from integraledger_lcp._shared.ethereum import chain_of, keccak256
from integraledger_lcp._shared.members import decimal, record, string, uint
from integraledger_lcp._shared.refusal import refused
from integraledger_lcp.protocols.mpp import Request
from integraledger_lcp.rails.evm import Domain, decode_signed_act, encode_signed_act, hash_in_place

__all__ = [
    "INTENT",
    "METHOD",
    "PAYLOAD_TYPE",
    "POSITIONS",
    "ChallengeNames",
    "ChargePayload",
    "ChargeTerms",
    "Role",
    "challenge_for",
    "domain_of",
    "hash_in_realm",
    "nonce_for",
    "payload_from_signed_act",
    "request_for",
    "signed_act_from_payload",
    "terms_of",
]

METHOD = "evm"
INTENT = "charge"
"""The Payment method and intent this pairing joins."""

PAYLOAD_TYPE: Final = "authorization"
"""The type of a credential's payload that holds an EIP-3009 authorization. The method's other types carry no H."""

type Role = Literal["charge", "agreement"]

POSITIONS: dict[Role, int] = {"charge": 0, "agreement": 16}
"""What an act is for, by the number that a challenge's id has for it. A charge that carries H is itself the proof of
the agreement. Where a sale is paid by something that carries none, an agreement for zero lands first."""

_REALM_PREFIX = "lcp:sha256:"


class ChallengeNames(TypedDict):
    """The two parameters of a challenge that a client makes the nonce from."""

    id: str
    realm: str


class ChargeTerms(TypedDict):
    """What a charge asks for."""

    amount: str
    """In the token's smallest unit."""
    currency: str
    """The token's contract."""
    recipient: str
    """The account paid."""
    network: str
    """The network's CAIP-2 name."""
    decimals: int
    """The token's own, as are the next two: the number of its decimals, and its EIP-712 domain's name and version."""
    name: str
    version: str


ChargePayload = TypedDict(
    "ChargePayload",
    {
        "type": Literal["authorization"],
        "from": str,
        "to": str,
        "value": str,
        "validAfter": str,
        "validBefore": str,
        "nonce": str,
        "signature": str,
    },
)
"""A credential's `payload` for this pairing: every value a string."""


def challenge_for(h: bytes, role: Role, network: str, token: str) -> ChallengeNames:
    """The id and the realm of a challenge, made from H, from what the act is for, and from the network and the token
    that it stands on. Whoever holds the ATR and sees the act on its ledger makes the nonce again with nothing else in
    hand: the network and the token are the act's own, and the rest is published here."""
    chain = chain_of(network, "not-this-pairing")
    return {
        "id": f"{encode_base64url(write_hash_bytes(h))}.{POSITIONS[role]}.{chain}.{token.lower()}",
        "realm": f"{_REALM_PREFIX}{write_hash_hex(h)}",
    }


def nonce_for(h: bytes, role: Role, network: str, token: str) -> bytes:
    """The 32 bytes that stand for H as the act's nonce: what a client of this method makes of that challenge."""
    names = challenge_for(h, role, network, token)
    return keccak256(canonical_json([names["id"], names["realm"]]).encode())


def hash_in_realm(realm: str) -> bytes:
    """H, from a challenge's realm."""
    if not string(realm, "the realm").startswith(_REALM_PREFIX):
        raise refused("not-this-pairing", f"the realm is not {_REALM_PREFIX} and an H: {realm}")
    return read_hash_hex(realm.removeprefix(_REALM_PREFIX))


def request_for(terms: ChargeTerms) -> Request:
    """The request of a charge. H is not in it: it is in the challenge's id and realm (`challenge_for`)."""
    return {
        "amount": terms["amount"],
        "currency": terms["currency"],
        "recipient": terms["recipient"],
        "methodDetails": {
            "chainId": chain_of(terms["network"], "not-this-pairing"),
            "decimals": terms["decimals"],
            "credentialTypes": [PAYLOAD_TYPE],
            "authorization": {"name": terms["name"], "version": terms["version"]},
        },
    }


def terms_of(request: Request) -> ChargeTerms:
    """What a charge's request asks for."""
    members = record(request, "the request")
    details = record(members.get("methodDetails"), "request.methodDetails")
    token = record(details.get("authorization"), "request.methodDetails.authorization")
    network = f"eip155:{uint(details.get('chainId'), 53, 'request.methodDetails.chainId')}"
    chain_of(network, "not-this-pairing")
    return {
        "amount": string(members.get("amount"), "request.amount"),
        "currency": string(members.get("currency"), "request.currency"),
        "recipient": string(members.get("recipient"), "request.recipient"),
        "network": network,
        "decimals": uint(details.get("decimals"), 8, "request.methodDetails.decimals"),
        "name": string(token.get("name"), "request.methodDetails.authorization.name"),
        "version": string(token.get("version"), "request.methodDetails.authorization.version"),
    }


def domain_of(request: Request) -> Domain:
    """The token's EIP-712 domain, which a request gives and a payload does not."""
    terms = terms_of(request)
    return {
        "name": terms["name"],
        "version": terms["version"],
        "chainId": chain_of(terms["network"], "not-this-pairing"),
        "verifyingContract": terms["currency"].lower(),
    }


def payload_from_signed_act(signed_act: bytes, request: Request) -> ChargePayload:
    """A credential's `payload` with a signed act in it. The act must be on the domain that the request gives."""
    act = decode_signed_act(signed_act)
    if act["domain"] != domain_of(request):
        raise refused("disagree", "the signed act's domain is not the one that the request gives")
    return {
        "type": PAYLOAD_TYPE,
        "from": act["from"],
        "to": act["to"],
        "value": str(act["value"]),
        "validAfter": str(act["validAfter"]),
        "validBefore": str(act["validBefore"]),
        "nonce": hash_in_place(act["hash"]),
        "signature": act["signature"],
    }


def signed_act_from_payload(payload: object, request: Request) -> bytes:
    """A signed act's bytes, from a credential's `payload` and the request it answers."""
    carried = record(payload, "payload")
    if carried.get("type") != PAYLOAD_TYPE:
        raise refused("not-this-pairing", f"payload.type is {carried.get('type')!r}, not {PAYLOAD_TYPE}")
    return encode_signed_act(
        {
            "domain": domain_of(request),
            "from": string(carried.get("from"), "payload.from"),
            "to": string(carried.get("to"), "payload.to"),
            "value": decimal(carried.get("value"), "payload.value"),
            "validAfter": decimal(carried.get("validAfter"), "payload.validAfter"),
            "validBefore": decimal(carried.get("validBefore"), "payload.validBefore"),
            "hash": read_hash_hex(string(carried.get("nonce"), "payload.nonce")),
        },
        string(carried.get("signature"), "payload.signature"),
    )
