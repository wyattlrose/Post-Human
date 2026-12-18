import assert from 'node:assert/strict';
import {sleepSeries, mergedSleepSeries, sleepSeriesForRange, SLEEP_DETAIL_RANGE, formatSleepHour} from '../dist/src/renderer/features/biometrics/sleep.js';

const stamp = (month, day, hour, minute = 0) => new Date(2026, month - 1, day, hour, minute).getTime() / 1000;
const records = [
    {start: stamp(3, 7, 23), end: stamp(3, 8, 1), type: 1},
    {start: stamp(3, 8, 1), end: stamp(3, 8, 3), type: 2},
    {start: stamp(3, 8, 3), end: stamp(3, 8, 4), type: 3},
    {start: stamp(3, 8, 4), end: stamp(3, 8, 5), type: 1},
    {start: stamp(3, 8, 10), end: stamp(3, 8, 11), type: 0},
    {start: stamp(3, 8, 9), end: stamp(3, 8, 10), type: 4},
    {start: stamp(3, 8, 11, 30), end: stamp(3, 8, 12, 30), type: 3},
    {start: stamp(3, 8, 8), end: stamp(3, 8, 8), type: 1}
];
const [light, deep, rem, manual, inBed] = sleepSeries(records);
assert.deepEqual([light, deep, rem, manual, inBed].map(series => series.label), ['Light', 'Deep', 'REM', 'Manual', 'Time in Bed']);
assert.deepEqual([light, deep, rem, manual, inBed].map(series => series.points.length), [2, 1, 3, 1, 1]);
assert.deepEqual([inBed.points[0].y, inBed.points[0].yEnd], [22, 23]);
assert.deepEqual([manual.points[0].y, manual.points[0].yEnd], [21, 22]);
assert.equal(light.points[0].x, stamp(3, 8, 0));
assert.equal(light.points[1].x, light.points[0].x);
assert.deepEqual([light.points[0].y, light.points[0].yEnd], [11, 13]);
assert.deepEqual([rem.points[1].y, rem.points[1].yEnd], [23.5, 24]);
assert.deepEqual([rem.points[2].y, rem.points[2].yEnd], [0, 0.5]);
assert.equal(rem.points[2].x, stamp(3, 9, 0));
assert.deepEqual([0, 3, 9, 12, 15, 21, 24].map(formatSleepHour),
    ['12 PM', '3 PM', '9 PM', '12 AM', '3 AM', '9 AM', '12 PM']);
const awakeOnly = sleepSeries([{start: stamp(3, 7, 11), end: stamp(3, 7, 13), type: 0}]);
assert.deepEqual(awakeOnly.map(series => series.points.length), [0, 0, 0, 0, 2]);
assert.deepEqual(awakeOnly[4].points.map(point => [point.y, point.yEnd]), [[23, 24], [0, 1]]);
const mergeRecords = [
    {start: stamp(4, 3, 11, 50), end: stamp(4, 3, 12, 10), type: 3},
    {start: stamp(4, 3, 10), end: stamp(4, 3, 11), type: 1},
    {start: stamp(4, 3, 10, 30), end: stamp(4, 3, 11, 30), type: 2},
    {start: stamp(4, 3, 12, 40), end: stamp(4, 3, 13), type: 4},
    {start: stamp(4, 3, 13), end: stamp(4, 3, 13, 10), type: 0},
    {start: stamp(4, 3, 13, 10), end: stamp(4, 3, 13, 20), type: 4},
    {start: stamp(4, 3, 14), end: stamp(4, 3, 14), type: 1}
];
const original = structuredClone(mergeRecords);
const merged = mergedSleepSeries(mergeRecords);
assert.deepEqual(mergeRecords, original, 'merging must not alter stored sleep intervals');
assert.equal(merged.length, 1);
assert.equal(merged[0].label, 'Sleep');
const expectedMerged = [
    [stamp(4, 3, 0), 22, 24], [stamp(4, 4, 0), 0, 1 / 6],
    [stamp(4, 4, 0), 2 / 3, 4 / 3]
];
assert.equal(merged[0].points.length, expectedMerged.length);
merged[0].points.forEach((point, index) => {
    assert.equal(point.x, expectedMerged[index][0]);
    assert.ok(Math.abs(point.y - expectedMerged[index][1]) < 1e-9);
    assert.ok(Math.abs(point.yEnd - expectedMerged[index][2]) < 1e-9);
});
assert.equal(mergedSleepSeries([{start: stamp(4, 3, 10), end: stamp(4, 3, 11), type: 0}])[0].points.length, 0);
const withAwake = mergedSleepSeries([
    {start: stamp(4, 3, 10), end: stamp(4, 3, 11), type: 1},
    {start: stamp(4, 3, 11), end: stamp(4, 3, 13), type: 0},
    {start: stamp(4, 3, 13), end: stamp(4, 3, 14), type: 2}
]);
assert.deepEqual(withAwake[0].points.map(point => [point.y, point.yEnd]), [[22, 23], [1, 2]]);
const detailed = sleepSeries(mergeRecords);
assert.equal(sleepSeriesForRange(detailed, merged, 0, SLEEP_DETAIL_RANGE), detailed);
assert.equal(sleepSeriesForRange(detailed, merged, 0, SLEEP_DETAIL_RANGE + 1), merged);
assert.equal(sleepSeriesForRange(detailed, merged, 0, SLEEP_DETAIL_RANGE - 1), detailed);
console.log('Biometrics sleep checks passed');
