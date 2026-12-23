"""Runs every case of the shared vectors against every unit of this package, and holds the package's shape: every export
of a unit has a case, and every rail has the same names. Runs the example in README.md too. Not part of the package.

From this folder: uv run --locked python -m unittest -v test_vectors"""

import contextlib
import importlib
import io
import json
import re
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
PACKAGE = HERE / "src" / "integraledger_lcp"
VECTORS = HERE.parent / "vectors"

UNITS = sorted(
    f"{kind}/{file.stem}"
    for kind in ("rails", "protocols", "pairings")
    for file in (PACKAGE / kind).glob("*.py")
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
    {"whole": "<decimal>"}."""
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
            return int(digits)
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


class Vectors(unittest.TestCase):
    def test_every_case(self):
        ran = 0
        for name in UNITS:
            unit = importlib.import_module(f"integraledger_lcp.{name.replace('/', '.')}")
            cases = json.loads(FILES[name].read_text(encoding="utf-8"))["cases"]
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
        with self.assertRaises(Exception) as raised:
            called(*read(input))
        self.assertEqual(getattr(raised.exception, "code", None), expected["refusal"], repr(raised.exception))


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


if __name__ == "__main__":
    unittest.main()
