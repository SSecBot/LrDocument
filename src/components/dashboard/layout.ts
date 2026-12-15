/**
 * Genel bakış layout: a list of sections in order. A wide section spans the page; between two wide ones the
 * others form a "band" of two independent columns (left / right) where each column stacks without gaps.
 * On a narrow screen everything is one column in list order.
 */
export type Col = 'left' | 'right';
export interface Slot<Id extends string = string> {
  id: Id;
  col?: Col;
}
export type IsWide = (id: string) => boolean;

/** Where a dragged section is dropped: on a section (its top or bottom half) or the empty end of a column. */
export type Hit = { kind: 'item'; id: string; after: boolean } | { kind: 'zone'; col: Col; lastId: string };

export type Segment<S extends Slot> = { wide: S } | { left: S[]; right: S[] };

/** Every narrow section gets a column. Ones saved before columns existed alternate, as the old grid placed them. */
export function withCols<S extends Slot>(list: S[], isWide: IsWide): S[] {
  let n = 0;
  return list.map((s) => {
    if (isWide(s.id)) {
      n = 0;
      return s;
    }
    const col: Col = s.col ?? (n % 2 ? 'right' : 'left');
    n++;
    return s.col === col ? s : { ...s, col };
  });
}

export function segments<S extends Slot>(list: S[], isWide: IsWide): Segment<S>[] {
  const out: Segment<S>[] = [];
  for (const s of withCols(list, isWide)) {
    if (isWide(s.id)) {
      out.push({ wide: s });
      continue;
    }
    let band = out[out.length - 1];
    if (!band || 'wide' in band) out.push((band = { left: [], right: [] }));
    band[s.col === 'right' ? 'right' : 'left'].push(s);
  }
  return out;
}

/** The list after dropping `id` on `hit`; the same array when nothing changes. */
export function drop<S extends Slot>(list: S[], id: string, hit: Hit, isWide: IsWide): S[] {
  const full = withCols(list, isWide);
  const me = full.find((s) => s.id === id);
  if (!me) return list;
  const anchor = hit.kind === 'item' ? hit.id : hit.lastId;
  const after = hit.kind === 'item' ? hit.after : true;
  const target = full.find((s) => s.id === anchor);
  if (!target) return list;
  // A narrow section takes the column it lands in; a wide one has none.
  const col = isWide(id) ? me.col : hit.kind === 'zone' ? hit.col : isWide(anchor) ? me.col : target.col;
  const moved = col === me.col ? me : { ...me, col };
  const next = full.filter((s) => s.id !== id);
  const at = anchor === id ? full.indexOf(me) : next.findIndex((s) => s.id === anchor) + (after ? 1 : 0);
  next.splice(at, 0, moved);
  return key(next) === key(full) ? list : next;
}

export const key = (list: Slot[]) => list.map((s) => `${s.id}:${s.col ?? ''}`).join();

/** Keyboard / button moves: up and down within the section's own column (across bands at its ends). */
export function step<S extends Slot>(list: S[], id: string, dir: -1 | 1, isWide: IsWide): S[] {
  const full = withCols(list, isWide);
  const i = full.findIndex((s) => s.id === id);
  if (i < 0) return list;
  const me = full[i];
  // The next section in the same column, or a wide one (which ends the band).
  let j = i + dir;
  while (j >= 0 && j < full.length && !isWide(me.id) && !isWide(full[j].id) && full[j].col !== me.col) j += dir;
  if (j < 0 || j >= full.length) return list;
  return drop(full, id, { kind: 'item', id: full[j].id, after: dir > 0 }, isWide);
}

/** Left / right: to the other column, keeping its place in the list. */
export function toCol<S extends Slot>(list: S[], id: string, col: Col, isWide: IsWide): S[] {
  if (isWide(id)) return list;
  const full = withCols(list, isWide);
  const next = full.map((s) => (s.id === id ? { ...s, col } : s));
  return key(next) === key(full) ? list : next;
}

/** Can `step` move it? (Buttons are disabled otherwise.) */
export const canStep = <S extends Slot>(list: S[], id: string, dir: -1 | 1, isWide: IsWide) =>
  step(list, id, dir, isWide) !== list;
