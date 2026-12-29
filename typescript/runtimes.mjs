// Runs every case of the vectors against a build of this package where a page and a Worker run it: in Chrome, in Firefox,
// in WebKit and in workerd, the runtime of Cloudflare Workers. A page and a Worker are given the units and the ledgers'
// libraries in one bundle, as a bundler makes it for each. Each has to give case for case what Node.js gives, and to find
// one case that is made wrong.
//
//   CHROME=… FIREFOX=… WEBKIT=… WORKERD=… node runtimes.mjs [the package's folder]
//
// Each variable names a program: Chrome or Chromium; Firefox; a WebKit that opens the address it is given without a
// window, as `pw_run.sh` of Playwright's build does; and workerd. The folder is this one, after a build, or a packed
// package that was unpacked.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { builtinModules } from "node:module";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { build } from "esbuild";

const here = import.meta.dirname;
const shipped = resolve(process.argv[2] ?? here);
const PATIENCE = 120_000;
// The day as of which a Worker is run. From this one on it is lent a part of Node.js without asking, which Solana's
// library imports there.
const AS_OF = "2026-08-04";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json" };

const programs = Object.fromEntries(
  ["CHROME", "FIREFOX", "WEBKIT", "WORKERD"].map((name) => [name, process.env[name]]),
);
const unnamed = Object.keys(programs).filter((name) => !programs[name]);
assert.deepEqual(unnamed, [], "each of these names a program to run the cases in");

const json = (...path) => JSON.parse(readFileSync(join(...path), "utf8"));
const units = Object.keys(json(shipped, "package.json").exports).map((name) => name.slice("./".length));
const given = Object.fromEntries(units.map((unit) => [unit, json(here, "..", "vectors", `${unit}.json`).cases]));

// What runs in each: every case as it is, and the first case of the first unit with another answer.
const RUN = `import { read, written } from ${JSON.stringify(join(here, "cases.mjs"))};
${units.map((unit, i) => `import * as unit${i} from ${JSON.stringify(join(shipped, "dist", unit, "index.js"))};`).join("\n")}
const made = { ${units.map((unit, i) => `${JSON.stringify(unit)}: unit${i}`).join(", ")} };
const sorted = (name, value) =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)))
    : value;
const text = (value) => JSON.stringify(value, sorted) ?? "nothing";
async function cameOf(unit, { function: called, input, output, refusal }) {
  const own = made[unit][called];
  let gave;
  try {
    gave = text(written(typeof own === "function" ? await own(...read(input)) : own));
  } catch (error) {
    return refusal !== undefined && error?.code === refusal ? "holds" : "refused as " + error?.code + ": " + error;
  }
  return refusal === undefined && gave === text(output) ? "holds" : "gave " + gave;
}
export async function run(given) {
  const results = [];
  for (const [unit, cases] of Object.entries(given))
    for (const each of cases) results.push([unit + ": " + each.name, await cameOf(unit, each)]);
  const [[unit, [first]]] = Object.entries(given);
  return { results, wrong: await cameOf(unit, { ...first, output: "another" }), where: globalThis.navigator?.userAgent };
}
`;
const site = mkdtempSync(join(tmpdir(), "lcp-runtimes-"));
const bundled = (name, more, how) =>
  build({
    stdin: { contents: RUN + more, resolveDir: here },
    // A packed package has no libraries beside it: those that this folder has are taken.
    nodePaths: [join(here, "node_modules")],
    ...{ bundle: true, format: "esm", outfile: join(site, name), logLevel: "error", ...how },
  });
// What a library imports of Node.js, by the name that a Worker has it under.
const lent = {
  name: "lent",
  setup: ({ onResolve }) =>
    onResolve({ filter: /^[a-z_/]+$/ }, ({ path }) =>
      builtinModules.includes(path) ? { path: `node:${path}`, external: true } : undefined,
    ),
};

/** Holds what a runtime said. `is` is what the runtime calls itself. */
function hold(name, is, { results, wrong, where, threw }) {
  assert.equal(threw, undefined, `${name} threw`);
  assert.match(where, is, `the program that is named for ${name} is another`);
  const faults = results.filter(([, came]) => came !== "holds").map((each) => each.join(": ").slice(0, 300));
  assert.deepEqual(faults, [], `every case holds in ${name}`);
  assert.equal(results.length, Object.values(given).flat().length, `every case is run in ${name}`);
  assert.notEqual(wrong, "holds", `the case that is wrong is found in ${name}`);
  console.log(`${name}: ${results.length} cases hold, and the one that is wrong is found (${where})`);
}

