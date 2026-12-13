/**
 * Çevrimdışı değişiklikleri birleştirme: a record edited on this device without a connection is
 * merged with the server's current version, so changes made meanwhile on other devices survive.
 *
 *   base   = the record as this device last got it from the server
 *   local  = the record after the offline edits
 *   server = the record on the server now
 */

type Row = Record<string, unknown>;

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** Only the fields changed offline are applied; fields changed on both sides are merged where possible. */
export function mergeRecord(base: Row, local: Row, server: Row): Row {
  const out: Row = { ...server };
  for (const k of new Set([...Object.keys(local), ...Object.keys(base)])) {
    if (same(local[k], base[k])) continue; // not touched offline: the server's value stays
    if (same(server[k], base[k]) || same(server[k], local[k])) {
      out[k] = local[k];
      continue;
    }
    // Changed here and elsewhere.
    const isText = k === 'content' && (local.kind === undefined || local.kind === 'text');
    if (isText && typeof base[k] === 'string' && typeof local[k] === 'string' && typeof server[k] === 'string') {
      out[k] = mergeText(base[k] as string, local[k] as string, server[k] as string);
    } else if (Array.isArray(local[k]) && Array.isArray(server[k]) && [...(local[k] as unknown[]), ...(server[k] as unknown[])].every((v) => typeof v === 'string')) {
      // Tags and similar lists: what either side added is kept, what this device removed is removed.
      const removed = new Set((Array.isArray(base[k]) ? (base[k] as string[]) : []).filter((v) => !(local[k] as string[]).includes(v)));
      out[k] = [...new Set([...(server[k] as string[]), ...(local[k] as string[])])].filter((v) => !removed.has(v));
    } else {
      out[k] = local[k]; // the most recent intent (this device's edit) wins for single values
    }
  }
  return out;
}

/** Index pairs of a longest common subsequence of lines, or null when the texts are too large. */
function matchLines(a: string[], b: string[]): Int32Array | null {
  // map[i] = index in b matched to a[i], or -1
  const map = new Int32Array(a.length).fill(-1);
  let lo = 0;
  while (lo < a.length && lo < b.length && a[lo] === b[lo]) map[lo] = lo++;
  let ha = a.length;
  let hb = b.length;
  while (ha > lo && hb > lo && a[ha - 1] === b[hb - 1]) map[--ha] = --hb;
  const n = ha - lo;
  const m = hb - lo;
  if (n === 0 || m === 0) return map;
  if (n * m > 4_000_000) return null;
  const dp = new Uint32Array((n + 1) * (m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      dp[i * (m + 1) + j] = a[lo + i] === b[lo + j] ? dp[(i + 1) * (m + 1) + j + 1] + 1 : Math.max(dp[(i + 1) * (m + 1) + j], dp[i * (m + 1) + j + 1]);
  for (let i = 0, j = 0; i < n && j < m; ) {
    if (a[lo + i] === b[lo + j]) {
      map[lo + i] = lo + j;
      i++;
      j++;
    } else if (dp[(i + 1) * (m + 1) + j] >= dp[i * (m + 1) + j + 1]) i++;
    else j++;
  }
  return map;
}

const eq = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * Three-way merge of a note's text by lines. Where only one side changed a passage, that change is
 * taken; where both changed the same passage, both versions are kept (the other device's first), so
 * nothing anybody wrote is lost.
 */
export function mergeText(base: string, local: string, server: string): string {
  if (local === server || server === base) return local;
  if (local === base) return server;
  const B = base.split('\n');
  const L = local.split('\n');
  const S = server.split('\n');
  const ml = matchLines(B, L);
  const ms = matchLines(B, S);
  if (!ml || !ms) return `${server}\n\n${local}`;
  const out: string[] = [];
  let bi = 0;
  let li = 0;
  let si = 0;
  for (;;) {
    // Next base line both sides still have: everything before it is one changed passage.
    let j = bi;
    while (j < B.length && (ml[j] < li || ms[j] < si)) j++;
    const lEnd = j < B.length ? ml[j] : L.length;
    const sEnd = j < B.length ? ms[j] : S.length;
    const b = B.slice(bi, j);
    const l = L.slice(li, lEnd);
    const s = S.slice(si, sEnd);
    if (eq(l, b)) out.push(...s);
    else if (eq(s, b) || eq(s, l)) out.push(...l);
    else if (l.length === b.length && s.length === b.length) {
      // Lines edited in place on both sides: line by line, both kept only where the same line changed.
      b.forEach((line, k) => out.push(...(l[k] === line ? [s[k]] : s[k] === line || s[k] === l[k] ? [l[k]] : [s[k], l[k]])));
    } else out.push(...s, ...l);
    if (j >= B.length) break;
    out.push(B[j]);
    bi = j + 1;
    li = lEnd + 1;
    si = sEnd + 1;
  }
  return out.join('\n');
}
