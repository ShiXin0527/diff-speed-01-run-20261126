// A faster drop-in for makefun-diff 1.0.0, written from its header rule.
//
// The reference walks Myers's search with one heap object per (d, k) step and
// a linked list of components per path, and compares lines as strings. This
// module does the same search, with the same tie-break, but on integer line
// ids and flat typed arrays:
//
//   - every distinct line is interned once, so a snake step is one integer
//     compare instead of a string compare;
//   - the search keeps only one integer per diagonal per depth (the furthest
//     old-line count reached), in one Int32Array per depth, instead of a
//     path object per step;
//   - the edit script is rebuilt from those arrays alone: at depth d the
//     step the search took is the candidate (deletion from k-1 or insertion
//     from k+1) whose furthest point is further into the old text, the
//     deletion on a tie, exactly as the reference chooses it, and the snake
//     after the step runs from that candidate's point to the current point.
//
// The patch is then built from the runs by the same rule the reference uses:
// up to 3 kept lines around each change run, runs at most 6 kept lines apart
// sharing a hunk, deletions before insertions, "%" after a line with no
// trailing newline.

const KEEP = '=';
const DELETE = '-';
const INSERT = '+';
const CONTEXT = 3;
const FORMAT = 'makefun-diff/1';

/**
 * The text's lines as integer ids. `intern` maps a line's text to a pair
 * [idWithNewline, idWithoutNewline]: a line keeps its "\n" except the last
 * one when the text does not end in one, as the reference cuts it, so the
 * two forms of one text are different lines. `texts` keeps the line text
 * behind each id for the patch output.
 */
function tokenize(text, intern, texts) {
  const parts = text.split('\n');
  const last = parts.length - 1;
  const ids = new Int32Array(parts.length);
  let n = 0;
  for (let i = 0; i < last; i++) {
    const part = parts[i];
    let pair = intern.get(part);
    if (pair === undefined) {
      pair = [-1, -1];
      intern.set(part, pair);
    }
    let id = pair[0];
    if (id < 0) {
      id = texts.length;
      pair[0] = id;
      texts.push(part + '\n');
    }
    ids[n++] = id;
  }
  if (parts[last] !== '') {
    const part = parts[last];
    let pair = intern.get(part);
    if (pair === undefined) {
      pair = [-1, -1];
      intern.set(part, pair);
    }
    let id = pair[1];
    if (id < 0) {
      id = texts.length;
      pair[1] = id;
      texts.push(part);
    }
    ids[n++] = id;
  }
  return ids.subarray(0, n);
}

/**
 * The edit runs of the trimmed middle (a0..a1 of `a` into b0..b1 of `b`),
 * as [{ kind, count }] in order, by the reference's Myers rule.
 */
