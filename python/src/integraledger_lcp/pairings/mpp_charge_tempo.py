"""MPP's `charge` by the method `tempo`, in pull mode: the buyer signs a transaction, and the seller's side sends it."""

from typing import Final, Literal, TypedDict

from integraledger_lcp_core import read_hash_hex, write_hash_hex

from integraledger_lcp._shared import rlp
from integraledger_lcp._shared.charge import chain_number, details_of, network_in
from integraledger_lcp._shared.ethereum import bytes_of, hex_in, hex_of
from integraledger_lcp._shared.members import array, record, string
from integraledger_lcp._shared.refusal import refused, shown
from integraledger_lcp.protocols.mpp import Request
from integraledger_lcp.rails.tempo import decode_signed_act

__all__ = [
    "INTENT",
    "METHOD",
    "PAYLOAD_TYPE",
    "ChargePayload",
    "ChargeTerms",
    "ReadCharge",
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


class ReadCharge(ChargeTerms):
    """What a charge's request asks for, and the H that a client of this method signs when it pays."""

    hash: bytes


class ChargePayload(TypedDict):
    """A credential's `payload` for this pairing."""

    type: Literal["transaction"]
    signature: str


def request_for(terms: ChargeTerms, h: bytes) -> Request:
    """The request of a charge that carries H, as the memo that a client of this method puts in its transfer."""
    members = record(terms, "terms")
    fee_payer = members.get("feePayer")
    if not isinstance(fee_payer, bool):
        raise refused("wrong-type", "feePayer is not True or False")
    request = {
        "amount": members.get("amount"),
        "currency": members.get("currency"),
        "recipient": members.get("recipient"),
        "methodDetails": {
            "chainId": chain_number(members.get("network")),
            **({"feePayer": True} if fee_payer else {}),
            "memo": write_hash_hex(h),
            "supportedModes": [_MODE],
        },
    }
    terms_of(request)
    return request


def terms_of(request: Request) -> ReadCharge:
    """What a charge's request asks for, and the H that a client of this method signs when it pays: that of the memo.
    The challenge names an H too (`read_challenge`). A buyer sees that the two are one."""
    details = details_of(request)
    if "memo" not in details:
        raise refused("no-hash", "request.methodDetails.memo, where H is, is not there")
    if array(details.get("supportedModes"), "request.methodDetails.supportedModes") != [_MODE]:
        raise refused("not-this-pairing", f"request.methodDetails.supportedModes is not {_MODE} alone")
    return {
        "network": network_in(details),
        "amount": string(request.get("amount"), "request.amount"),
        "currency": string(request.get("currency"), "request.currency"),
        "recipient": string(request.get("recipient"), "request.recipient"),
        "feePayer": details.get("feePayer") is True,
        "hash": read_hash_hex(string(details["memo"], "request.methodDetails.memo")),
    }


def payload_from_signed_act(signed_act: bytes) -> ChargePayload:
    """A credential's `payload` with a signed act in it."""
    decode_signed_act(signed_act)
    return {"type": PAYLOAD_TYPE, "signature": hex_of(signed_act)}


def signed_act_from_payload(payload: object) -> bytes:
    """A signed act's bytes, from a credential's `payload`. A client may send a transaction that asks for a fee payer in
    the form that the fee payer signs: under another first byte, and with the sender's address in the fee payer's place.
    Or it may send the rail's own form, and behind it that address and a mark of six bytes. The address is dropped, for
    the signature says whose the act is. It is given in the rail's own form, whichever was sent."""
    carried = record(payload, "payload")
    if carried.get("type") != PAYLOAD_TYPE:
        raise refused("not-this-pairing", f"payload.type is {shown(carried.get('type'))}, not {PAYLOAD_TYPE}")
    if "hash" in carried:
        raise refused("bad-form", "payload holds a transaction, and a hash as if the buyer had sent it")
    data = _as_the_rail_writes(bytes_of(hex_in(carried.get("signature"), "payload.signature")))
    decode_signed_act(data)
    return data


_FEE_PAYERS_FORM, _PLACE = b"\x78", 11
_RAILS_FORM, _MARK, _ADDRESS = b"\x76", bytes.fromhex("feefeefeefee"), 20


def _is_one_list(transaction: bytes) -> bool:
    """Whether a transaction's bytes are its first byte and one list behind it, in that list's one encoding."""
    try:
        return isinstance(rlp.decode(transaction[1:]), list)
    except ValueError:
        return False


def _as_the_rail_writes(sent: bytes) -> bytes:
    unmarked = sent[: -(_ADDRESS + len(_MARK))]
    if sent.startswith(_RAILS_FORM) and sent.endswith(_MARK) and _is_one_list(unmarked):
        return unmarked
    if not sent.startswith(_FEE_PAYERS_FORM):
        return sent
    try:
        fields = rlp.decode(sent[1:])
    except ValueError as error:
        raise refused(
            "bad-form", "payload.signature is not a transaction in the form that a fee payer signs"
        ) from error
    sender = fields[_PLACE] if isinstance(fields, list) and len(fields) > _PLACE else None
    if not isinstance(fields, list) or not isinstance(sender, bytes) or len(sender) != _ADDRESS:
        raise refused("bad-form", "payload.signature does not name its sender in the fee payer's place")
    fields[_PLACE] = b"\x00"
    return _RAILS_FORM + rlp.encode(fields)
