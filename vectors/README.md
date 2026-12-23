# Vectors

Cases for every exported function and constant of each rail, protocol and pairing, independent of any language. There is one
file for each entry point, at the path that the entry point has. Every language's package is checked against these files.

A file has `about`, what it covers; `basis`, where its expected values come from; and `cases`. A case has:

| Member | What it is |
|---|---|
| `name` | What it shows |
| `function` | The export, by its name in TypeScript. A constant has no input |
| `input` | The arguments, in their order |
| `output` | What the function gives |
| `refusal` | In the place of `output`: the word on the error, as its `code` |

What JSON has no form for is written as an object of one member: bytes as `{ "bytes": "<lowercase hex>" }`, and a whole
number that JSON may not hold exactly as `{ "whole": "<decimal>" }`.

The words of refusals are listed in [`typescript/src/shared/refusal.ts`](../typescript/src/shared/refusal.ts). A refusal of
[lcp-core](https://github.com/IntegraLedger/lcp-core)'s own carries that package's word, such as `wrong-length`.
