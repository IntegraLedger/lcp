# Contributing to lcp

Thank you for helping. This repository holds the rail units, protocol units and pairings of the Legal Context
Protocol, in TypeScript (`@integraledger/lcp`, in `typescript/`) and Python (`integraledger-lcp`, in `python/`), and the
shared vectors both are checked against (`vectors/`). Bug reports, fixes and clearer documentation are all welcome.

## Before you start

- **A bug:** open an issue with the smallest input that shows it, what you expected, and what the package returned.
- **A vulnerability:** do not open an issue. Report it privately; see [SECURITY.md](./SECURITY.md).
- **A new rail, protocol or pairing, or a change to where H rides:** open an issue first. A unit's behaviour is fixed
  by the shared vectors, so a change to one is a change for every implementation that passes them.

## Setting up

You need Node.js `26.13.1` (see `.node-version`), pnpm `12.11.2`, and [uv](https://docs.astral.sh/uv/). CI and the
publish workflows take Node.js as `node-v26.13.1-linux-x64.tar.xz` from `nodejs.org/dist`, checked against the SHA-256
the workflow holds, and pnpm as two tarballs checked against their SHA-512.

```sh
git clone https://github.com/IntegraLedger/lcp.git
cd lcp/typescript
pnpm install --frozen-lockfile
pnpm run build
```

The TypeScript workspace, `typescript/`, installs with `minimumReleaseAge: 1440` (no package version younger than a
day), `trustPolicy: no-downgrade` and `strictDepBuilds: true`. `minimumReleaseAgeExclude` names one exact version,
`@integraledger/lcp-core@0.2.0`, the core this package depends on, so that a release of the core can be taken the day it
is published. Every dependency and devDependency is pinned to an exact version. The Python package pins its
dependencies to exact versions too, and `python/uv.lock` holds the whole set.

## Checking your change

Run these before you open a pull request:

```sh
cd typescript
pnpm run build   # the boundary check, then the build
pnpm run test    # the build, the boundary check, the linter, the form, then every case of the shared vectors
node breaks.mjs  # each refusal taken out of the source in turn, and which of them no case notices
cd ../python
uv run --locked python -m unittest -v test_vectors   # the build, with the boundary check, then every case of the vectors
uv build
```

- **The boundary check.** In TypeScript, `typescript/boundaries.mjs`, which `pnpm run build` runs first; in Python,
  `python/hatch_build.py`, a build hook that runs on every build of the package, `uv run` and `uv build` included. Each
  refuses the build if a unit crosses a boundary: a rail imports no protocol, a protocol imports no rail, a pairing
  imports exactly one rail and one protocol, and any unit may import the core. Each refuses it too if a unit imports a
  package outside its short list (the core, and of any other library only the names that the unit lists), or names a
  network call, a clock, a timer, a read of the environment, a file read or write, or randomness.
- **The vectors.** `typescript/vectors.check.mjs` and `python/test_vectors.py` run every case of every file in
  `vectors/` that their package has a unit for, and fail unless every export of every unit has a case, every case's
  function is exported, and every rail has the names that all rails have. A refusal passes only when the error's `code`
  is the word the case names.
- **What a stranger sends.** The same two files give every function junk in every place of its good input: it answers,
  or refuses by a word. And they give every rail odd terms: what it builds says what was asked for.
- **The pages.** The example of each package's page runs, and prints what the page says. In Python that is part of the
  same file; in TypeScript it is `typescript/page.check.mjs`, which compiles the example too.

## The rules the code follows

- **One question per unit.** A rail unit says where H rides in a signed act on one rail; a protocol unit says where H
  and the link to the ATR ride in one protocol's messages; a pairing says how one protocol's payment carries one rail's
  signed act. Nothing else belongs in a unit.
- **Deterministic.** No unit reads a ledger, calls a service, reads a clock or the environment, waits, or holds a key.
- **The formats are the rail's and the protocol's own.** The one thing a unit adds is where H rides.
- **One word per refusal.** A function refuses an input by raising an error whose `code` is a fixed word, the same in
  both languages, and the vectors name it.
- **Both languages, one set of vectors.** A change to a unit changes both packages and the vectors in the same pull
  request.

## Commits and the Developer Certificate of Origin

Every commit is signed off under the [Developer Certificate of Origin 1.1](https://developercertificate.org). The
sign-off certifies that you wrote the change, or otherwise have the right to submit it under this project's license.
Add it with `git commit -s`, which appends:

```text
Signed-off-by: Your Name <you@example.com>
```

using the name and email of your git configuration. On every push to `main`, CI reads every commit in `main`'s history
and fails if a commit has no `Signed-off-by:` trailer, or if its message contains, anywhere and in any case, one of the
strings the commit-message step in `.github/workflows/ci.yml` lists: `co-authored-by`, `generated with` (so
"regenerated with" too) and a few product names. Name a human co-author in the pull request's description, not in a
`Co-authored-by:` trailer. The check runs after the merge and cannot hold a commit back, so check your messages and
sign off every commit before you open a pull request. To sign off commits you already made, run
`git rebase --signoff origin/main` and force-push your branch.

## Pull requests

- Keep a pull request to one change, with a title that says what it does.
- Describe what changed and how you checked it: the commands and what they printed.
- Update the documentation and the vectors in the same pull request as the code they describe.

## What CI checks

CI runs the commands under [Checking your change](#checking-your-change), on Python 3.12 and 3.14, and the vectors
again on the oldest Node.js the TypeScript package's engines allow, on every push to `main`, when dispatched by hand,
and from each publish workflow before it packs or builds. Its other steps check:

- **Commits:** every commit is signed off and names no agent, as above.
- **Node.js:** every job that runs a step fetches the Node.js `.node-version` names, checked against one SHA-256, in one
  step, byte for byte the same in every job, before its first other step that runs. The `floor` job also fetches the
  Node.js `.node-version-floor` names, in one step of its own checked against one SHA-256 that adds nothing to `PATH`;
  `engines.node` in `typescript/package.json` is `>=` that version. Every download in a workflow is
  `curl -fsSL --retry 5 --retry-all-errors -o "$RUNNER_TEMP/<file>" https://<address>`. No workflow uses `setup-node`,
  `continue-on-error`, `if:`, `container:`, `shell:` or a `PATH:` key, or writes `$GITHUB_ENV`, and only the Node.js and
  pnpm fetches write `$GITHUB_PATH`. Every workflow is written in YAML's plain block style.
- **The install policy:** `typescript/pnpm-workspace.yaml` sets the three settings above, and `pnpm config get` reads
  them before the install; it admits no other setting but the ones the step lists, each in its strict form, and
  `minimumReleaseAgeExclude` only exact `@integraledger/<name>@<x.y.z>` versions a lockfile installs. Every package in
  the lockfile comes from the registry by its integrity. Every `.npmrc` holds only comments,
  `registry=https://registry.npmjs.org/` and `engine-strict=true`. Git lists no `.pnpmfile.cjs` or `.pnpmfile.mjs`. No
  workflow sets pnpm's settings around the files.
- **One-way imports:** the TypeScript package depends on and names, of the `@integraledger` packages, only
  `@integraledger/lcp-core`, by an exact version from the registry; the Python package depends on only
  `integraledger-lcp-core` of the `integraledger` distributions, by an exact version, and names no source other than
  the index, except the core's repository at the tag of that version.

No workflow runs on `pull_request`, and no check is required before a merge, so CI reads a change once it is on
`main`.

## Releases

Both packages carry one version, and each release is the annotated tag `v<version>` on the commit on `main` that sets
it, made in this order:

1. A pull request sets the version in `typescript/package.json` and `python/pyproject.toml`, and adds the release's
   entry to [`typescript/CHANGELOG.md`](./typescript/CHANGELOG.md) and
   [`python/CHANGELOG.md`](./python/CHANGELOG.md).
2. It is merged to `main`.
3. A maintainer tags that commit with an annotated tag, `git tag -a v<version> -m v<version> <commit>`, and pushes the
   tag.
4. A maintainer dispatches the `publish` workflow, and the `publish-pypi` workflow, from the tag. The first job of each
   fails unless the run's ref is the annotated tag of the version its package names and the tag's commit is on `main`.
   CI then runs every check on that commit. Only then does `publish` pack the TypeScript package and stage it on npm,
   by trusted publishing, where a maintainer approves it, and `publish-pypi` build the Python distributions and publish
   them to PyPI by trusted publishing.

## Code of conduct

This project follows the [Contributor Covenant](./CODE_OF_CONDUCT.md).

## License

By contributing, you agree that your contributions are licensed under the [Apache License 2.0](./LICENSE).
