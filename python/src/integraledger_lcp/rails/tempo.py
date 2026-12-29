"""The act a buyer signs on this rail: a Tempo Transaction of one transfer, with H as its memo. The buyer pays the fee
itself, or asks a fee payer to sign beside it."""

from typing import Any, Literal, TypedDict

from integraledger_lcp_core import read_hash_bytes, write_hash_bytes, write_hash_hex

from integraledger_lcp._shared import rlp
from integraledger_lcp._shared.act import BuiltAct, ReadSignedAct, act_bytes
from integraledger_lcp._shared.ethereum import (
    address,
    bytes_of,
    chain_of,
    hex_in,
    hex_of,
    is_network,
    keccak256,
    signer_of,
    word,
)
from integraledger_lcp._shared.members import array, record, uint
from integraledger_lcp._shared.refusal import refused

__all__ = [
    "H_PLACE",
    "AccessListEntry",
    "Act",
    "BuiltAct",
    "FeePayerSignature",
    "ReadSignedAct",
    "SignedAct",
    "Terms",
    "build_act",
    "decode_signed_act",
    "encode_signed_act",
    "hash_in_place",
    "is_network",
    "read_signed_act",
]

_CALL = "transferWithMemo(address,uint256,bytes32)"
"""The function of a TIP-20 token whose memo carries H."""

_SELECTOR = keccak256(_CALL.encode())[:4]

H_PLACE = {"call": _CALL, "argument": "memo"}
"""Where H rides in a signed act on this rail: the whole of H, unchanged, as the memo of its one transferWithMemo
call."""


def hash_in_place(h: bytes) -> str:
    """H as it is written in its place: the memo."""
    return write_hash_hex(h)


_TYPE = b"\x76"
"""The EIP-2718 type byte of a Tempo Transaction, which is also the first byte of what its sender signs."""

_BY_OWNERS = "0x05"
"""The first byte of the signature of an account whose owners can be replaced (TIP-1107). After it stands the RLP of the
account, its owners as they are now, and their signatures."""

_OTHER_SIGNATURES = {
    "01": "P256",
    "02": "WebAuthn",
    "04": "Keychain",
    "06": "SLH-DSA-SHAKE-128s",
    "0a": "ML-DSA-65",
}
"""The kinds of signature on Tempo whose account this unit does not read, by their first byte."""


class AccessListEntry(TypedDict):
    """An account, and those of its storage's slots, that the transaction names beforehand (EIP-2930)."""

    address: str
    storageKeys: list[str]


class FeePayerSignature(TypedDict):
    """A fee payer's secp256k1 signature, as its parts."""

    yParity: Literal[0, 1]
    r: str
    s: str


class Terms(TypedDict):
    """What an act says beside H."""

    chainId: int
    token: str
    """The token's contract."""
    to: str
    """The account paid."""
    amount: int
    """In the token's smallest unit."""
    maxPriorityFeePerGas: int
    maxFeePerGas: int
    gasLimit: int
    accessList: list[AccessListEntry]
    nonceKey: int
    nonce: int
    validBefore: int | None
    """With `validAfter`, the times between which it can land, in seconds since 1970, or None where it sets none."""
    validAfter: int | None
    feeToken: str | None
    """The token its fee is paid in, or None: where a fee payer is asked for, that is the fee payer's to choose."""
    feePayerSignature: Literal["none", "requested"] | FeePayerSignature
    """"none" where the sender pays its own fee, "requested" where it asks a fee payer to sign, or that one's
    signature."""


class Act(Terms):
    """An act not yet signed: its terms, and H."""

    hash: bytes


class SignedAct(Act):
    """A signed act, with its sender's signature: a key's, which is r, s, and v as 27 or 28, or that of an account whose
    owners can be replaced."""

    signature: str


_ABSENT = object()
"""What stands for a member that is not there, where None says something else."""


def _bound(value: object, path: str) -> int | None:
    """validBefore or validAfter: none, or a time above 0."""
    if value is None:
        return None
    time = uint(value, 64, path)
    if time == 0:
        raise refused("out-of-range", f"{path} is 0; a bound that is there is above 0")
    return time


