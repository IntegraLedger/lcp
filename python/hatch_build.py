"""Build hook: refuses the build if a unit crosses a boundary. A rail or a protocol imports no other unit, a pairing
imports exactly one rail and one protocol, and nothing outside a unit imports from this package. Refuses it too if the
package imports a package not in PACKAGES, uses a name from a package that PACKAGES limits, or uses a network call, a
clock, a timer, a read of the environment, a file read or write, or randomness."""

import ast
import sys
from pathlib import Path

from hatchling.builders.hooks.plugin.interface import BuildHookInterface

KINDS = ("rails", "protocols", "pairings")

# The packages outside the standard library that the package may import. A package mapped to names may be used only
# through those names.
PACKAGES = {
    "integraledger_lcp_core": None,
    "eth_account": ("eth_account.Account.recover_message", "eth_account.messages.encode_typed_data"),
}

# Each category: the qualified names that do it. A name covers every name beneath it.
FORBIDDEN = {
    "a network call": (
        "socket", "ssl", "socketserver", "asyncio", "urllib.request", "urllib.robotparser", "http.client",
        "http.server", "ftplib", "smtplib", "poplib", "imaplib", "xmlrpc.client", "xmlrpc.server",
        "requests", "httpx", "aiohttp", "urllib3",
    ),
    "a clock": (
        "time", "datetime.datetime.now", "datetime.datetime.utcnow", "datetime.datetime.today", "datetime.date.today",
        "uuid.uuid1",
    ),
    "a timer": ("time.sleep", "threading.Timer", "asyncio.sleep", "sched", "signal.alarm", "signal.setitimer"),
    "a read of the environment": (
        "os.environ", "os.environb", "os.getenv", "os.getenvb", "os.putenv", "os.unsetenv", "sys.argv", "sys.orig_argv",
    ),
}

IMPURE = {
    "a file read or write": (
        "builtins.open", "io.open", "io.FileIO", "os.open", "os.fdopen", "os.listdir", "os.scandir", "os.walk",
        "os.stat", "os.remove", "os.unlink", "os.rename", "os.replace", "os.mkdir", "os.makedirs", "os.rmdir",
        "pathlib.Path", "pathlib.PosixPath", "pathlib.WindowsPath", "shutil", "tempfile", "glob", "fileinput",
    ),
    "randomness": ("random", "secrets", "os.urandom", "os.getrandom", "uuid.uuid4"),
}

CATEGORIES = FORBIDDEN | IMPURE


def imported_names(source: Path, module: str) -> list[tuple[int, str]]:
    package = module.split(".")[:-1] if source.name != "__init__.py" else module.split(".")
    found = []
    for node in ast.walk(ast.parse(source.read_text(encoding="utf-8"), str(source))):
        if isinstance(node, ast.Import):
            found += [(node.lineno, alias.name) for alias in node.names]
        elif isinstance(node, ast.ImportFrom):
            base = package[: len(package) - node.level + 1] if node.level else []
            stem = ".".join(base + ([node.module] if node.module else []))
            found += [(node.lineno, f"{stem}.{alias.name}") for alias in node.names]
    return found


def unit_of(name: str) -> str | None:
    parts = name.split(".")
    if parts[0] != "integraledger_lcp":
        return None
    return ".".join(parts[:3]) if len(parts) >= 3 and parts[1] in KINDS else "integraledger_lcp"


def crossings(root: Path) -> list[str]:
    found = []
    for source in sorted(root.rglob("*.py")):
        relative = source.relative_to(root.parent)
        module = ".".join(relative.with_suffix("").parts)
        own = unit_of(module) if relative.name != "__init__.py" else None
        units = set()
        for line, name in imported_names(source, module):
            target = unit_of(name)
            if target is None or target == own:
                continue
            if target == "integraledger_lcp" or own is None:
                found.append(f"{relative}:{line} imports {name}")
            else:
                units.add(target)
        if own is None:
            continue
        kind = own.split(".")[1]
        rails = [unit for unit in units if unit.startswith("integraledger_lcp.rails.")]
        protocols = [unit for unit in units if unit.startswith("integraledger_lcp.protocols.")]
        if kind == "pairings" and (len(rails) != 1 or len(protocols) != 1 or len(units) != 2):
            found.append(f"{own} imports {sorted(units) or 'no unit'}; a pairing imports exactly one rail and one protocol")
        if kind != "pairings" and units:
            found.append(f"{own} imports {sorted(units)}; a {kind[:-1]} imports no other unit")
    return found


def uses(tree: ast.Module) -> list[tuple[int, str]]:
    """Every import and every name or attribute chain in the module, as a line and a qualified name. A name bound by
    no import is qualified as a builtin."""
    bound = {}
    found = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                found.append((node.lineno, alias.name))
                if alias.asname:
                    bound[alias.asname] = alias.name
                else:
                    bound[alias.name.split(".")[0]] = alias.name.split(".")[0]
        elif isinstance(node, ast.ImportFrom):
            module = "." * node.level + (node.module or "")
            for alias in node.names:
                found.append((node.lineno, f"{module}.{alias.name}"))
                bound[alias.asname or alias.name] = f"{module}.{alias.name}"
    for node in ast.walk(tree):
        chain = []
        while isinstance(node, ast.Attribute):
            chain.insert(0, node.attr)
            node = node.value
        if isinstance(node, ast.Name) and chain:
            found.append((node.lineno, ".".join([bound.get(node.id, f"builtins.{node.id}"), *chain])))
        elif isinstance(node, ast.Name):
            found.append((node.lineno, bound.get(node.id, f"builtins.{node.id}")))
    return found


def category_of(name: str) -> tuple[str, str] | None:
    matches = [
        (len(forbidden), forbidden, category)
        for category, names in CATEGORIES.items()
        for forbidden in names
        if name == forbidden or name.startswith(forbidden + ".")
    ]
    return max(matches)[1:] if matches else None


def outside_packages(name: str) -> str | None:
    top = name.split(".")[0]
    if top in ("", "builtins", "integraledger_lcp") or top in sys.stdlib_module_names:
        return None
    if top not in PACKAGES:
        return "a package not in PACKAGES"
    allowed = PACKAGES[top]
    if allowed is None or any(
        name == use or name.startswith(use + ".") or use.startswith(name + ".") for use in allowed
    ):
        return None
    return "a name not in PACKAGES"


def impurities(package: Path) -> list[str]:
    found = set()
    for source in sorted(package.rglob("*.py")):
        for line, name in uses(ast.parse(source.read_text(encoding="utf-8"), str(source))):
            match = category_of(name)
            if match is not None:
                found.add((str(source.relative_to(package.parent)), line, f"{match[0]}: {match[1]}"))
            outside = outside_packages(name)
            if outside is not None:
                found.add((str(source.relative_to(package.parent)), line, f"{name}: {outside}"))
    return [f"{source}:{line} {what}" for source, line, what in sorted(found)]


class BoundaryHook(BuildHookInterface):
    def initialize(self, version, build_data):
        package = Path(self.root) / "src" / "integraledger_lcp"
        crossed = crossings(package)
        impure = impurities(package)
        sections = []
        if crossed:
            sections.append("boundaries crossed:\n" + "\n".join(crossed))
        if impure:
            sections.append(
                "integraledger_lcp uses no network, clock, timer, environment, file or randomness:\n" + "\n".join(impure)
            )
        if sections:
            raise RuntimeError("\n".join(sections))
