"""MPP's `charge` by the method `tempo`, in pull mode: the buyer signs a transaction, and the seller's side sends it."""

from typing import Final, Literal, TypedDict

from integraledger_lcp_core import write_hash_hex

from integraledger_lcp._shared import rlp
from integraledger_lcp._shared.ethereum import bytes_of, chain_of, hex_in, hex_of
from integraledger_lcp._shared.members import record, string, uint
from integraledger_lcp._shared.refusal import refused
from integraledger_lcp.protocols.mpp import Request
from integraledger_lcp.rails.tempo import decode_signed_act

__all__ = [
    "INTENT",
    "METHOD",
    "PAYLOAD_TYPE",
    "ChargePayload",
    "ChargeTerms",
    "payload_from_signed_act",
    "request_for",
    "signed_act_from_payload",
    "terms_of",
]

METHOD = "tempo"
INTENT = "charge"
"""The Payment method and intent this pairing joins."""

PAYLOAD_TYPE: Final = "transaction"
"""The type of a credential's payload that holds a signed transaction."""

_MODE = "pull"
"""The method's one mode in which a request can set the memo: the buyer hands its transaction over, and sends
nothing."""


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
    feePayer: bool
    """Whether the seller's side pays the fee: the buyer then signs a transaction that asks for a fee payer."""


class ChargePayload(TypedDict):
    """A credential's `payload` for this pairing."""

    type: Literal["transaction"]
    signature: str


def request_for(terms: ChargeTerms, h: bytes) -> Request:
    """The request of a charge that carries H, as the memo that a client of this method puts in its transfer."""
    return {
        "amount": terms["amount"],
        "currency": terms["currency"],
        "recipient": terms["recipient"],
        "methodDetails": {
            "chainId": chain_of(terms["network"], "not-this-pairing"),
            **({"feePayer": True} if terms["feePayer"] else {}),
            "memo": write_hash_hex(h),
            "supportedModes": [_MODE],
        },
    }


def terms_of(request: Request) -> ChargeTerms:
    """What a charge's request asks for."""
    members = record(request, "the request")
    details = record(members.get("methodDetails"), "request.methodDetails")
    network = f"eip155:{uint(details.get('chainId'), 53, 'request.methodDetails.chainId')}"
    chain_of(network, "not-this-pairing")
    return {
        "amount": string(members.get("amount"), "request.amount"),
        "currency": string(members.get("currency"), "request.currency"),
        "recipient": string(members.get("recipient"), "request.recipient"),
        "network": network,
        "feePayer": details.get("feePayer") is True,
    }


def payload_from_signed_act(signed_act: bytes) -> ChargePayload:
    """A credential's `payload` with a signed act in it."""
    decode_signed_act(signed_act)
    return {"type": PAYLOAD_TYPE, "signature": hex_of(signed_act)}


def signed_act_from_payload(payload: object) -> bytes:
    """A signed act's bytes, from a credential's `payload`. A client may send a transaction that asks for a fee payer in
    the form that the fee payer signs: under another first byte, and with the sender's address in the fee payer's place.
    It is given in the rail's own form, whichever was sent."""
    carried = record(payload, "payload")
    if carried.get("type") != PAYLOAD_TYPE:
        raise refused("not-this-pairing", f"payload.type is {carried.get('type')!r}, not {PAYLOAD_TYPE}")
    if "hash" in carried:
        raise refused("bad-form", "payload holds a transaction, and a hash as if the buyer had sent it")
    data = _as_the_rail_writes(bytes_of(hex_in(carried.get("signature"), "payload.signature")))
    decode_signed_act(data)
    return data


_FEE_PAYERS_FORM, _PLACE = b"\x78", 11


def _as_the_rail_writes(sent: bytes) -> bytes:
    if not sent.startswith(_FEE_PAYERS_FORM):
        return sent
    try:
        fields = rlp.decode(sent[1:])
    except ValueError as error:
        raise refused(
            "bad-form", "payload.signature is not a transaction in the form that a fee payer signs"
        ) from error
    if not isinstance(fields, list) or len(fields) <= _PLACE or not isinstance(fields[_PLACE], bytes):
        raise refused("bad-form", "payload.signature does not name its sender in the fee payer's place")
    fields[_PLACE] = b"\x00"
    return b"\x76" + rlp.encode(fields)
