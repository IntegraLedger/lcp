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

You need Node.js `26.15.0` (see `.node-version`), pnpm `12.11.2`, and [uv](https://docs.astral.sh/uv/) with Python
3.12 or later.

```sh
git clone https://github.com/IntegraLedger/lcp.git
cd lcp/typescript
pnpm install --frozen-lockfile
```

The workspace, `typescript/`, installs with `minimumReleaseAge: 1440` (no package version younger than a day),
`trustPolicy: no-downgrade` and `strictDepBuilds: true`. `minimumReleaseAgeExclude` names one exact version, that of the
`@integraledger/lcp-core` that this package depends on, so that a release of it can be taken the day it is published.
Every dependency of both packages is pinned to an exact version, and `python/uv.lock` holds the whole set for Python. The
ledgers' libraries, which whoever installs the TypeScript package brings, are its optional peer dependencies.

## Checking your change

Run these before you open a pull request:

```sh
cd typescript
pnpm run test
cd ../python
uv run --locked python boundaries.py
uv run --locked --with mypy==2.5.0 mypy --strict src
uv run --locked --python 3.12 python -W error -m unittest test_vectors
uv run --locked --python 3.15 python -W error -m unittest test_vectors
```

`pnpm run test` builds the package, and then holds it to its boundaries, the linter, the form, the vectors and the
example of its page.

- **The boundary check** is `typescript/boundaries.mjs` and `python/boundaries.py`. Each fails if a unit crosses a
  boundary: a rail imports no protocol, a protocol imports no rail, a pairing imports exactly one rail and one protocol,
  and any unit may import the core. Each fails too if a unit imports a package outside its short list (the core, and of
  any other library only the names that the unit lists), or names a network call, a clock, a timer, a read of the
  environment, a file read or write, or randomness.
- **The vectors.** `typescript/vectors.check.mjs` and `python/test_vectors.py` run every case of every file in
  `vectors/` that their package has a unit for, and fail unless every export of every unit has a case, every case's
  function is exported, and every rail has the names that all rails have. A refusal passes only when the error's `code`
  is the word the case names.
- **What a stranger sends.** The same two files give every function junk in every place of its good input: it answers,
  or refuses by a word. And they give every rail odd terms: what it builds says what was asked for.
- **The pages.** The example of each package's page runs, and prints what the page says. In Python that is part of the
  same file; in TypeScript it is `typescript/page.check.mjs`, which compiles the example too.

One more check runs in CI, and here if you have the four programs: every case of the vectors in Chrome, in Firefox, in
WebKit and in workerd, the runtime of Cloudflare Workers.

```sh
cd typescript
CHROME=… FIREFOX=… WEBKIT=… WORKERD=… node runtimes.mjs
```

`node breaks.mjs`, in `typescript/`, takes each refusal out of the source in turn, and says which of them no case
notices. It is for whoever changes what a unit refuses, and is no part of CI.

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

using the name and email of your git configuration. On every pull request and every push to `main`, CI reads every
commit in the history of the commit that it checks, and fails if a commit has no `Signed-off-by:` trailer, or if its
message contains, anywhere and in any case, one of the strings the commit-message step in `.github/workflows/ci.yml`
lists: `co-authored-by`, `generated with` (so "regenerated with" too) and a few product names. Name a human co-author
in the pull request's description, not in a `Co-authored-by:` trailer. Check your messages and sign off every commit
before you open a pull request. To sign off commits you already made, run `git rebase --signoff origin/main` and
force-push your branch.

## Pull requests

- Keep a pull request to one change, with a title that says what it does.
- Describe what changed and how you checked it: the commands and what they printed.
- Update the documentation and the vectors in the same pull request as the code they describe.

## For maintainers

### What CI checks

CI runs the commands under [Checking your change](#checking-your-change) and the rest of `.github/workflows/ci.yml`, on
every pull request, on every push to `main` and before every release. What each step is for stands at the step. It packs
the npm tarball, the wheel and the sdist, and runs the tests against them: the cases in the four runtimes and on the
oldest Node.js against the tarball, and the Python tests against the wheel.

A pull request is merged by a rebase, which keeps each commit's message as it was checked. A squash or a merge commit
has a message that GitHub writes, without a sign-off, and CI would fail on `main` from then on.

### Releases

Each release is the annotated tag `v<version>` on the commit on `main` that sets that version in both
`typescript/package.json` and `python/pyproject.toml`, made in this order:

1. A pull request sets the version in both manifests, and adds the release's entry to
   [`typescript/CHANGELOG.md`](./typescript/CHANGELOG.md) and [`python/CHANGELOG.md`](./python/CHANGELOG.md).
2. It is merged to `main`.
3. Each tool that a workflow names by its version or its address (Node.js, pnpm, uv, mypy, the browsers and workerd) is
   held to its published advisories. Dependabot tells of the actions alone.
4. Once CI has passed on that commit, a maintainer tags it with an annotated tag (`git tag -a v<version> -m v<version>
   <commit>`) and pushes the tag.
5. A maintainer dispatches the `release` workflow from the tag. Its first job fails unless the run's ref is the
   annotated tag of the version that both manifests name and the tag's commit is on `main`. CI then runs every check
   on that commit. Only then are the files that CI packed and tested published, and no others: the tarball is staged
   on npm, where a maintainer approves it, and then the sdist and the wheel are published to PyPI. Both are published
   by trusted publishing, with no token: the one in the environment `npm`, the other in the environment `pypi`.

## Code of conduct

This project follows the [Contributor Covenant](./CODE_OF_CONDUCT.md).

## License

By contributing, you agree that your contributions are licensed under the [Apache License 2.0](./LICENSE).
