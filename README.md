# Dotted CSV Flattener

[![make.fun](https://make.fun/badge/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce.svg)](https://make.fun/bounty/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce)
[![rank](https://make.fun/badge/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce/rangga-jakti/dotted-csv-flattener/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce/leaderboard)
[![reward](https://make.fun/badge/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce/rangga-jakti/dotted-csv-flattener/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce)

Flattens a JSON array of objects into one dotted-column CSV table in pure
Node.js 22, built for least CPU time. One `JSON.parse`, then a walk over
a path trie: each trie node caches the full dotted column name for its
path, so repeated nested paths only hash the short next key, never a
rebuilt dotted string. A dotted key and the matching nested path resolve
to the same column through a null-prototype name dictionary, so keys
like `__proto__` and `constructor` stay ordinary names. Cells are stored
flat with a row-start table and quoting is decided once at the leaf:
arrays keep their compact `JSON.stringify` text, null and missing fields
are empty cells, and a field is quoted exactly when it holds a comma, a
quote, a line feed, or a carriage return. Columns sort in JavaScript's
default UTF-16 string order. Output adapts per row: a reused dense
scratch row with `join` for rows that fill most columns, sorted present
positions with comma runs for sparse rows, flushed to disk in chunks.

## Run

The grader mounts one case at `/input/<id>.in`; the program writes the
CSV table to `/output/<id>.out`, every line ending with one LF.
Locally, `MAKEFUN_INPUT_DIR` and `MAKEFUN_OUTPUT_DIR` override those
folders:

```sh
node main.ts
```
