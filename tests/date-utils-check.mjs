import assert from 'node:assert/strict';
import {
    DATE_FORMATS, formatDate, formatLocalIsoDate, formatUtcTimestamp, formatDisplayDate,
    parseDisplayDate, parseUtcIsoDate, inputDateToTimestamp, timestampToInputDate, formatClockHour
} from '../dist/src/shared/date.js';
import * as rendererDate from '../dist/src/renderer/utils/date.js';
import {formatDisplayDate as inputFormat, parseDisplayDate as inputParse} from '../dist/src/renderer/components/date-input/date-input.js';

assert.deepEqual(DATE_FORMATS, {
    shortDisplay: 'DD-MM-YY', inputDisplay: 'DD-MM-YYYY', calendar: 'YYYY-MM-DD',
    utcTimestamp: 'YYYY-MM-DDTHH:mm:ss.sssZ', sleepHour: 'h AM/PM'
});
assert.equal(rendererDate.formatDate, formatDate);
assert.equal(inputFormat, formatDisplayDate);
assert.equal(inputParse, parseDisplayDate);
const date = new Date(2024, 1, 29, 15, 30);
assert.equal(formatDate(date.getTime() / 1000), '29-02-24');
assert.equal(formatLocalIsoDate(date), '2024-02-29');
assert.equal(formatLocalIsoDate(new Date(NaN)), '');
assert.equal(formatUtcTimestamp(0), '1970-01-01T00:00:00.000Z');
assert.equal(formatUtcTimestamp(NaN), 'NaN');
assert.equal(formatDisplayDate('2024-02-29'), '29-02-2024');
assert.equal(formatDisplayDate('2024-2-29'), '');
assert.equal(parseDisplayDate(' 29/2/2024 '), '2024-02-29');
assert.equal(parseDisplayDate('29-02-2023'), null);
assert.equal(parseDisplayDate('01-01-0000'), null);
assert.equal(parseDisplayDate('1.1.0001'), '0001-01-01');
assert.equal(inputDateToTimestamp('2024-02-30'), null);
assert.equal(timestampToInputDate(inputDateToTimestamp('2024-02-29')), '2024-02-29');
assert.equal(timestampToInputDate(inputDateToTimestamp('2026-03-08')), '2026-03-08');
assert.equal(timestampToInputDate(null), '');
assert.equal(parseUtcIsoDate('2024-02-29'), Date.UTC(2024, 1, 29));
assert.equal(parseUtcIsoDate('2023-02-29'), null);
assert.equal(parseUtcIsoDate('2024-2-29'), null);
assert.notEqual(parseUtcIsoDate('0000-01-01'), null);
assert.deepEqual([0, 3, 12, 15, 23].map(formatClockHour), ['12 AM', '3 AM', '12 PM', '3 PM', '11 PM']);
console.log('Date utility checks passed');
