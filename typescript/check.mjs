// All that the package is held to, side by side but for the build, which comes first: its boundaries, its types, the
// linter, the form, and every case of its vectors and the example of its page, on what was built. `node check.mjs`
import { spawn } from "node:child_process";
import { rmSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const here = import.meta.dirname;
const require = createRequire(import.meta.url);
const bin = (name, file) => join(dirname(require.resolve(`${name}/package.json`)), file);
const run = ([name, ...args]) =>
  new Promise((done) => {
    let said = "";
    const child = spawn(process.execPath, args, { cwd: here });
    for (const stream of [child.stdout, child.stderr]) stream.on("data", (part) => (said += part));
    child.on("exit", (code) => {
      console.log(`${code === 0 ? "holds " : "FAILED"}  ${name}${code === 0 ? "" : `\n${said}`}`);
      done(code === 0);
    });
  });

rmSync(join(here, "dist"), { recursive: true, force: true });
const built = await run(["types", bin("typescript", "bin/tsc"), "-p", "."]);
const rest = await Promise.all(
  [
    ["boundaries", "boundaries.mjs"],
    ["linter", bin("eslint", "bin/eslint.js"), "--max-warnings=0", "src"],
    ["form", bin("prettier", "bin/prettier.cjs"), "--check", "--log-level=warn", "src", "*.mjs"],
    ["vectors and example", "--test", "--test-reporter=dot", "vectors.check.mjs", "page.check.mjs"],
  ].map(run),
);
process.exit(built && rest.every(Boolean) ? 0 : 1);
