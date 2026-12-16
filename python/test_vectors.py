"""Runs every case of every file in ../vectors against this package. Not part of the package: it reads files, and
the distributions do not hold it. Run from this folder: uv run python -m unittest test_vectors"""

import copy
import json
import re
import types
import unittest
from pathlib import Path

from integraledger_lcp.pairings import x402_exact_evm as pairing
from integraledger_lcp.protocols import x402
from integraledger_lcp.rails import evm

VECTORS = Path(__file__).resolve().parent.parent / "vectors"
FILE_KEYS = ["about", "basis", "cases", "format"]
UNITS = {"rail-evm.json": evm, "protocol-x402.json": x402, "pairing-x402-exact-evm.json": pairing}
EVM_INTS = ("chainId", "value", "validAfter", "validBefore")
HEX = re.compile(r"(?:[0-9a-f]{2})*")


def to_bytes(value):
    if isinstance(value, str):
        if HEX.fullmatch(value) is None:
            raise AssertionError("a bytes value in a vector is lowercase hex")
        return bytes.fromhex(value)
    if not (isinstance(value, dict) and list(value) == ["notBytes"]):
        raise AssertionError("a bytes value is hex or {notBytes}")
    return value["notBytes"]


def ints(value):
    """The rail's uint256 members are decimal strings in the vectors and ints in this package."""
    if not isinstance(value, dict):
        return value
    return {k: int(v) if k in EVM_INTS and isinstance(v, str) and re.fullmatch(r"-?[0-9]+", v) else v for k, v in value.items()}


def decimals(value):
    if isinstance(value, list):
        return [decimals(item) for item in value]
    if isinstance(value, dict):
        return {k: str(v) if k in EVM_INTS and isinstance(v, int) and not isinstance(v, bool) else decimals(v) for k, v in value.items()}
    return value


def act(value):
    if not isinstance(value, dict):
        return value
    return {**value, **{k: ints(value[k]) for k in ("domain", "message") if k in value}}


def read(found):
    return None if found is None else {"hash": found["hash"].hex(), "legalContextUrl": found["legalContextUrl"]}


def read_signed_act(data):
    found = evm.read_signed_act(data)
    return {"hash": found["hash"].hex(), "signer": found["signer"], "named": found["named"]}


def constant(value):
    return ((), lambda i: copy.deepcopy(list(value) if isinstance(value, tuple) else value))


# Each function, by unit and by the name the vectors give it: its parameter names, and the call, with its result in
# the vectors' JSON form. Constants keep their names; functions are mapped to this package's names in NAMES.
FUNCTIONS = {
    "rail-evm.json": {
        "H_PLACE": constant(evm.H_PLACE),
        "TRANSFER_WITH_AUTHORIZATION_TYPES": constant(evm.TRANSFER_WITH_AUTHORIZATION_TYPES),
        "buildTransferWithAuthorization": (("domain", "authorization", "h"), lambda i: decimals(
            evm.build_transfer_with_authorization(ints(i["domain"]), ints(i["authorization"]), to_bytes(i["h"])))),
        "encodeSignedAct": (("act",), lambda i: evm.encode_signed_act(act(i["act"])).hex()),
        "decodeSignedAct": (("bytes",), lambda i: decimals(evm.decode_signed_act(to_bytes(i["bytes"])))),
        "readSignedAct": (("bytes",), lambda i: read_signed_act(to_bytes(i["bytes"]))),
    },
    "protocol-x402.json": {
        "X402_VERSION": constant(x402.X402_VERSION),
        "PLACES": constant(x402.PLACES),
        "LEGAL_CONTEXT_SCHEMA": constant(x402.LEGAL_CONTEXT_SCHEMA),
        "HEADERS": constant(x402.HEADERS),
        "placeLegalContext": (("message", "h", "legalContextUrl"),
                              lambda i: x402.place_legal_context(i["message"], to_bytes(i["h"]), i["legalContextUrl"])),
        "readPaymentRequired": (("message",), lambda i: read(x402.read_payment_required(i["message"]))),
        "readPaymentPayload": (("message",), lambda i: read(x402.read_payment_payload(i["message"]))),
        "encodePaymentRequiredHeader": (("message",), lambda i: x402.encode_payment_required_header(i["message"])),
        "decodePaymentRequiredHeader": (("value",), lambda i: x402.decode_payment_required_header(i["value"])),
        "encodePaymentSignatureHeader": (("message",), lambda i: x402.encode_payment_signature_header(i["message"])),
        "decodePaymentSignatureHeader": (("value",), lambda i: x402.decode_payment_signature_header(i["value"])),
    },
    "pairing-x402-exact-evm.json": {
        "SCHEME": constant(pairing.SCHEME),
        "NETWORK_NAMESPACE": constant(pairing.NETWORK_NAMESPACE),
        "ASSET_TRANSFER_METHOD": constant(pairing.ASSET_TRANSFER_METHOD),
        "REQUIRED_EXTRA": constant(pairing.REQUIRED_EXTRA),
        "domainFromRequirements": (("accepted",), lambda i: decimals(pairing.domain_from_requirements(i["accepted"]))),
        "payloadFromSignedAct": (("signedAct", "accepted"),
                                 lambda i: pairing.payload_from_signed_act(to_bytes(i["signedAct"]), i["accepted"])),
        "signedActFromPayload": (("payload", "accepted"),
                                 lambda i: pairing.signed_act_from_payload(i["payload"], i["accepted"]).hex()),
    },
}

