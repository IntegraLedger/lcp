// Refuses the build if a unit crosses a boundary: a rail or a protocol imports another unit, a pairing imports
// anything but exactly one rail and one protocol, or any unit imports this package by its own name. Refuses it too if
// a unit imports a package not in PACKAGES, a name from a package that PACKAGES limits, or a built-in module that
// does one of the things below, or if a unit's text names a network call, a clock, a timer, a read of the
// environment, a file read or write, or randomness.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";

const source = resolve(import.meta.dirname, "src");
const IMPORT = /(?<![\w$."'`])(?:from|import)\s*\(?\s*["']([^"']+)["']/g;
const CLAUSE = /(?<![\w$."'`])(?:import|export)\s+(?!type\s)([^;]*?)\s+from\s*["']([^"']+)["']/g;
const SELF = JSON.parse(readFileSync(resolve(import.meta.dirname, "package.json"), "utf8")).name;

// The packages a unit may import. A package mapped to a list may be imported only by those names, each named.
const PACKAGES = {
  "@integraledger/lcp-core": null,
  viem: ["bytesToHex", "decodeAbiParameters", "encodeAbiParameters", "hexToBytes", "recoverTypedDataAddress"],
};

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
    code: [/\bsetTimeout\b/, /\bsetInterval\b/, /\bsetImmediate\b/, /\bqueueMicrotask\b/, /\bprocess\s*\.\s*nextTick\b/],
  },
  "a read of the environment": {
    modules: ["process"],
    code: [/\bprocess\s*\.\s*(?:env|argv|argv0|execArgv)\b/, /\bDeno\s*\.\s*(?:env|args)\b/, /\bimport\s*\.\s*meta\s*\.\s*env\b/],
  },
};

const IMPURE = {
  "a file read or write": {
    modules: ["fs"],
    code: [],
  },
  "randomness": {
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

const crossings = [];
for (const kind of readdirSync(source)) {
  for (const name of readdirSync(join(source, kind))) {
    const unit = `${kind}/${name}`;
    const imported = new Set();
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
          if (target === null) {
            crossings.push(`${relative(source, path)} imports ${specifier}, outside every unit`);
          } else if (target !== unit) {
            imported.add(target);
          }
        } else if (!specifier.startsWith("node:")) {
          const allowed = PACKAGES[packageOf(specifier)];
          if (allowed === undefined) {
            crossings.push(`${at} imports ${specifier}, a package not in PACKAGES`);
          } else if (allowed !== null && match[0].includes("(")) {
            crossings.push(`${at} imports ${specifier} whole; PACKAGES limits the names taken from it`);
          }
        }
      }
      for (const match of text.matchAll(CLAUSE)) {
        const [, clause, specifier] = match;
        const allowed = PACKAGES[packageOf(specifier)];
        if (allowed === undefined || allowed === null) {
          continue;
        }
        const at = `${relative(source, path)}:${lineOf(text, match.index)}`;
        const names = namesOf(clause);
        if (names === null) {
          crossings.push(`${at} imports ${clause} from ${specifier}; PACKAGES limits the names taken from it`);
          continue;
        }
        for (const taken of names.filter((taken) => !allowed.includes(taken))) {
          crossings.push(`${at} imports ${taken} from ${specifier}, a name not in PACKAGES`);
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
        crossings.push(`${unit} imports ${[...imported].join(", ") || "no unit"}; a pairing imports exactly one rail and one protocol`);
      }
    } else if (kind === "rails" || kind === "protocols") {
      if (imported.size !== 0) {
        crossings.push(`${unit} imports ${[...imported].join(", ")}; a ${kind.slice(0, -1)} imports no other unit`);
      }
    } else {
      crossings.push(`${unit} is not a rail, a protocol or a pairing`);
    }
  }
}

if (crossings.length !== 0) {
  console.error(`boundaries crossed:\n${crossings.join("\n")}`);
  process.exit(1);
}
