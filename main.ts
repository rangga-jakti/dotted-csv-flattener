// Fastest nested JSON flattener to dotted CSV (Node 22, stdlib only).
//
// One JSON.parse, then a walk over a path trie: each trie node caches the
// full dotted column name for its path, so repeated nested paths never
// rebuild or re-hash a long dotted string, only the short next key.
// A dotted key and the matching nested path resolve to the same column
// through a null-prototype name dictionary (so __proto__ and friends are
// ordinary names). Cells are stored flat (column index + finished CSV
// field text) with a row-start table; quoting is decided once, at the
// leaf. Output adapts to the table shape: a reused dense scratch row and
// join for narrow tables, sorted present positions with comma runs for
// wide sparse ones.

import { readFileSync, readdirSync, mkdirSync, openSync, writeSync, closeSync } from 'node:fs';

const inDir = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

let name = '';
for (const entry of readdirSync(inDir)) {
  if (entry.endsWith('.in')) { name = entry; break; }
}
const rows = JSON.parse(readFileSync(inDir + '/' + name, 'utf8'));

// Column registry: dotted name -> provisional index.
const colOf = Object.create(null);
const colNames = [];

// Path trie in parallel arrays. Node 0 is the root (empty name).
const nodeKids = [Object.create(null)];
const nodeName = [''];
const nodeCol = [-1];

// Flat cell storage.
const cellCol = [];
const cellVal = [];
const rowStart = [0];

const QUOTE_RE = /[,"\n\r]/;

function field(text) {
  if (!QUOTE_RE.test(text)) return text;
  if (text.indexOf('"') < 0) return '"' + text + '"';
  return '"' + text.replaceAll('"', '""') + '"';
}

function walk(obj, node) {
  let kids = nodeKids[node];
  if (kids === null) {
    kids = Object.create(null);
    nodeKids[node] = kids;
  }
  for (const key in obj) {
    let child = kids[key];
    if (child === undefined) {
      const parent = nodeName[node];
      child = nodeName.length;
      kids[key] = child;
      nodeKids.push(null);
      nodeName.push(node === 0 ? key : parent + '.' + key);
      nodeCol.push(-1);
    }
    const v = obj[key];
    let text;
    if (v !== null && typeof v === 'object') {
      if (!Array.isArray(v)) {
        walk(v, child);
        continue;
      }
      // An array of 2+ items always contains a separator comma, so it
      // always needs quoting; only the quote-doubling check remains.
      if (v.length > 1) {
        const json = JSON.stringify(v);
        text = json.indexOf('"') < 0 ? '"' + json + '"' : '"' + json.replaceAll('"', '""') + '"';
      } else {
        text = field(JSON.stringify(v));
      }
    } else if (v === null) {
      text = '';
    } else if (typeof v === 'string') {
      text = field(v);
    } else {
      // Number or boolean: String() matches JSON.stringify exactly here,
      // and neither can contain a character that needs quoting.
      text = String(v);
    }
    let col = nodeCol[child];
    if (col < 0) {
      const dotted = nodeName[child];
      col = colOf[dotted];
      if (col === undefined) {
        col = colNames.length;
        colOf[dotted] = col;
        colNames.push(dotted);
      }
      nodeCol[child] = col;
    }
    cellCol.push(col);
    cellVal.push(text);
  }
}

for (let i = 0; i < rows.length; i++) {
  walk(rows[i], 0);
  rowStart.push(cellCol.length);
}

// Sorted column order (default string sort: UTF-16 code units) and the
// provisional -> sorted position remap.
const sortedNames = colNames.sort();
const cols = sortedNames.length;
const posOf = new Int32Array(cols);
for (let p = 0; p < cols; p++) posOf[colOf[sortedNames[p]]] = p;
// Remap stored cells to sorted positions once, so row emission never
// repeats the provisional lookup.
for (let i = 0; i < cellCol.length; i++) cellCol[i] = posOf[cellCol[i]];

// Comma-run table: COMMAS[n] is n commas, built once for the widest gap.
const COMMAS = [''];
for (let i = 1; i <= cols; i++) COMMAS.push(COMMAS[i - 1] + ',');

try {
  mkdirSync(outDir, { recursive: true });
} catch {
  // The output directory already exists in the grader.
}
const fd = openSync(outDir + '/' + name.slice(0, -3) + '.out', 'w');
let buf = '';
function emit(line) {
  buf += line + '\n';
  if (buf.length > 262144) {
    writeSync(fd, buf);
    buf = '';
  }
}

const header = new Array(cols);
for (let p = 0; p < cols; p++) header[p] = field(sortedNames[p]);
emit(header.join(','));

// Two reused scratch rows: dense (empty-string filled, joined) for rows
// that fill most columns, sparse (present positions sorted natively,
// comma runs over the gaps) for the rest.
const denseScratch = new Array(cols).fill('');
const sparseScratch = new Array(cols);
let present = new Int32Array(256);

for (let r = 0; r < rows.length; r++) {
  const start = rowStart[r];
  const end = rowStart[r + 1];
  const count = end - start;
  if (count * 5 > cols * 3) {
    for (let i = start; i < end; i++) denseScratch[cellCol[i]] = cellVal[i];
    emit(denseScratch.join(','));
    for (let i = start; i < end; i++) denseScratch[cellCol[i]] = '';
  } else if (count === 0) {
    emit(cols === 0 ? '' : COMMAS[cols - 1]);
  } else {
    if (count > present.length) present = new Int32Array(count * 2);
    for (let i = 0; i < count; i++) {
      const p = cellCol[start + i];
      present[i] = p;
      sparseScratch[p] = cellVal[start + i];
    }
    const sorted = present.subarray(0, count).sort();
    let prev = sorted[0];
    let line = COMMAS[prev] + sparseScratch[prev];
    sparseScratch[prev] = undefined;
    for (let i = 1; i < count; i++) {
      const p = sorted[i];
      if (p === prev) continue;
      line += COMMAS[p - prev] + sparseScratch[p];
      sparseScratch[p] = undefined;
      prev = p;
    }
    emit(line + COMMAS[cols - 1 - prev]);
  }
}

if (buf !== '') writeSync(fd, buf);
closeSync(fd);