def _access_list(value: object) -> list[AccessListEntry]:
    entries: list[AccessListEntry] = []
    for i, entry in enumerate(array(value, "accessList")):
        path = f"accessList[{i}]"
        members = record(entry, path)
        account = address(members.get("address"), f"{path}.address")
        keys = array(members.get("storageKeys"), f"{path}.storageKeys")
        slots = [hex_in(key, f"{path}.storageKeys[{k}]", 32) for k, key in enumerate(keys)]
        entries.append({"address": account, "storageKeys": slots})
    return entries


def _fee_payer_signature(value: object) -> Literal["none", "requested"] | FeePayerSignature:
    if value == "none":
        return "none"
    if value == "requested":
        return "requested"
    members = record(value, "feePayerSignature")
    parity = members.get("yParity")
    if parity not in (0, 1) or isinstance(parity, bool | float):
        raise refused("bad-form", "feePayerSignature.yParity is not 0 or 1")
    return {
        "yParity": parity,
        "r": hex_in(members.get("r"), "feePayerSignature.r", 32),
        "s": hex_in(members.get("s"), "feePayerSignature.s", 32),
    }


def _act_of(terms: object, h: Any) -> Act:
    members = record(terms, "terms")
    fee_token = members.get("feeToken", _ABSENT)
    act: Act = {
        "chainId": uint(members.get("chainId"), 64, "chainId"),
        "token": address(members.get("token"), "token"),
        "to": address(members.get("to"), "to"),
        "amount": uint(members.get("amount"), 256, "amount"),
        "maxPriorityFeePerGas": uint(members.get("maxPriorityFeePerGas"), 128, "maxPriorityFeePerGas"),
        "maxFeePerGas": uint(members.get("maxFeePerGas"), 128, "maxFeePerGas"),
        "gasLimit": uint(members.get("gasLimit"), 64, "gasLimit"),
        "accessList": _access_list(members.get("accessList")),
        "nonceKey": uint(members.get("nonceKey"), 256, "nonceKey"),
        "nonce": uint(members.get("nonce"), 64, "nonce"),
        "validBefore": _bound(members.get("validBefore", _ABSENT), "validBefore"),
        "validAfter": _bound(members.get("validAfter", _ABSENT), "validAfter"),
        "feeToken": None if fee_token is None else address(fee_token, "feeToken"),
        "feePayerSignature": _fee_payer_signature(members.get("feePayerSignature")),
        "hash": write_hash_bytes(h),
    }
    if act["feePayerSignature"] == "requested" and act["feeToken"] is not None:
        raise refused("bad-form", "a transaction that asks a fee payer to sign leaves feeToken to that one: it is None")
    return act


_NO_FEE_PAYER, _FEE_PAYER_REQUESTED = b"", b"\x00"


def _fields_of(act: Act) -> list[rlp.Rlp]:
    """The transaction's fields, in the order that Tempo's specification gives them, with no signature of its
    sender's."""
    by = act["feePayerSignature"]
    fee_payer: rlp.Rlp
    if by == "none":
        fee_payer = _NO_FEE_PAYER
    elif by == "requested":
        fee_payer = _FEE_PAYER_REQUESTED
    else:
        fee_payer = [rlp.number(by["yParity"]), rlp.number(int(by["r"], 16)), rlp.number(int(by["s"], 16))]
    call_input = _SELECTOR + word(int(act["to"], 16)) + word(act["amount"]) + act["hash"]
    return [
        rlp.number(act["chainId"]),
        rlp.number(act["maxPriorityFeePerGas"]),
        rlp.number(act["maxFeePerGas"]),
        rlp.number(act["gasLimit"]),
        [[bytes_of(act["token"]), b"", call_input]],
        [[bytes_of(entry["address"]), [bytes_of(key) for key in entry["storageKeys"]]] for entry in act["accessList"]],
        rlp.number(act["nonceKey"]),
        rlp.number(act["nonce"]),
        rlp.number(act["validBefore"] or 0),
        rlp.number(act["validAfter"] or 0),
        b"" if act["feeToken"] is None else bytes_of(act["feeToken"]),
        fee_payer,
        [],
    ]


