"""Runs every case of the shared vectors against every unit of this package, and holds the package's shape: every export
of a unit has a case, and every rail has the same names. Then it gives every function what a stranger could send. Runs
the example in README.md too. Not part of the package.

From this folder: uv run --locked python -m unittest -v test_vectors"""

import contextlib
import importlib
import io
import json
import re
import time
import unittest
from decimal import Decimal
from functools import reduce
from pathlib import Path
from typing import get_args

from integraledger_lcp._shared.refusal import Word
from integraledger_lcp_core import Refusal, RefusalWord

HERE = Path(__file__).resolve().parent
VECTORS = HERE.parent / "vectors"

UNITS = sorted(
    f"{kind}/{file.stem}"
    for kind in ("rails", "protocols", "pairings")
    for file in (HERE / "src" / "integraledger_lcp" / kind).glob("*.py")
    if file.stem != "__init__"
)
FILES = {str(file.relative_to(VECTORS).with_suffix("")).replace("-", "_"): file for file in VECTORS.glob("*/*.json")}

# What every rail's unit has, under these names.
SHAPE = {
    "H_PLACE",
    "build_act",
    "decode_signed_act",
    "encode_signed_act",
    "hash_in_place",
    "is_network",
    "read_signed_act",
}


def read(value):
    """A value of a case. What JSON has no form for is an object of one member: {"bytes": "<hex>"} and
    {"whole": "<decimal>"}. A whole number past 2^53 that has a form is a float, as the core reads it."""
    if type(value) is int and value >= 2**53:
        return float(value)
    if isinstance(value, list):
        return [read(each) for each in value]
    if not isinstance(value, dict):
        return value
    match list(value.items()):
        case [("bytes", str(digits))]:
            if re.fullmatch(r"([0-9a-f]{2})*", digits) is None:
                raise AssertionError("bytes are lowercase hex")
            return bytes.fromhex(digits)
        case [("whole", digits)]:
            return int(Decimal(digits))  # int() by itself reads no more than some thousand digits.
    return {key: read(each) for key, each in value.items()}


def written(value):
    """A value as text, in which True is not 1 and 1 is not 1.0, as they are to `==`."""
    return json.dumps(value, sort_keys=True, default=lambda data: {"bytes": bytes(data).hex()})


def named(function):
    """A name of the vectors as this package has it: a constant's own, and a function's in snake_case."""
    return function if function.isupper() else re.sub(r"[A-Z]", r"_\g<0>", function).lower()


def exports(unit):
    """A unit's constants and functions. Its other exports are types, which are named in CapWords."""
    return {name for name in unit.__all__ if name.isupper() or name.islower()}


def loaded(name):
    """A unit, and its cases."""
    unit = importlib.import_module(f"integraledger_lcp.{name.replace('/', '.')}")
    return unit, json.loads(FILES[name].read_text(encoding="utf-8"))["cases"]


def good(cases, function):
    """The input of a function's first case that is no refusal."""
    return next(read(case["input"]) for case in cases if named(case["function"]) == function and "refusal" not in case)


class Mute:
    """A value that fails when it is asked to write itself."""

    def __repr__(self):
        raise RuntimeError("asked to write itself")


# What can stand in any place of what a stranger sends, and what a program can hand over by mistake.
JUNK = [
    *(None, True, -1, 1.5, float("nan"), 1 << 70, "", "5", " 5", "0x10", "half \ud800", [], {}, Mute()),
    reduce(lambda made, _: [made], range(20_000), 1),
    reduce(lambda made, _: {"a": made}, range(5_000), 1),
    "ab" * (1 << 20),
    "0x" + "9" * (1 << 20),
    "9" * 5_000,
    b"",
    bytes(64),
    b"\x91" * 5_000,
]


def spoiled(value):
    """Good input with something else in one of its places, at each depth, or with a member left out; and bytes with one
    of them another."""
    yield from JUNK
    if isinstance(value, bytes):
        for at in range(0, len(value), 1 + (len(value) >> 6)):
            yield value[:at] + bytes([value[at] ^ 0xFF]) + value[at + 1 :]
    elif isinstance(value, dict):
        for name in value:
            yield {key: each for key, each in value.items() if key != name}
            yield from ({**value, name: other} for other in spoiled(value[name]))
    elif isinstance(value, list):
        for at, each in enumerate(value):
            yield from ([*value[:at], other, *value[at + 1 :]] for other in spoiled(each))


