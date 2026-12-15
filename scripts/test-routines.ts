// Düzenli görevler: day and week rules (npx tsx scripts/test-routines.ts).
import assert from 'node:assert/strict';
import { cleanDays, endTime, isDoneFor, isDueOn, repeatLabel, weekStart, weekday } from '../src/lib/routines';

assert.equal(endTime('17:00', 150), '19:30');
assert.equal(endTime('23:30', 60), '00:30');
assert.equal(weekday('2026-12-14'), 1); // Pazartesi
assert.equal(weekday('2026-12-20'), 7); // Pazar
assert.equal(weekStart('2026-12-20'), '2026-12-14');
assert.equal(weekStart('2027-01-01'), '2026-12-28'); // across the year

const daily = { repeat: 'gunluk', doneOn: '2026-12-16' };
assert.ok(isDueOn(daily, '2026-12-17'));
assert.ok(isDoneFor(daily, '2026-12-16'));
assert.ok(!isDoneFor(daily, '2026-12-17')); // comes back the next day

const monWed = { repeat: 'haftalik', repeatDays: '1,3' };
assert.ok(isDueOn(monWed, '2026-12-14'));
assert.ok(!isDueOn(monWed, '2026-12-15'));

const weekly = { repeat: 'haftalik', repeatDays: null, doneOn: '2026-12-14' };
assert.ok(isDueOn(weekly, '2026-12-18'));
assert.ok(isDoneFor(weekly, '2026-12-20')); // same week
assert.ok(!isDoneFor(weekly, '2026-12-21')); // next Monday: again

assert.ok(!isDueOn({ repeat: null }, '2026-12-14')); // a normal task
assert.equal(cleanDays('3,1,1,9'), '1,3');
assert.equal(cleanDays('1,2,3,4,5,6,7'), null); // every day of the week = no chosen days
assert.equal(repeatLabel({ repeat: 'haftalik', repeatDays: '1,2,3,4,5' }), 'Hafta içi');
console.log('routines: ok');
