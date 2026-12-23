"""Build hook: refuses the build if a unit crosses a boundary. A rail or a protocol imports no other unit, and a pairing
imports exactly one rail and one protocol. What every unit may stand on is in `_shared`, which imports no unit.

It refuses the build too if anything is imported that is not listed here, or if a built-in function is used that reads,
writes or runs what is not listed. So nothing in the package can call a network, read a clock, a file or the
environment, wait, or draw a random number: no module that does is on the list."""

import ast
from pathlib import Path

from hatchling.builders.hooks.plugin.interface import BuildHookInterface

PACKAGE = "integraledger_lcp"
KINDS = ("rails", "protocols", "pairings")
SHARED = "_shared"

# What any part of the package may import from outside it.
COMMON = {"collections", "copy", "re", "typing", "integraledger_lcp_core"}

# What one part of the package takes from a library: pure functions, each looked at before it is listed.
TAKES = {
    "_shared": {
        "Crypto.Hash.keccak",
        "eth_keys.constants.SECPK1_N",
        "eth_keys.datatypes.Signature",
        "eth_keys.exceptions.BadSignature",
    },
    "rails.evm": {"eth_account.messages.encode_typed_data"},
}

IMPURE = {"__import__", "breakpoint", "compile", "eval", "exec", "input", "open", "print"}


def part_of(module: str) -> str | None:
    """The unit that a module of this package is in, or the shared part, or None where it is in neither."""
    match module.split("."):
        case [_, kind, unit, *_] if kind in KINDS:
            return f"{kind}.{unit}"
        case [_, part, *_] if part == SHARED:
            return SHARED
    return None


def imported(tree: ast.Module, package: list[str]) -> list[tuple[int, str]]:
    """Each name that a module imports, as a line and the name in full."""
    found = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            found += [(node.lineno, alias.name) for alias in node.names]
        elif isinstance(node, ast.ImportFrom):
            within = package[: len(package) - node.level + 1] if node.level else []
            stem = ".".join([*within, *filter(None, [node.module])])
            found += [(node.lineno, f"{stem}.{alias.name}") for alias in node.names]
    return found


def crossings(root: Path) -> list[str]:
    found = []
    reached: dict[str, set[str]] = {}
    for source in sorted(root.rglob("*.py")):
        module = [root.name, *source.relative_to(root).with_suffix("").parts]
        own = part_of(".".join(module))
        tree = ast.parse(source.read_text(encoding="utf-8"), str(source))
        if source.name == "__init__.py":
            if tree.body:
                found.append(f"{source.relative_to(root)} is not empty")
            continue
        if own is None:
            found.append(f"{source.relative_to(root)} is in no rail, protocol or pairing")
            continue
        units = reached.setdefault(own, set())
        for line, name in imported(tree, module[:-1]):
            at = f"{source.relative_to(root)}:{line} imports {name}"
            if name.split(".")[0] == root.name:
                target = part_of(name)
                if target is None:
                    found.append(f"{at}, which is no unit")
                elif target not in (own, SHARED):
                    units.add(target)
            elif name.split(".")[0] not in COMMON and name not in TAKES.get(own, ()):
                found.append(f"{at}, which is not listed for {own}")
        for node in ast.walk(tree):
            if isinstance(node, ast.Name) and node.id in IMPURE:
                found.append(f"{source.relative_to(root)}:{node.lineno} uses {node.id}, which no unit may")
    for own, units in reached.items():
        kinds = sorted(unit.split(".")[0] for unit in units)
        if own.startswith("pairings.") and kinds != ["protocols", "rails"]:
            found.append(f"{own} imports {sorted(units)}; a pairing imports exactly one rail and one protocol")
        if not own.startswith("pairings.") and units:
            found.append(f"{own} imports {sorted(units)}; only a pairing imports another unit")
    return found


class BoundaryHook(BuildHookInterface):
    def initialize(self, version, build_data):
        crossed = crossings(Path(self.root) / "src" / PACKAGE)
        if crossed:
            raise RuntimeError("boundaries crossed:\n" + "\n".join(crossed))