function editRuns(a, a0, a1, b, b0, b1) {
  const N = a1 - a0;
  const M = b1 - b0;
  if (N === 0 && M === 0) return [];
  // Vs[d] is the furthest old-line count per diagonal k of depth d, indexed
  // by k + d; -1 where no path reaches that diagonal. A read past either end
  // of a depth's array is undefined, which fails the checks below, so the
  // diagonals outside the previous depth need no guard of their own.
  const Vs = [];
  let v = new Int32Array(1);
  // Depth 0: the snake from the first lines.
  let x = 0;
  while (x < N && x < M && a[a0 + x] === b[b0 + x]) x++;
  v[0] = x;
  Vs.push(v);
  if (x === N && x === M) return [{ kind: KEEP, count: x }];
  let D = -1;
  for (let d = 1; d <= N + M; d++) {
    const prev = Vs[d - 1];
    const cur = new Int32Array(2 * d + 1);
    cur.fill(-1);
    let done = false;
    // j indexes cur by k + d, so k = j - d; the deletion reads prev[j - 2]
    // (diagonal k - 1 of depth d - 1) and the insertion reads prev[j].
    for (let j = 0; j <= 2 * d; j += 2) {
      const k = j - d;
      // Deletion from k - 1: one old line past its furthest point.
      const pvDel = prev[j - 2];
      const delX = pvDel >= 0 && pvDel < N ? pvDel + 1 : -1;
      // Insertion from k + 1: the same old point, one new line past it.
      const pvIns = prev[j];
      const insX = pvIns >= 0 && pvIns - (k + 1) < M ? pvIns : -1;
      if (delX < 0 && insX < 0) continue;
      // The deletion when both reach the same point into the old text.
      let xx = delX >= insX ? delX : insX;
      let y = xx - k;
      while (xx < N && y < M && a[a0 + xx] === b[b0 + y]) {
        xx++;
        y++;
      }
      cur[j] = xx;
      if (xx === N && y === M) {
        D = d;
        done = true;
        break;
      }
    }
    Vs.push(cur);
    if (done) break;
  }
  if (D < 0) throw new Error('makefun-diff: the search ended without reaching both ends');

  // Rebuild the script from the stored furthest points, depth by depth,
  // collecting runs from the end. Each step's snake is the kept lines
  // between its candidate point and the current point.
  const rev = [];
  const pushRev = (kind, count) => {
    if (count <= 0) return;
    const last = rev[rev.length - 1];
    if (last !== undefined && last.kind === kind) last.count += count;
    else rev.push({ kind, count });
  };
  let cx = N;
  let cy = M;
  for (let d = D; d >= 1; d--) {
    const prev = Vs[d - 1];
    const k = cx - cy;
    const pvDel = prev[k - 1 + (d - 1)];
    const delX = pvDel >= 0 && pvDel < N ? pvDel + 1 : -1;
    const pvIns = prev[k + 1 + (d - 1)];
    const insX = pvIns >= 0 && pvIns - (k + 1) < M ? pvIns : -1;
    if (delX >= insX) {
      // A deletion: the snake ran from (delX, delX - k) to (cx, cy).
      pushRev(KEEP, cx - delX);
      pushRev(DELETE, 1);
      cx = delX - 1;
      cy = delX - k;
    } else {
      // An insertion: the snake ran from (insX, insX - k) to (cx, cy).
      pushRev(KEEP, cx - insX);
      pushRev(INSERT, 1);
      cx = insX;
      cy = insX - k - 1;
    }
  }
  // Depth 0's snake: the kept lines from the first lines to (cx, cy).
  pushRev(KEEP, cx);
  rev.reverse();
  return rev;
}

/** A line as the patch writes it, from the interned line text. */
function written(op, line) {
  return line.endsWith('\n') ? `${op}${line}` : `${op}${line}\n%\n`;
}

/** makefun-diff 1.0.0's answer for one case's input. */
export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  const intern = new Map();
  const texts = [];
  const a = tokenize(input.old, intern, texts);
  const b = tokenize(input.new, intern, texts);
  const n = a.length;
  const m = b.length;
  // The common prefix, then the common suffix of what is left.
  let prefix = 0;
  while (prefix < n && prefix < m && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && a[n - 1 - suffix] === b[m - 1 - suffix]) suffix++;
  const runs = [];
  if (prefix > 0) runs.push({ kind: KEEP, count: prefix });
  runs.push(...editRuns(a, prefix, n - suffix, b, prefix, m - suffix));
  if (suffix > 0) runs.push({ kind: KEEP, count: suffix });

  // The change runs: each a stretch of deletions and insertions between two
  // kept lines, at old line o and new line p.
  const changes = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  for (const r of runs) {
    if (r.kind === KEEP) {
      o += r.count;
      p += r.count;
      continue;
    }
    let c = changes[changes.length - 1];
    if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== p) {
      c = { o, p, dels: 0, ins: 0 };
      changes.push(c);
    }
    if (r.kind === DELETE) {
      c.dels += r.count;
      o += r.count;
      deleted += r.count;
    } else {
      c.ins += r.count;
      p += r.count;
      inserted += r.count;
    }
  }

  // The hunks: change runs at most 2 * CONTEXT kept lines apart share one.
  const hunks = [];
  for (const c of changes) {
    const h = hunks[hunks.length - 1];
    const prev = h !== undefined ? h[h.length - 1] : undefined;
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 2 * CONTEXT) h.push(c);
    else hunks.push([c]);
  }
  const out = [`${FORMAT} old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (const h of hunks) {
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = Math.max(0, first.o - CONTEXT);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(CONTEXT, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (const c of h) {
      for (; at < c.o; at++) out.push(written(KEEP, texts[a[at]]));
      for (let i = 0; i < c.dels; i++) out.push(written(DELETE, texts[a[c.o + i]]));
      for (let i = 0; i < c.ins; i++) out.push(written(INSERT, texts[b[c.p + i]]));
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) out.push(written(KEEP, texts[a[at]]));
  }
  return out.join('');
}
