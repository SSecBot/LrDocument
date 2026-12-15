import assert from 'node:assert/strict';
import { canStep, drop, segments, step, toCol, withCols, type Slot } from '../src/components/dashboard/layout';

const wide = (id: string) => id === 'W';
const ids = (l: Slot[]) => l.map((s) => `${s.id}${s.col ? s.col[0] : ''}`).join(' ');

// Old layouts (no columns) alternate like the old grid.
const old: Slot[] = [{ id: 'W' }, { id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];
assert.equal(ids(withCols(old, wide)), 'W al br cl dr');
const seg = segments(old, wide);
assert.equal(seg.length, 2);
assert.ok('left' in seg[1] && ids(seg[1].left) === 'al cl' && ids(seg[1].right) === 'br dr');

// The screenshot case: put "d" (right) under "b" in the right column... and "c" from left under "b".
let l = withCols(old, wide);
l = drop(l, 'c', { kind: 'item', id: 'b', after: true }, wide);
assert.equal(ids(l), 'W al br cr dr');
// Empty end of the left column.
l = drop(l, 'd', { kind: 'zone', col: 'left', lastId: 'd' }, wide);
assert.equal(ids(l), 'W al br cr dl');
const s2 = segments(l, wide)[1];
assert.ok('left' in s2 && ids(s2.left) === 'al dl' && ids(s2.right) === 'br cr');

// No change keeps the same array (no save).
assert.equal(drop(l, 'a', { kind: 'item', id: 'a', after: false }, wide), l);
assert.equal(toCol(l, 'a', 'left', wide), l);

// Up / down stay in the column; at the top a narrow section passes the wide one.
assert.equal(ids(step(l, 'd', -1, wide)), 'W dl al br cr');
assert.equal(ids(step(l, 'c', -1, wide)), 'W al cr br dl');
assert.equal(ids(step(step(l, 'a', -1, wide), 'a', -1, wide)), 'al W br cr dl');
assert.equal(canStep(l, 'd', 1, wide), false);
assert.equal(canStep(l, 'W', -1, wide), false);
// Left / right.
assert.equal(ids(toCol(l, 'a', 'right', wide)), 'W ar br cr dl');
assert.equal(toCol(l, 'W', 'right', wide), l);
console.log('dashboard layout: ok');
