// Fastest Log Secret Redactor — exact three-pass semantics, optimized.
// Pass order is the spec's: keys, then emails on the result, then cards.
// The text is handled as latin1 so every byte round-trips exactly; all
// pattern characters are ASCII, and bytes >= 0x80 are non-word characters
// for \b just like the non-ASCII characters they encode in UTF-8.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

// Character classes for the email pass, indexed by byte value.
const LOCAL = new Uint8Array(256); // [A-Za-z0-9._%+-]
const DOMAIN = new Uint8Array(256); // [A-Za-z0-9.-]
const LETTER = new Uint8Array(256); // [A-Za-z]
for (let c = 0; c < 256; c++) {
  const letter = (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
  const digit = c >= 48 && c <= 57;
  if (letter || digit || c === 46 || c === 95 || c === 37 || c === 43 || c === 45) LOCAL[c] = 1;
  if (letter || digit || c === 46 || c === 45) DOMAIN[c] = 1;
  if (letter) LETTER[c] = 1;
}

// Equivalent to s.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
// '[EMAIL]') but driven by '@' positions instead of trying every offset
// (the regex backtracks over every long word-like run and dominates the
// naive runtime). For each '@', the leftmost match using it starts at the
// beginning of the local-class run before it (bounded by the end of the
// previous match, where the regex search resumes), and the greedy domain
// backtracks to the rightmost dot that is followed by two letters; the
// TLD then takes every consecutive letter.
function redactEmails(s) {
  const n = s.length;
  let out = '';
  let last = 0; // copied up to here
  let resume = 0; // regex search resumes here (end of previous match)
  let search = 0;
  let found = false;
  for (;;) {
    const at = s.indexOf('@', search);
    if (at < 0) break;
    let ls = at;
    while (ls > resume && LOCAL[s.charCodeAt(ls - 1)]) ls--;
    if (ls === at) { search = at + 1; continue; }
    let de = at + 1;
    while (de < n && DOMAIN[s.charCodeAt(de)]) de++;
    let p = -1;
    for (let i = Math.min(de - 3, n - 3); i > at + 1; i--) {
      if (s.charCodeAt(i) === 46 && LETTER[s.charCodeAt(i + 1)] && LETTER[s.charCodeAt(i + 2)]) { p = i; break; }
    }
    if (p < 0) { search = at + 1; continue; }
    let te = p + 1;
    while (te < n && LETTER[s.charCodeAt(te)]) te++;
    out += s.slice(last, ls) + '[EMAIL]';
    last = te;
    resume = te;
    search = te;
    found = true;
  }
  return found ? out + s.slice(last) : s;
}

function redact(buf) {
  let s = buf.toString('latin1');
  // (1) API tokens: /(sk|pk|mfk)_[A-Za-z0-9_-]{12,}/g — alternation of
  // literals and [\w-] (== [A-Za-z0-9_-]) measure fastest in V8.
  s = s.replace(/sk_[\w-]{12,}|pk_[\w-]{12,}|mfk_[\w-]{12,}/g, '[KEY]');
  // (2) Emails, on the text with keys already replaced.
  s = redactEmails(s);
  // (3) Cards: /\b(?:\d{4}[- ]?){3}\d{4}\b/g — unrolled \d\d\d\d groups
  // measure faster than \d{4} in V8's regex engine.
  s = s.replace(/\b\d\d\d\d[- ]?\d\d\d\d[- ]?\d\d\d\d[- ]?\d\d\d\d\b/g, '[CARD]');
  return Buffer.from(s, 'latin1');
}

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
for (const name of readdirSync(inDir)) {
  if (!name.endsWith('.in')) continue;
  writeFileSync(outDir + '/' + name.slice(0, -3) + '.out', redact(readFileSync(inDir + '/' + name)));
}
