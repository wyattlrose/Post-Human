import assert from 'node:assert/strict';
import {nutritionLocalDate, nutritionSeries} from '../dist/src/renderer/features/biometrics/nutrition.js';

const local = (year, month, day) => new Date(year, month - 1, day, 12).getTime() / 1000;
const utc = (year, month, day) => Date.UTC(year, month - 1, day) / 1000;
const row = (day, protein, fat, carbs) => ({date: utc(2026, 3, day), protein, fat, carbs});
const start = local(2026, 3, 1), end = local(2026, 3, 15);
const result = nutritionSeries([
    row(1, 100, 20, 200),
    row(2, 50, 40, 100),
    row(3, null, 1000, 1000),
    row(8, 25, 10, 50),
    row(15, 0, 0, 0),
    row(16, 500, 500, 500)
], start, end);
assert.deepEqual(result.map(series => series.id), ['protein', 'fat', 'carbs']);
assert.deepEqual(result.map(series => series.points.map(point => point.y)), [
    [400, 200, 100, 0], [180, 360, 90, 0], [800, 400, 200, 0]
]);
assert.equal(result[0].points[0].x, result[1].points[0].x);
assert.ok(result[0].points.every(point => point.x >= start && point.x <= end));
assert.ok(nutritionSeries([row(1, null, 1, 1)], start, end).every(series => series.points.length === 0));
const localDate = new Date(nutritionLocalDate(utc(2026, 3, 1)) * 1000);
assert.deepEqual([localDate.getFullYear(), localDate.getMonth() + 1, localDate.getDate()], [2026, 3, 1]);
const DAY = 86400;
const boundaryRows = [row(1, 100, 20, 200), row(2, 50, 40, 100)];
assert.deepEqual(nutritionSeries(boundaryRows, start, start + 84 * DAY)[0].points.map(point => point.y), [400, 200]);
assert.deepEqual(nutritionSeries(boundaryRows, start, start + 84 * DAY + 1)[0].points.map(point => point.y), [300]);
const effortStart = new Date(2026, 11, 14).getTime() / 1000;
const effortRows = [14, 15, 16].map(day => ({
    date: utc(2026, 12, day), protein: day, fat: 1, carbs: 2
}));
assert.deepEqual(nutritionSeries(effortRows, effortStart, effortStart + 7 * DAY)[0].points.map(point => point.y),
    [56, 60, 64]);
const dstStart = new Date(2026, 2, 7).getTime() / 1000;
const dstEnd = new Date(2026, 2, 10).getTime() / 1000;
const dstPoints = nutritionSeries([row(7, 1, 1, 1), row(8, 2, 2, 2), row(9, 3, 3, 3)], dstStart, dstEnd)[0].points;
assert.deepEqual(dstPoints.map(point => new Date(point.x * 1000).getDate()), [7, 8, 9]);
assert.deepEqual(dstPoints.map(point => point.y), [4, 8, 12]);
assert.ok(dstPoints.every(point => point.intervalStart < point.x && point.x < point.intervalEnd));
assert.ok(dstPoints.every((point, index) => index === 0 || point.intervalStart === dstPoints[index - 1].intervalEnd));
const longStart = new Date(2026, 0, 1).getTime() / 1000;
const longEnd = longStart + 100 * DAY;
const longRows = [
    {date: utc(2026, 1, 1), protein: 1, fat: 1, carbs: 1},
    {date: utc(2026, 4, 10), protein: 2, fat: 2, carbs: 2}
];
const longPoints = nutritionSeries(longRows, longStart, longEnd)[0].points;
assert.equal(longPoints.length, 2);
assert.equal(longPoints[0].intervalStart, longStart);
assert.equal(longPoints[0].intervalEnd, longStart + 14 * DAY);
assert.equal(longPoints[1].intervalEnd, longEnd);
assert.ok(longPoints[1].intervalEnd - longPoints[1].intervalStart < 14 * DAY);
console.log('Biometrics nutrition checks passed');