def _to_sign_of(act: Act) -> bytes:
    """What the sender signs. A fee payer's part is not in it, but that one is asked for is."""
    asked: Act = {**act, "feeToken": None, "feePayerSignature": "requested"}
    return keccak256(_TYPE + rlp.encode(_fields_of(act if act["feePayerSignature"] == "none" else asked)))


def build_act(terms: Terms, h: bytes) -> BuiltAct[Act, bytes]:
    """The act a buyer is to sign, and the 32 bytes that its key signs."""
    act = _act_of(terms, h)
    return {"act": act, "toSign": _to_sign_of(act)}


def encode_signed_act(act: Act, signature: str) -> bytes:
    """A signed act's bytes, in Tempo's own form: 0x76, and the RLP of the transaction's fields and its sender's
    signature."""
    checked = _act_of(act, record(act, "act").get("hash"))
    return _TYPE + rlp.encode([*_fields_of(checked), bytes_of(_signature_in(signature))])


_KEYS_LENGTH = 65
"""The length of a key's signature, in bytes. One of that length is a key's, whatever its first byte."""


def _is_keys(signature: str) -> bool:
    return len(signature) == 2 + 2 * _KEYS_LENGTH


def _signature_in(value: object) -> str:
    """The sender's signature: a key's of secp256k1, or that of an account whose owners can be replaced."""
    signature = hex_in(value, "the signature")
    if _account_in(signature) is not None:
        return signature
    kind = _OTHER_SIGNATURES.get(signature[2:4])
    if not _is_keys(signature) and kind is not None:
        raise refused("unsupported-signature", f"the signature is of the kind {kind}, whose account is not read here")
    return hex_in(signature, "the signature", _KEYS_LENGTH)


def _account_in(signature: str) -> str | None:
    """The account that a signature names, where it is that of an account whose owners can be replaced, and None for a
    key's. Who the owners are and what they signed is not looked at: the ledger alone knows who they are now."""
    if _is_keys(signature) or not signature.startswith(_BY_OWNERS):
        return None
    try:
        parts = rlp.decode(bytes_of(signature)[1:])
    except ValueError as error:
        raise refused("bad-form", "the signature's bytes after 0x05 are not one RLP list") from error
    account, _, _ = _items(parts, "what the owners signed", 3)
    return address(hex_of(_text(account, "the signature's account")), "the signature's account")


def _malformed(what: str) -> ValueError:
    return refused("bad-form", f"the bytes are not a transaction: {what}")


def _other(what: str) -> ValueError:
    return refused("not-this-act", f"the transaction does more than one transfer: {what}")


def _text(value: rlp.Rlp, name: str) -> bytes:
    if not isinstance(value, bytes):
        raise _malformed(f"{name} is not a byte string")
    return value


def _items(value: rlp.Rlp, name: str, count: int | None = None) -> list[rlp.Rlp]:
    if not isinstance(value, list) or (count is not None and len(value) != count):
        raise _malformed(f"{name} is not a list" + ("" if count is None else f" of {count}"))
    return value


def _number_in(value: rlp.Rlp, name: str) -> int:
    return int.from_bytes(_text(value, name), "big")


def _bound_in(value: rlp.Rlp, name: str) -> int | None:
    return None if value == b"" else _number_in(value, name)


def _word_in(value: rlp.Rlp, name: str) -> str:
    return f"0x{_number_in(value, name):064x}"


def _transfer_in(calls: list[rlp.Rlp]) -> tuple[dict[str, Any], bytes]:
    """The token, the account paid and the amount, and H, of a transaction whose one call is transferWithMemo."""
    if len(calls) != 1:
        raise _other(f"it has {len(calls)} calls")
    token, value, call_input = _items(calls[0], "the call", 3)
    if token == b"":
        raise _other("its call creates a contract")
    if _number_in(value, "the call's value") != 0:
        raise _other("its call carries a value")
    given = _text(call_input, "the call's input")
    if not given.startswith(_SELECTOR):
        raise _other(f"its call is of {hex_of(given[:4])}, and not of {_CALL}")
    to, amount, memo = given[4:36], given[36:68], given[68:]
    if len(memo) != 32:
        raise refused("bad-form", f"the call's input is not that of {_CALL}")
    transfer = {
        "token": hex_of(_text(token, "the token")),
        "to": hex_of(to[12:]),
        "amount": int.from_bytes(amount, "big"),
    }
    return transfer, read_hash_bytes(memo)


