"""MPP's `charge` by the method `evm`, paid with an EIP-3009 authorization. A client of this method makes the
authorization's nonce from the challenge's id and realm: so those two are made from H, and the nonce stands for it."""

from typing import Final, Literal, TypedDict

from integraledger_lcp_core import (
    canonical_json,
    encode_base64_url,
    hashes_equal,
    read_hash_hex,
    write_hash_bytes,
    write_hash_hex,
)

from integraledger_lcp._shared.act import ReadSignedAct
from integraledger_lcp._shared.charge import chain_number, details_of, network_in
from integraledger_lcp._shared.ethereum import address, keccak256
from integraledger_lcp._shared.members import array, decimal, record, string, uint
from integraledger_lcp._shared.refusal import refused, shown
from integraledger_lcp.protocols.mpp import Request
from integraledger_lcp.rails.evm import (
    Domain,
    SignedAct,
    decode_signed_act,
    encode_signed_act,
    hash_in_place,
    read_signed_act,
)

__all__ = [
    "INTENT",
    "METHOD",
    "PAYLOAD_TYPE",
    "ROLES",
    "CarriesHash",
    "CarriesHashNonce",
    "ChallengeNames",
    "ChargePayload",
    "ChargeTerms",
    "ReadAct",
    "Role",
    "challenge_for",
    "domain_of",
    "hash_in_realm",
    "nonce_for",
    "payload_from_signed_act",
    "read_act",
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

ROLES: tuple[Role, ...] = ("charge", "agreement")
"""What an act is for: a charge, which proves the agreement by carrying H, or the agreement alone, for nothing, where the
sale is then paid in a way that carries no H. A token takes a nonce of one payer's once. So one payer's charges for one H
in one token are taken once between them, whatever they ask for, and an agreement that has landed does not use that up.
Another payer, another token and another network each have a nonce of their own."""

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
    chain = chain_number(network)
    if not isinstance(role, str) or role not in ROLES:
        raise refused("wrong-type", f"an act is for {' or '.join(ROLES)}, and not for {shown(role)}")
    return {
        "id": f"{encode_base64_url(write_hash_bytes(h))}.{role}.{chain}.{address(token, 'the token')}",
        "realm": f"{_REALM_PREFIX}{write_hash_hex(h)}",
    }


def nonce_for(h: bytes, role: Role, network: str, token: str) -> bytes:
    """The 32 bytes that stand for H as the act's nonce: what a client of this method makes of that challenge. It is made
    as the method's own library `mppx` makes it, at both ends: of the id and the realm as a JSON list. The method's draft
    (draft-evm-charge-00, section 5.3.1) puts the two behind each other instead, and that library takes no such nonce."""
    names = challenge_for(h, role, network, token)
    return keccak256(canonical_json([names["id"], names["realm"]]).encode())


class CarriesHash(ReadSignedAct[SignedAct]):
    """What an act says whose nonce is H itself."""

    carries: Literal["hash"]


class CarriesHashNonce(ReadSignedAct[SignedAct]):
    """What an act says whose nonce is H's nonce, and what the act is for."""

    carries: Literal["hash-nonce"]
    role: Role


type ReadAct = CarriesHash | CarriesHashNonce
"""What an act that proves an agreement says. `hash` is H in both. `act` is what `decode_signed_act` gives, whose `hash`
is what the nonce holds."""


def read_act(signed_act: bytes, network: str, h: bytes) -> ReadAct:
    """What a signed act says to whoever holds the ATR, and so H: whether its nonce is H itself or H's nonce
    (`nonce_for`), and, as `read_signed_act` of the rail has it, who signed, who is paid and whether the bytes prove the
    signer. An act whose nonce is neither is refused: it proves nothing of this agreement. On a network whose number MPP
    cannot write there is no H's nonce, and an act whose nonce is not H itself is refused for that number.

    `read_signed_act` knows of no H but the one that a nonce is, and gives H's nonce as if it were one. So an act of
    this method is read here."""
    token = decode_signed_act(signed_act)["domain"]["verifyingContract"]
    own = write_hash_bytes(h)
    read = read_signed_act(signed_act, network)
    nonce = read["hash"]
    if hashes_equal(nonce, own):
        return {**read, "carries": "hash"}
    for role in ROLES:
        if hashes_equal(nonce, nonce_for(own, role, network, token)):
            return {**read, "hash": own, "carries": "hash-nonce", "role": role}
    raise refused("disagree", f"the act's nonce {hash_in_place(nonce)} is neither this H nor its nonce")


def hash_in_realm(realm: str) -> bytes:
    """H, from a challenge's realm."""
    if not string(realm, "the realm").startswith(_REALM_PREFIX):
        raise refused("not-this-pairing", f"the realm is not {_REALM_PREFIX} and an H: {shown(realm)}")
    return read_hash_hex(realm.removeprefix(_REALM_PREFIX))


def request_for(terms: ChargeTerms) -> Request:
    """The request of a charge. H is not in it: it is in the challenge's id and realm (`challenge_for`)."""
    members = record(terms, "terms")
    request = {
        "amount": members.get("amount"),
        "currency": members.get("currency"),
        "recipient": members.get("recipient"),
        "methodDetails": {
            "chainId": chain_number(members.get("network")),
            "decimals": members.get("decimals"),
            "credentialTypes": [PAYLOAD_TYPE],
            "authorization": {"name": members.get("name"), "version": members.get("version")},
        },
    }
    terms_of(request)
    return request


def terms_of(request: Request) -> ChargeTerms:
    """What a charge's request asks for."""
    details = details_of(request)
    # The method's draft (section 4.2.2): a server that names no types takes others than this one.
    types = array(details.get("credentialTypes", []), "request.methodDetails.credentialTypes")
    if PAYLOAD_TYPE not in types:
        raise refused("not-this-pairing", f"request.methodDetails.credentialTypes has no {PAYLOAD_TYPE}")
    token = record(details.get("authorization"), "request.methodDetails.authorization")
    network = network_in(details)
    return {
        "amount": string(request.get("amount"), "request.amount"),
        "currency": string(request.get("currency"), "request.currency"),
        "recipient": string(request.get("recipient"), "request.recipient"),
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
        "chainId": chain_number(terms["network"]),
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
    """A signed act's bytes, from a credential's `payload` and the request it answers. A seller gives the request that
    it sent, and never the one that the credential repeats: the network and the token's domain are taken from it."""
    carried = record(payload, "payload")
    if carried.get("type") != PAYLOAD_TYPE:
        raise refused("not-this-pairing", f"payload.type is {shown(carried.get('type'))}, not {PAYLOAD_TYPE}")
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
