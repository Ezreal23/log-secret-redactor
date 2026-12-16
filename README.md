[![make.fun · u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f](https://make.fun/badge/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f.svg)](https://make.fun/bounty/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f)
[![rank](https://make.fun/badge/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f/Ezreal23/log-secret-redactor/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f)
[![reward](https://make.fun/badge/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f/Ezreal23/log-secret-redactor/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f)

# Fastest Log Secret Redactor

Reads the log from `/input/<id>.in` (or `$MAKEFUN_INPUT_DIR`), writes the
sanitized log to `/output/<id>.out` (or `$MAKEFUN_OUTPUT_DIR`), replacing in
exact order: API tokens `/(sk|pk|mfk)_[A-Za-z0-9_-]{12,}/g` → `[KEY]`, then
emails `/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g` → `[EMAIL]`, then
cards `/\b(?:\d{4}[- ]?){3}\d{4}\b/g` → `[CARD]`. Every other byte is left
untouched.

## Approach

Profiling the naive three-`replace` version on the 1.8 MB practice log showed
the email regex taking ~70 ms of ~78 ms total: it tries a match at every
offset and backtracks over every long word-like run. So:

- **Bytes, not text.** The input is decoded as latin1, so every byte
  round-trips exactly. All pattern characters are ASCII, and bytes ≥ 0x80 are
  non-word characters for `\b`, exactly like the non-ASCII UTF-8 characters
  they encode.
- **Keys:** one regex, written as an alternation of literals with `[\w-]`
  (== `[A-Za-z0-9_-]`), which measured fastest in V8.
- **Emails:** a hand-written scanner driven by `@` positions. For each `@`
  the leftmost match using it starts at the beginning of the local-class run
  before it (bounded by the previous match's end, where the regex search
  resumes); the greedy domain backtracks to the rightmost dot followed by two
  letters, and the TLD takes every consecutive letter. This reproduces the
  regex's leftmost/greedy semantics without trying every offset.
- **Cards:** one regex with unrolled `\d\d\d\d` groups, which measured faster
  than `\d{4}` in V8's regex engine. A hand-written card scanner and a
  candidate-`exec` parser were both slower and were dropped.

## Benchmarks

Practice log (1,821,294 bytes), in-process, mean of 50 runs, Node 24:

| version | time |
|---|---|
| naive 3 regex replaces (UTF-8) | ~93 ms |
| naive 3 regex replaces (latin1) | ~77 ms |
| this entry | ~12 ms |

Verified byte-for-byte against all four public examples (including the
practice log) and against the naive reference on 6,000 randomized/adversarial
cases (token soup and character soup with keys, emails, cards, boundaries,
CRLF, and non-ASCII). Output is deterministic across repeated runs.

## Run

```sh
node main.ts   # reads $MAKEFUN_INPUT_DIR or /input, writes $MAKEFUN_OUTPUT_DIR or /output
```

`main.ts` is the entry file make.fun's Node 22 runtime runs; it imports
`main.mjs`, where the implementation lives. No dependencies, no network.
