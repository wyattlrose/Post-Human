import assert from 'node:assert/strict';
import {heartRatePoints, heartRateSeries} from '../dist/src/renderer/features/biometrics/heart-rate.js';

const DAY = 86400;
const start = 100000;
const rows = [
    {date: start + 10, rate: 60, source: 1},
    {date: start + 60, rate: 80, source: 2},
    {date: start + DAY, rate: 100, source: 1},
    {date: start + 4 * DAY, rate: 120, source: 1}
];
const sleep = [
    {start: start, end: start + 60, type: 1},
    {start: start - 100, end: start + 30, type: 2},
    {start: start + DAY, end: start + DAY + 1, type: 3},
    {start: start + 4 * DAY, end: start + 4 * DAY + 1, type: 4},
    {start: start + 60, end: start + 100, type: 0}
];
const classified = heartRateSeries(rows, sleep, start, start + 7 * DAY);
assert.deepEqual(classified.awake[0].points.map(point => point.y), [80]);
assert.deepEqual(classified.asleep[0].points.map(point => point.y), [60, 100, 120]);
assert.equal(classified.awake.length, 1);
assert.equal(classified.awake[0].maxGap, 36 * 3600);
assert.equal(heartRatePoints(rows, start, start + 366 * DAY).length, 4);

for (const [duration, interval, detailCount, label] of [[28 * DAY, 0, 4, 'Readings'],
    [28 * DAY + 1, 1, 4, 'Readings'], [94 * DAY, 1, 4, 'Readings'],
    [94 * DAY + 1, 3, 3, 'Hourly average'], [365 * DAY, 3, 3, 'Hourly average'],
    [365 * DAY + 1, 7, 3, 'Daily average']]) {
    const result = heartRateSeries(rows, [], start, start + duration);
    assert.equal(result.awake.length, interval ? 2 : 1);
    assert.equal(result.awake[0].points.length, detailCount);
    assert.equal(result.awake[0].label, label);
    if (interval) {
        assert.equal(result.awake[1].label, `${interval}-day average`);
        assert.equal(result.awake[1].maxGap, 3 * interval * DAY);
    }
}
const averaged = heartRateSeries(rows, sleep, start, start + 95 * DAY);
assert.deepEqual(averaged.awake[1].points.map(point => point.y), [80]);
assert.deepEqual(averaged.asleep[1].points.map(point => point.y), [80, 120]);
assert.equal(averaged.awake[1].points[0].x, start + 1.5 * DAY);
const boundary = heartRateSeries([{date: start + 97 * DAY, rate: 75, source: 1}], [], start, start + 97 * DAY);
assert.deepEqual(boundary.awake[1].points, [{x: start + 96.5 * DAY, y: 75}]);
const weighted = heartRateSeries([
    {date: start + 1, rate: 60}, {date: start + 2, rate: 60}, {date: start + 3601, rate: 90}
], [], start, start + 95 * DAY);
assert.deepEqual(weighted.awake[0].points.map(point => point.y), [60, 90]);
assert.equal(weighted.awake[1].points[0].y, 70);
console.log('Biometrics heart-rate chart checks passed');