# The words of this package, and the core's own beside them.
WORDS = {*get_args(Word), *get_args(RefusalWord)}
LONGEST_SECONDS = 2


def says(said, asked):
    """Whether an act says what was asked for. A member by a name that the ledger's terms have not is passed over."""
    if isinstance(said, dict) and isinstance(asked, dict):
        return all(says(said[name], asked[name]) for name in said)
    if isinstance(said, list) and isinstance(asked, list):
        return len(said) == len(asked) and all(map(says, said, asked))
    return type(said) is type(asked) and said == asked


class Vectors(unittest.TestCase):
    def test_every_case(self):
        ran = 0
        for name in UNITS:
            unit, cases = loaded(name)
            for case in cases:
                with self.subTest(unit=name, case=case["name"]):
                    self.run_case(unit, **case)
                    ran += 1
            with self.subTest(unit=name, shape="every export has a case, and every case's function is there"):
                self.assertEqual({named(case["function"]) for case in cases}, exports(unit))
            if name.startswith("rails/"):
                with self.subTest(unit=name, shape="it has the names of every rail"):
                    self.assertLessEqual(SHAPE, exports(unit))
        print(f"\n{ran} cases passed, of {len(UNITS)} units. No unit here, passed over:", *sorted(FILES.keys() - UNITS))

    def run_case(self, unit, *, name, function, input, **expected):
        called = getattr(unit, named(function))
        if "refusal" not in expected:
            result = called(*read(input)) if callable(called) else called
            self.assertEqual(written(result), written(read(expected["output"])))
            return
        with self.assertRaises(Refusal) as raised:
            called(*read(input))
        self.assertEqual(raised.exception.code, expected["refusal"], repr(raised.exception))

    def test_every_function_answers_junk_or_refuses_it_by_a_word(self):
        for name in UNITS:
            unit, cases = loaded(name)
            for function in filter(str.islower, exports(unit)):
                with self.subTest(unit=name, function=function):
                    given = good(cases, function)
                    for place, value in enumerate(given):
                        for other in spoiled(value):
                            self.answers(getattr(unit, function), [*given[:place], other, *given[place + 1 :]])

    def answers(self, call, given):
        began = time.perf_counter()
        try:
            call(*given)
        except Refusal as refusal:
            self.assertIn(refusal.code, WORDS)
        self.assertLess(time.perf_counter() - began, LONGEST_SECONDS)

    def test_what_is_built_is_what_was_asked_for(self):
        for name in filter(lambda name: name.startswith("rails/"), UNITS):
            unit, cases = loaded(name)
            [terms, h], [_, signature] = good(cases, "build_act"), good(cases, "encode_signed_act")
            with self.subTest(unit=name):
                for asked in spoiled(terms):
                    try:
                        said = unit.decode_signed_act(
                            unit.encode_signed_act(unit.build_act(asked, h)["act"], signature)
                        )
                    except Refusal:
                        continue
                    for member in terms:
                        self.assertTrue(says(said[member], asked[member]), f"{member} is another than was asked for")


class Page(unittest.TestCase):
    page = (HERE / "README.md").read_text(encoding="utf-8")

    def test_the_example_prints_what_the_page_says(self):
        [code] = re.findall(r"```python\n(.*?)```", self.page, re.DOTALL)
        [said] = re.findall(r"```text\n(.*?)```", self.page, re.DOTALL)
        printed = io.StringIO()
        with contextlib.redirect_stdout(printed):
            exec(code, {})
        self.assertEqual(printed.getvalue(), said)

    def test_every_unit_is_named_on_the_page(self):
        self.assertEqual([name for name in UNITS if f"`{name.replace('/', '.')}`" not in self.page], [])

    def test_every_word_of_a_refusal_is_on_the_page_and_no_other(self):
        listed = re.findall(r"^\| `([a-z-]+)` \| [A-Z]", self.page, re.MULTILINE)
        self.assertEqual(sorted(listed), sorted(get_args(Word)))


if __name__ == "__main__":
    unittest.main()