NAMES = {
    "buildTransferWithAuthorization": "build_transfer_with_authorization", "encodeSignedAct": "encode_signed_act",
    "decodeSignedAct": "decode_signed_act", "readSignedAct": "read_signed_act", "placeLegalContext": "place_legal_context",
    "readPaymentRequired": "read_payment_required", "readPaymentPayload": "read_payment_payload",
    "encodePaymentRequiredHeader": "encode_payment_required_header",
    "decodePaymentRequiredHeader": "decode_payment_required_header",
    "encodePaymentSignatureHeader": "encode_payment_signature_header",
    "decodePaymentSignatureHeader": "decode_payment_signature_header",
    "domainFromRequirements": "domain_from_requirements", "payloadFromSignedAct": "payload_from_signed_act",
    "signedActFromPayload": "signed_act_from_payload",
}


def public(unit):
    """The unit's own public names: its functions and its constants, not the types and names it imports."""
    names = set()
    for name, value in vars(unit).items():
        if name.startswith("_") or isinstance(value, types.ModuleType):
            continue
        if callable(value):
            if getattr(value, "__module__", None) == unit.__name__ and isinstance(value, types.FunctionType):
                names.add(name)
        elif name.isupper():
            names.add(name)
    return names


# The words that name a refusal. A refusal passes when the error's `code` is the word the vector names.
REFUSALS = {
    "wrong-type", "wrong-length", "bad-form", "out-of-range", "not-json", "inexact-number", "byte-order-mark",
    "duplicate-member", "high-s", "unrecoverable", "wrong-signer", "wrong-version", "already-placed", "disagree", "not-this-pairing",
}


class Vectors(unittest.TestCase):
    covered = {file: set() for file in UNITS}
    ran = 0

    def test_every_case(self):
        files = sorted(p for p in VECTORS.iterdir() if p.name != ".gitkeep" and p.suffix != ".md")
        self.assertTrue(files, "there are vector files")
        total = 0
        for path in files:
            with self.subTest(file=path.name):
                self.assertIn(path.name, FUNCTIONS, f"{path.name} is not a vector file this runner knows")
                vectors = json.loads(path.read_text(encoding="utf-8"))
                self.assertEqual(sorted(vectors), FILE_KEYS)
                self.assertTrue(vectors["cases"])
            total += len(vectors["cases"])
            for case in vectors["cases"]:
                with self.subTest(file=path.name, case=case.get("name")):
                    self.run_case(path.name, case)
                    Vectors.ran += 1
        print(f"\n{Vectors.ran} cases passed of {total}, in {len(files)} files")

    def run_case(self, file, case):
        self.assertIn(sorted(case), (["function", "input", "name", "output"], ["function", "input", "name", "refusal"]))
        self.assertIn(case["function"], FUNCTIONS[file], "a function this runner knows")
        parameters, call = FUNCTIONS[file][case["function"]]
        self.assertEqual(sorted(case["input"]), sorted(parameters), "the input names the parameters")
        Vectors.covered[file].add(case["function"])
        if "output" in case:
            result = call(case["input"])
            self.assertEqual(result, case["output"])
            self.assertEqual(json.dumps(result, sort_keys=True), json.dumps(case["output"], sort_keys=True), "same JSON types")
            return
        self.assertIn(case["refusal"], REFUSALS, "a refusal word this runner knows")
        try:
            result = call(case["input"])
        except AssertionError:
            raise
        except Exception as e:  # noqa: BLE001 - a refusal is any error; its kind is checked next
            code = getattr(e, "code", None)
            self.assertEqual(code, case["refusal"], f"refused as {code}, not {case['refusal']}: {type(e).__name__}: {e}")
        else:
            self.fail(f"expected a refusal ({case['refusal']}), got {result!r}")

    def test_zz_every_export_has_a_vector(self):
        for file, unit in UNITS.items():
            expected = {NAMES.get(name, name) for name in FUNCTIONS[file]}
            self.assertEqual(public(unit), expected, file)
            self.assertEqual(Vectors.covered[file], set(FUNCTIONS[file]), file)


if __name__ == "__main__":
    unittest.main()
