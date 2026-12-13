// Çevrimdışı birleştirme ve not işaretleri için kısa kontrol: npx tsx scripts/test-offline-merge.ts
import assert from 'node:assert';
import { mergeRecord, mergeText } from '../src/lib/offlineMerge';
import { renderMarks } from '../src/lib/noteMarks';

// Different paragraphs changed on two devices: both changes kept.
assert.equal(mergeText('a\nb\nc', 'a2\nb\nc', 'a\nb\nc2'), 'a2\nb\nc2');
// Only one side changed.
assert.equal(mergeText('a\nb', 'a\nb\nyeni', 'a\nb'), 'a\nb\nyeni');
assert.equal(mergeText('a\nb', 'a\nb', 'x\nb'), 'x\nb');
// Same line changed differently: both versions kept, the other device's first.
assert.equal(mergeText('a\nb', 'a\nYEREL', 'a\nSUNUCU'), 'a\nSUNUCU\nYEREL');
// Both appended at the end.
assert.equal(mergeText('a', 'a\nl', 'a\ns'), 'a\ns\nl');
// Adjacent edits on both sides count as one passage: both versions kept.
assert.equal(mergeText('a\nb\nc', 'a\nc', 'a\nb\nC'), 'a\nb\nC\nc');

// Records: only fields changed offline win; text merged; tags combined.
const base = { id: '1', title: 'T', content: 'a\nb', tags: ['x'], isPinned: false, kind: 'text' };
const local = { ...base, content: 'a2\nb', tags: ['x', 'yerel'] };
const server = { ...base, title: 'Başka cihaz', content: 'a\nb2', tags: ['x', 'sunucu'], isPinned: true };
assert.deepEqual(mergeRecord(base, local, server), { id: '1', title: 'Başka cihaz', content: 'a2\nb2', tags: ['x', 'sunucu', 'yerel'], isPinned: true, kind: 'text' });
// Table notes (JSON content) are never line-merged.
const tb = { content: '{"a":1}', kind: 'table' };
assert.equal(mergeRecord(tb, { ...tb, content: '{"a":2}' }, { ...tb, content: '{"a":3}' }).content, '{"a":2}');
// A tag removed offline stays removed.
assert.deepEqual(mergeRecord({ tags: ['x', 'y'] }, { tags: ['x'] }, { tags: ['x', 'y', 'z'] }).tags, ['x', 'z']);

assert.equal(renderMarks('==yeşil:iyi== [uyarı]{kırmızı} ~~eski~~ a == b'), '<mark class="nm-hl nm-green">iyi</mark> <span class="nm-c nm-red">uyarı</span> <del class="nm-del">eski</del> a == b');
console.log('offline merge + note marks: ok');