def _access_list_in(value: rlp.Rlp) -> list[dict[str, Any]]:
    entries = []
    for entry in _items(value, "the access list"):
        account, keys = _items(entry, "an access list's entry", 2)
        slots = [hex_of(_text(key, "an access list's key")) for key in _items(keys, "an access list's keys")]
        entries.append({"address": hex_of(_text(account, "an access list's address")), "storageKeys": slots})
    return entries


def _fee_payer_signature_in(value: rlp.Rlp) -> str | dict[str, Any]:
    if value == _NO_FEE_PAYER:
        return "none"
    if value == _FEE_PAYER_REQUESTED:
        return "requested"
    parity, r, s = _items(value, "the fee payer's signature", 3)
    return {
        "yParity": _number_in(parity, "the fee payer's yParity"),
        "r": _word_in(r, "the fee payer's r"),
        "s": _word_in(s, "the fee payer's s"),
    }


_FIELDS = 14


def decode_signed_act(data: bytes) -> SignedAct:
    """What a signed act's bytes say of the payment. No signature is checked. A transaction that is anything but one
    transferWithMemo call is refused: one with several calls, with another, with a key authorization or an authorization
    list."""
    given = act_bytes(data)
    if not given.startswith(_TYPE):
        raise _malformed("the first byte is not 0x76")
    try:
        whole = rlp.decode(given[1:])
    except ValueError as error:
        raise refused("bad-form", "the bytes after 0x76 are not one RLP list") from error
    fields = _items(whole, "the whole")
    if len(fields) == _FIELDS + 1:
        raise _other("it carries a key authorization")
    if len(fields) != _FIELDS:
        raise _malformed(f"it has {len(fields)} fields, not {_FIELDS}")
    chain_id, priority, highest, gas_limit, calls, access_list, nonce_key, nonce, before, after = fields[:10]
    fee_token, fee_payer, authorizations, signature = fields[10:]
    if _items(authorizations, "the authorization list"):
        raise _other("it carries an authorization list")
    transfer, h = _transfer_in(_items(calls, "the calls"))
    act = _act_of(
        {
            **transfer,
            "chainId": _number_in(chain_id, "chainId"),
            "maxPriorityFeePerGas": _number_in(priority, "maxPriorityFeePerGas"),
            "maxFeePerGas": _number_in(highest, "maxFeePerGas"),
            "gasLimit": _number_in(gas_limit, "gasLimit"),
            "accessList": _access_list_in(access_list),
            "nonceKey": _number_in(nonce_key, "nonceKey"),
            "nonce": _number_in(nonce, "nonce"),
            "validBefore": _bound_in(before, "validBefore"),
            "validAfter": _bound_in(after, "validAfter"),
            "feeToken": None if fee_token == b"" else hex_of(_text(fee_token, "the fee token")),
            "feePayerSignature": _fee_payer_signature_in(fee_payer),
        },
        h,
    )
    signed: SignedAct = {**act, "signature": _signature_in(hex_of(_text(signature, "the sender's signature")))}
    # How each number and each address was written has not been looked at: written again, they must give the same bytes.
    if encode_signed_act(act, signed["signature"]) != given:
        raise refused("bad-form", "the bytes are not a signed act in its one encoding")
    return signed


def read_signed_act(data: bytes, network: str) -> ReadSignedAct[SignedAct]:
    """H, the account that the act is signed for and the account the transfer pays. The first is the account whose key
    made the signature, or, with `proved` false, the one that the signature names, whose owners can be replaced: the
    ledger alone says whether they signed. A signature of another kind that Tempo has, such as a passkey's, is refused:
    its account is not read here."""
    chain = chain_of(network, "wrong-network")
    act = decode_signed_act(data)
    if act["chainId"] != chain:
        raise refused("wrong-network", f"the act is for the chain {act['chainId']}, and not for {network}")
    account = _account_in(act["signature"])
    signer = signer_of(_to_sign_of(act), act["signature"]) if account is None else account
    return {"hash": act["hash"], "signer": signer, "named": act["to"], "proved": account is None, "act": act}
