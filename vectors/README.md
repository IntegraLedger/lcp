# Vectors

Language-independent cases for every exported function and constant of each rail, protocol and pairing in this
package. Each `.json` file is one JSON object with `about`, `basis`, `format` and `cases`; `format` states the case
format and its conventions in full, and is the same text in every file. Every language's package is checked against
these same files.

A case that expects a refusal names it by one fixed word. Every language's package puts that word on the error it
raises, as the error's `code`. The words are listed in `format`.
