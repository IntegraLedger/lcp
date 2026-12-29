// What the vectors do not hold the package to. It takes each refusal out of the source in turn, runs every case of the
// vectors on what is left, and names each change that no case notices. `node breaks.mjs [part of a file's path]`
//
// A change is one of: a condition that refuses, never true; a part of one, as if it were not there; a comparison one step
// wider; a check that is called for itself alone, not called; a value taken as it came. The unbroken package is run first,
// in the same way, and must hold. Nothing is written but bundles, in a folder that is gone at the end.
//
// A line that is named here either lacks a case, or is kept twice, or stands there for the compiler alone.
import { fork } from "node:child_process";
import { globSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join, relative } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { build } from "esbuild";
import ts from "typescript";
import { read, written } from "./cases.mjs";

const here = import.meta.dirname;
const LONGEST_MS = 20_000;
const HEAP = ["--max-old-space-size=1024"];
// What takes a value in and refuses it unless it is of its form.
const TAKES = ["accountIn", "account", "actBytes", "address", "bytes", "decimal", "hexIn", "int", "list", "object"];
const TAKERS = new Set([...TAKES, "string", "uint", "unicode"]);
const AS_NUMBERS = new Set(["decimal", "int", "uint"]);

function changesIn(file) {
  const text = readFileSync(file, "utf8");
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const { SyntaxKind } = ts;
  const written = (node) => node.getText(source);
  const found = [];
  const change = (node, to, what) => {
    const start = node.getStart(source);
    const line = source.getLineAndCharacterOfPosition(start).line + 1;
    const name = `${relative(join(here, "src"), file)}:${line}  ${what}: ${written(node).replace(/\s+/g, " ").slice(0, 110)}`;
    found.push({ name, file, text: text.slice(0, start) + to + text.slice(node.getEnd()) });
  };
  const throws = (node) => ts.isThrowStatement(node) || (ts.forEachChild(node, throws) ?? false);
  const WIDER = {
    [SyntaxKind.LessThanToken]: "<=",
    [SyntaxKind.LessThanEqualsToken]: "<",
    [SyntaxKind.GreaterThanToken]: ">=",
    [SyntaxKind.GreaterThanEqualsToken]: ">",
  };
  const parts = (node) => {
    if (ts.isParenthesizedExpression(node)) return parts(node.expression);
    if (ts.isPrefixUnaryExpression(node)) return parts(node.operand);
    if (!ts.isBinaryExpression(node)) return undefined;
    const { kind } = node.operatorToken;
    if (kind === SyntaxKind.BarBarToken || kind === SyntaxKind.AmpersandAmpersandToken) {
      for (const side of [node.left, node.right]) {
        change(side, kind === SyntaxKind.BarBarToken ? "false" : "true", "a part");
        parts(side);
      }
    }
    if (kind in WIDER) change(node, `${written(node.left)} ${WIDER[kind]} ${written(node.right)}`, "a step");
    return undefined;
  };
  const visit = (node) => {
    if (ts.isIfStatement(node) && throws(node.thenStatement)) {
      change(node.expression, "false", "a refusal");
      parts(node.expression);
    }
    if (ts.isExpressionStatement(node)) {
      if (ts.isCallExpression(node.expression) || ts.isAwaitExpression(node.expression)) change(node, ";", "a check");
    } else if (
      ts.isCallExpression(node) &&
      TAKERS.has(written(node.expression)) &&
      !ts.isExpressionStatement(node.parent)
    ) {
      const value = written(node.arguments[0]);
      change(node, AS_NUMBERS.has(written(node.expression)) ? `BigInt(${value})` : `(${value})`, "a value");
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

const units = Object.keys(JSON.parse(readFileSync(join(here, "package.json"), "utf8")).exports).map((name) =>
  name.slice("./".length),
);

/** The first case that a package with this one file changed does not hold, or undefined. */
async function firstNoticed({ file, text }, folder) {
  const plugin = {
    name: "one change",
    setup(made) {
      made.onLoad({ filter: /\.ts$/ }, ({ path }) => (path === file ? { contents: text, loader: "ts" } : undefined));
    },
  };
  const { metafile } = await build({
    absWorkingDir: here,
    entryPoints: Object.fromEntries(units.map((unit) => [unit, join("src", unit, "index.ts")])),
    ...{ bundle: true, packages: "external", platform: "node", format: "esm", target: "node24" },
    ...{ outdir: folder, outExtension: { ".js": ".mjs" }, metafile: true, logLevel: "silent", plugins: [plugin] },
  });
  const holds = ({ inputs }) => file === undefined || Object.keys(inputs).some((each) => join(here, each) === file);
  const touched = Object.values(metafile.outputs)
    .filter(holds)
    .map(({ entryPoint }) => entryPoint.slice("src/".length, -"/index.ts".length))
    // The changed unit itself is the likeliest to notice.
    .sort((a, b) => Number(file?.includes(b)) - Number(file?.includes(a)));
  for (const unit of touched) {
    const made = await import(join(folder, `${unit}.mjs`));
    const { cases } = JSON.parse(readFileSync(join(here, "..", "vectors", `${unit}.json`), "utf8"));
    for (const { name, function: called, input, output, refusal } of cases) {
      let said;
      try {
        said = {
          output: written(await (typeof made[called] === "function" ? made[called](...read(input)) : made[called])),
        };
      } catch (error) {
        said = { refusal: error?.code };
      }
      if (!isDeepStrictEqual(said, refusal === undefined ? { output } : { refusal })) return `${unit}: ${name}`;
    }
  }
  return undefined;
}

if (process.send !== undefined) {
  let round = 0;
  process.on("message", async (change) => {
    const folder = join(process.argv[2], `${process.pid}-${round++}`);
    try {
      process.send({ noticed: await firstNoticed(change, folder) });
    } catch (error) {
      process.send(error.errors === undefined ? { noticed: error.message } : { unbuilt: error.errors[0]?.text });
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
  process.on("disconnect", () => process.exit());
} else {
  // Inside the package, so that its libraries are found.
  const folder = mkdtempSync(join(here, "node_modules/.breaks-"));
  process.on("exit", () => rmSync(folder, { recursive: true, force: true }));
  const files = globSync("src/**/*.ts", { cwd: here }).filter((file) => file.includes(process.argv[2] ?? ""));
  const changes = [{ name: "the unbroken package" }, ...files.sort().flatMap((file) => changesIn(join(here, file)))];
  const said = new Map();
  let next = 0;
  const worker = async () => {
    let child;
    while (next < changes.length) {
      const change = changes[next++];
      child ??= fork(import.meta.filename, [folder], { stdio: ["ignore", "ignore", "ignore", "ipc"], execArgv: HEAP });
      const { promise, resolve } = Promise.withResolvers();
      // A change can leave a reader that never ends, or that fills the memory: that is noticed too.
      const ranOn = () => resolve({ ranOn: true });
      const timer = setTimeout(ranOn, LONGEST_MS);
      child.once("message", resolve);
      child.once("exit", ranOn);
      child.send({ file: change.file, text: change.text });
      const answer = await promise;
      clearTimeout(timer);
      child.removeAllListeners();
      said.set(change, answer);
      if (answer.ranOn) {
        child.kill("SIGKILL");
        child = undefined;
      }
    }
    child?.disconnect();
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(8, availableParallelism() >> 1)) }, worker));
  const [control, ...rest] = changes;
  if (Object.values(said.get(control)).some((each) => each !== undefined)) {
    console.error("the unbroken package does not hold:", said.get(control));
    process.exit(1);
  }
  const missed = rest.filter((change) => Object.values(said.get(change)).every((each) => each === undefined));
  const unbuilt = rest.filter((change) => said.get(change).unbuilt !== undefined);
  for (const { name } of missed) console.log(`NOT NOTICED  ${name}`);
  for (const change of unbuilt) console.log(`NOT BUILT  ${change.name}: ${said.get(change).unbuilt}`);
  console.log(`${rest.length - missed.length - unbuilt.length} of ${rest.length} changes noticed`);
}
