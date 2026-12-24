# Security policy

## Reporting a vulnerability

Report a vulnerability privately, through GitHub's
[private vulnerability reporting](https://github.com/IntegraLedger/lcp/security/advisories/new) on this repository. Do
not open a public issue or pull request for it.

Include:

- the package, `@integraledger/lcp` or `integraledger-lcp`, its version, and the entry point or module involved;
- the smallest input that shows the problem, and what the package returned;
- what the problem allows, and under which conditions.

The maintainers acknowledge the report in the advisory, work on a fix with you there, and publish the advisory with
the fixed release. Credit is given to the reporter unless you ask otherwise.

## Supported versions

Security fixes are released for the latest published version of each package.

## What counts

The packages' one job is the place of H, and of the link to the ATR, in a rail's signed act and in a protocol's
messages. A vulnerability is anything that breaks it:

- a function that builds what the buyer signs, or places H in a message, giving a result that does not carry the H it
  was given, or carries it somewhere other than the place the unit names;
- a function that reads H, a link, a signer or a named account back giving one that the bytes or the message do not
  hold;
- a read that accepts a message whose places disagree, or one that says `proved` of an act that its signer's own key did not
  sign;
- two different byte forms accepted for one signed act, or one header value read two ways. On Cardano the ledger itself
  takes several forms of a transaction's signatures, and the act's `id` is what names it;
- a crafted input that makes a function use unbounded memory or time, or fail other than by the refusal the vectors
  name.

## What does not

By design, the packages do not read a ledger, do not check amount, payee, asset or timing against the ATR's content,
and hold no key. A report that relies on one of these is not a vulnerability in this repository.

## Bugs that are not vulnerabilities

Open a [public issue](https://github.com/IntegraLedger/lcp/issues).
