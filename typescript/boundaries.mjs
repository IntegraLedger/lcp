// Refuses the build if a unit crosses a boundary: a rail or a protocol imports another unit, a pairing imports
// anything but exactly one rail and one protocol, or any unit imports this package by its own name. What every unit may
// stand on is in src/shared, which imports no unit and is no entry point. Refuses it too if
// a unit imports a package or a name that its takes.json does not list, or a built-in module that
// does one of the things below, or if a unit's text names a network call, a clock, a timer, a read of the
// environment, a file read or write, or randomness.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";

const source = resolve(import.meta.dirname, "src");
const IMPORT = /(?<![\w$."'`])(?:from|import)\s*\(?\s*["']([^"']+)["']/g;
const CLAUSE = /(?<![\w$."'`])(?:import|export)\s+(?!type\s)([^;]*?)\s+from\s*["']([^"']+)["']/g;
const SELF = JSON.parse(readFileSync(resolve(import.meta.dirname, "package.json"), "utf8")).name;

// Any unit may import the core. Of any other package a unit takes only the names in its own takes.json, by the
// package's name: pure functions, each looked at before it is listed.
const COMMON = "@integraledger/lcp-core";
const SHARED = "shared";
function takenBy(unit) {
  const file = join(source, unit, "takes.json");
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
}

// Each category: the built-in modules that do it, named without "node:", and the code that does it.
const FORBIDDEN = {
  "a network call": {
    modules: ["http", "https", "http2", "net", "dgram", "dns", "tls"],
    code: [/\bfetch\b/, /\bXMLHttpRequest\b/, /\bWebSocket\b/],
  },
  "a clock": {
    modules: ["perf_hooks"],
    code: [
      /\bDate\s*\.\s*now\b/,
      /\bnew\s+Date\b(?!\s*\(\s*[^\s)])/,
      /(?<!\bnew\s+)\bDate\s*\(/,
      /\bperformance\s*\.\s*now\b/,
      /\bprocess\s*\.\s*(?:hrtime|uptime)\b/,
      /\bTemporal\s*\.\s*Now\b/,
    ],
  },
  "a timer": {
    modules: ["timers"],
    code: [
      /\bsetTimeout\b/,
      /\bsetInterval\b/,
      /\bsetImmediate\b/,
      /\bqueueMicrotask\b/,
      /\bprocess\s*\.\s*nextTick\b/,
    ],
  },
  "a read of the environment": {
    modules: ["process"],
    code: [
      /\bprocess\s*\.\s*(?:env|argv|argv0|execArgv)\b/,
      /\bDeno\s*\.\s*(?:env|args)\b/,
      /\bimport\s*\.\s*meta\s*\.\s*env\b/,
    ],
  },
};

const IMPURE = {
  "a file read or write": {
    modules: ["fs"],
    code: [],
  },
  randomness: {
    modules: [],
    code: [
      /\bMath\s*\.\s*random\b/,
      /\bgetRandomValues\b/,
      /\brandom(?:Bytes|UUID|Int|Fill|FillSync)\b/,
      /\bgenerate(?:Key|KeySync|KeyPair|KeyPairSync|Prime|PrimeSync)\b/,
    ],
  },
};

const CATEGORIES = { ...FORBIDDEN, ...IMPURE };

function unitOf(path) {
  const [kind, name] = relative(source, path).split(sep);
  return kind === undefined || name === undefined ? null : `${kind}/${name}`;
}

function lineOf(text, index) {
  return text.slice(0, index).split("\n").length;
}

function packageOf(specifier) {
  const parts = specifier.split("/");
  return specifier.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
}

function categoryOfModule(specifier) {
  const name = specifier.startsWith("node:") ? specifier.slice("node:".length) : specifier;
  for (const [category, { modules }] of Object.entries(CATEGORIES)) {
    if (modules.some((module) => name === module || name.startsWith(`${module}/`))) {
      return category;
    }
  }
  return null;
}

function namesOf(clause) {
  const braces = /^\{([^}]*)\}$/.exec(clause.trim());
  if (braces === null) {
    return null;
  }
  return braces[1]
    .split(",")
    .map((name) => name.trim())
    .filter((name) => name !== "" && !name.startsWith("type "))
    .map((name) => name.split(/\s+as\s+/)[0]);
}

const units = readdirSync(source).flatMap((kind) =>
  kind === SHARED ? [kind] : readdirSync(join(source, kind)).map((name) => `${kind}/${name}`),
);
const crossings = [];
for (const unit of units) {
  const kind = unit.split("/")[0];
  const imported = new Set();
  const takes = takenBy(unit);
  for (const file of readdirSync(join(source, unit), { recursive: true })) {
    if (!String(file).endsWith(".ts")) {
      continue;
    }
    const path = join(source, unit, String(file));
    const text = readFileSync(path, "utf8");
    for (const match of text.matchAll(IMPORT)) {
      const specifier = match[1];
      const at = `${relative(source, path)}:${lineOf(text, match.index)}`;
      const category = categoryOfModule(specifier);
      if (category !== null) {
        crossings.push(`${at} imports ${specifier}: ${category}`);
      } else if (specifier === SELF || specifier.startsWith(`${SELF}/`)) {
        crossings.push(`${relative(source, path)} imports ${specifier}: a unit never imports this package by name`);
      } else if (specifier.startsWith(".")) {
        const target = unitOf(resolve(dirname(path), specifier));
        if (target?.startsWith(`${SHARED}/`)) {
          continue;
        }
        if (target === null) {
          crossings.push(`${relative(source, path)} imports ${specifier}, outside every unit`);
        } else if (target !== unit) {
          imported.add(target);
        }
      } else if (!specifier.startsWith("node:")) {
        if (packageOf(specifier) === COMMON) {
          continue;
        }
        if (takes[packageOf(specifier)] === undefined) {
          crossings.push(`${at} imports ${specifier}, a package that is not in its takes.json`);
        } else if (match[0].includes("(")) {
          crossings.push(`${at} imports ${specifier} whole; its takes.json lists the names taken from it`);
        }
      }
    }
    for (const match of text.matchAll(CLAUSE)) {
      const [, clause, specifier] = match;
      const allowed = takes[packageOf(specifier)];
      if (allowed === undefined) {
        continue;
      }
      const at = `${relative(source, path)}:${lineOf(text, match.index)}`;
      const names = namesOf(clause);
      if (names === null) {
        crossings.push(`${at} imports ${clause} from ${specifier}; its takes.json lists the names taken from it`);
        continue;
      }
      for (const taken of names.filter((taken) => !allowed.includes(taken))) {
        crossings.push(`${at} imports ${taken} from ${specifier}, a name that is not in its takes.json`);
      }
    }
    for (const [category, { code }] of Object.entries(CATEGORIES)) {
      for (const pattern of code) {
        for (const match of text.matchAll(new RegExp(pattern.source, "g"))) {
          crossings.push(`${relative(source, path)}:${lineOf(text, match.index)} ${match[0]}: ${category}`);
        }
      }
    }
  }
  const rails = [...imported].filter((target) => target.startsWith("rails/"));
  const protocols = [...imported].filter((target) => target.startsWith("protocols/"));
  const others = [...imported].filter((target) => !target.startsWith("rails/") && !target.startsWith("protocols/"));
  if (kind === "pairings") {
    if (rails.length !== 1 || protocols.length !== 1 || others.length !== 0) {
      crossings.push(
        `${unit} imports ${[...imported].join(", ") || "no unit"}; a pairing imports exactly one rail and one protocol`,
      );
    }
  } else if (kind === "rails" || kind === "protocols" || kind === SHARED) {
    if (imported.size !== 0) {
      crossings.push(`${unit} imports ${[...imported].join(", ")}; only a pairing imports another unit`);
    }
  } else {
    crossings.push(`${unit} is not a rail, a protocol or a pairing`);
  }
}

if (crossings.length !== 0) {
  console.error(`boundaries crossed:\n${crossings.join("\n")}`);
  process.exit(1);
}