/** What a program says once it is started. It is given so long to say it, and is then stopped with all that it started. */
async function saidBy(name, program, flags, said) {
  const child = spawn(program, flags, { detached: true, stdio: "ignore" });
  const failed = new Promise((_, fail) => child.once("error", fail));
  const silence = wait(PATIENCE, undefined, { ref: false }).then(() =>
    assert.fail(`${name} said nothing in ${PATIENCE / 1000} seconds`),
  );
  try {
    return await Promise.race([said, failed, silence]);
  } finally {
    try {
      process.kill(-child.pid, "SIGKILL");
    } catch {
      // It has ended by itself.
    }
  }
}

// A page is served the site, and sends back what it found.
let heard;
const server = createServer((request, response) => {
  const { pathname } = new URL(request.url, "http://localhost");
  if (pathname === "/said") {
    const parts = [];
    request
      .on("data", (part) => parts.push(part))
      .on("end", () => {
        response.end();
        heard(JSON.parse(Buffer.concat(parts).toString("utf8")));
      });
    return;
  }
  try {
    const body = readFileSync(join(site, pathname));
    response.writeHead(200, { "content-type": TYPES[extname(pathname)] }).end(body);
  } catch {
    response.writeHead(404).end();
  }
});

async function inBrowser(name, is, program, flags) {
  const profile = mkdtempSync(join(site, "profile-"));
  const page = `http://127.0.0.1:${server.address().port}/page.html`;
  const said = new Promise((done) => (heard = done));
  hold(name, is, await saidBy(name, program, flags(profile, page), said));
}

async function inWorker() {
  const name = `workerd, as of ${AS_OF}`;
  const port = await new Promise((done) => {
    const probe = createServer().listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => done(port));
    });
  });
  writeFileSync(
    join(site, "config.capnp"),
    `using Workerd = import "/workerd/workerd.capnp";
const config :Workerd.Config = (services = [(name = "it", worker = .it)],
  sockets = [(name = "http", address = "127.0.0.1:${port}", http = (), service = "it")]);
const it :Workerd.Worker = (compatibilityDate = "${AS_OF}",
  modules = [(name = "worker.js", esModule = embed "worker.js"), (name = "given.json", json = embed "given.json")]);
`,
  );
  // It is asked again until it answers, or until it is stopped.
  const asked = new AbortController();
  const answer = async () => {
    while (!asked.signal.aborted) {
      const response = await fetch(`http://127.0.0.1:${port}/`, { signal: asked.signal }).catch(() => undefined);
      if (response !== undefined) return response.json();
      await wait(100);
    }
    return undefined;
  };
  try {
    hold(
      name,
      /^Cloudflare-Workers$/,
      await saidBy(name, programs.WORKERD, ["serve", join(site, "config.capnp")], answer()),
    );
  } finally {
    asked.abort();
  }
}

try {
  writeFileSync(join(site, "given.json"), JSON.stringify(given));
  writeFileSync(
    join(site, "page.html"),
    `<!doctype html><meta charset="utf-8"><script type="module">
let said;
try {
  const { run } = await import("./page.js");
  said = await run(await (await fetch("./given.json")).json());
} catch (error) {
  said = { threw: String(error) };
}
await fetch("./said", { method: "POST", body: JSON.stringify(said) });
</script>
`,
  );
  const worker = `import given from "./given.json";
export default { fetch: async () => Response.json(await run(given).catch((error) => ({ threw: String(error) }))) };
`;
  await Promise.all([
    bundled("page.js", "", { platform: "browser" }),
    bundled("worker.js", worker, {
      ...{ platform: "browser", conditions: ["workerd", "worker", "browser"], plugins: [lent] },
      external: ["node:*", "./given.json"],
    }),
  ]);
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const chrome = ["--headless=new", "--no-sandbox", "--disable-gpu", "--no-first-run"];
  await inBrowser("Chrome", /Chrome\//, programs.CHROME, (profile, page) => [
    ...chrome,
    `--user-data-dir=${profile}`,
    page,
  ]);
  await inBrowser("Firefox", /Firefox\//, programs.FIREFOX, (profile, page) => [
    "--headless",
    "--no-remote",
    "--profile",
    profile,
    page,
  ]);
  await inBrowser("WebKit", /^(?!.*Chrome\/).*AppleWebKit\//, programs.WEBKIT, (_, page) => ["--headless", page]);
  await inWorker();
} finally {
  server.close();
  server.closeAllConnections();
  rmSync(site, { recursive: true, force: true });
}
