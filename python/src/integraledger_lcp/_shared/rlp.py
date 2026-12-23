"""RLP, the form in which Ethereum writes a transaction: byte strings, and lists of them."""

type Rlp = bytes | list[Rlp]

_DEEPEST = 64
"""How deep lists stand in lists at the most: deeper than in any transaction."""


def number(value: int) -> bytes:
    """A whole number as RLP writes it: big-endian, with no leading zero byte, and 0 as no bytes."""
    return value.to_bytes((value.bit_length() + 7) // 8, "big")


def encode(item: Rlp) -> bytes:
    if isinstance(item, list):
        return _after_its_length(0xC0, b"".join(encode(member) for member in item))
    return item if len(item) == 1 and item[0] < 0x80 else _after_its_length(0x80, item)


def _after_its_length(kind: int, payload: bytes) -> bytes:
    if len(payload) <= 55:
        return bytes([kind + len(payload)]) + payload
    length = number(len(payload))
    return bytes([kind + 55 + len(length)]) + length + payload


def decode(data: bytes) -> Rlp:
    """The one item that these bytes are the encoding of. The bytes are read without looking at how each length is
    written: what was read is written again, and must give the same bytes."""
    items = _items(data, 0)
    if len(items) != 1 or encode(items[0]) != data:
        raise ValueError("the bytes are not the one encoding of one item")
    return items[0]


def _items(data: bytes, depth: int) -> list[Rlp]:
    if depth > _DEEPEST:
        raise ValueError("lists stand too deep in lists")
    items: list[Rlp] = []
    at = 0
    while at < len(data):
        first = data[at]
        is_list = first >= 0xC0
        start = at + 1
        length = first - (0xC0 if is_list else 0x80)
        if first < 0x80:
            start, length = at, 1
        elif length > 55:
            start += length - 55
            length = int.from_bytes(data[at + 1 : start], "big")
        at = start + length
        items.append(_items(data[start:at], depth + 1) if is_list else data[start:at])
    return items
