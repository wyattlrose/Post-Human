import assert from 'node:assert/strict';
import {heartRatePoints, heartRateSeries} from '../dist/src/renderer/features/biometrics/heart-rate.js';

const DAY = 86400;
const day = n => new Date(2025, 0, n, 12).getTime() / 1000;
const rows = [
    {date: day(1), rate: 60, source: 1},
    {date: day(1) + 60, rate: 80, source: 2},
    {date: day(2), rate: 100, source: 1},
    {date: day(5), rate: 120, source: 1}
];
const start = day(1) - 3600;
assert.equal(heartRatePoints(rows, start, start + 7 * DAY).length, 4);
assert.deepEqual(heartRatePoints(rows, start, start + 84 * DAY).map(point => point.y), [60, 80, 100, 120]);
assert.deepEqual(heartRatePoints(rows, start, start + 84 * DAY + 1).map(point => point.y), [70, 100, 120]);
assert.deepEqual(heartRatePoints(rows, start, start + 90 * DAY).map(point => point.y), [70, 100, 120]);
assert.deepEqual(heartRatePoints(rows, start, start + 365 * DAY).map(point => point.y), [80, 120]);
assert.deepEqual(heartRatePoints(rows, start, start + 366 * DAY).map(point => point.y), [90]);
assert.deepEqual(heartRatePoints(rows, day(2), day(2) + 366 * DAY).map(point => point.y), [110]);
assert.deepEqual(heartRatePoints([], start, start + 366 * DAY), []);
const sleep = [
    {start: day(1), end: day(1) + 60, type: 1},
    {start: day(1) - 100, end: day(1) + 30, type: 2},
    {start: day(2), end: day(2) + 1, type: 3},
    {start: day(5), end: day(5) + 1, type: 4},
    {start: day(1) + 60, end: day(1) + 100, type: 0}
];
const classified = heartRateSeries(rows, sleep, start, start + 7 * DAY);
assert.deepEqual(classified.map(series => series.label), ['Awake', 'Asleep']);
assert.deepEqual(classified[0].points.map(point => point.y), [80]);
assert.deepEqual(classified[1].points.map(point => point.y), [60, 100, 120]);
const averages = heartRateSeries(rows, sleep, start, start + 366 * DAY);
assert.deepEqual(averages[0].points.map(point => point.y), [80]);
assert.deepEqual(averages[1].points.map(point => point.y), [280 / 3]);
assert.equal(averages[0].points[0].x, averages[1].points[0].x);
assert.deepEqual(heartRateSeries(rows, [], start, start + 7 * DAY).map(series => series.points.length), [4, 0]);
const intervals = heartRateSeries([
    {date: start + 1, rate: 40, source: 1},
    {date: start + 10, rate: 80, source: 1},
    {date: start + DAY, rate: 90, source: 1},
    {date: start + 3 * DAY, rate: 100, source: 1},
    {date: start + 4 * DAY, rate: 120, source: 1}
], [{start: start, end: start + 11, type: 1}, {start: start + 4 * DAY, end: start + 4 * DAY + 1, type: 4}],
start, start + 91 * DAY);
assert.deepEqual(intervals[0].points.map(point => point.y), [90, 100]);
assert.deepEqual(intervals[1].points.map(point => point.y), [60, 120]);
assert.deepEqual(intervals[0].points.map(point => point.x), intervals[1].points.map(point => point.x));
assert.equal(intervals[0].points[0].x, start + 1.5 * DAY);
const boundary = heartRatePoints([{date: start + 91 * DAY, rate: 75, source: 1}], start, start + 91 * DAY);
assert.deepEqual(boundary, [{x: start + 90.5 * DAY, y: 75}]);
console.log('Biometrics heart-rate chart checks passed');
