import assert from 'node:assert/strict';
import {bloodPressureCategory, bloodPressureSeries} from '../dist/src/renderer/features/biometrics/blood-pressure.js';

const cases = [
    [89, 70, 'hypotension'], [110, 59, 'hypotension'], [90, 60, 'healthy'], [119, 79, 'healthy'],
    [120, 79, 'elevated'], [129, 79, 'elevated'], [130, 79, 'hypertension'],
    [139, 90, 'hypertension'], [110, 80, 'hypertension'], [140, 80, 'hypertension-2'],
    [180, 120, 'hypertension-2'], [110, 91, 'hypertension-2'], [181, 70, 'crisis'],
    [100, 121, 'crisis'], [85, 121, 'crisis'], [145, 55, 'hypotension']
];
for (const [systolic, diastolic, expected] of cases) {
    assert.equal(bloodPressureCategory(systolic, diastolic), expected, `${systolic}/${diastolic}`);
}
const data = [
    {date: 1, systolic: 110, diastolic: 70},
    {date: 2, systolic: 125, diastolic: 75},
    {date: 3, systolic: 89, diastolic: 70},
    {date: 4, systolic: 181, diastolic: 70},
    {date: 5, systolic: 130, diastolic: 85},
    {date: 6, systolic: 140, diastolic: 90},
    {date: 7, systolic: NaN, diastolic: 80}
];
const series = bloodPressureSeries(data, 2, 6);
assert.deepEqual(series.map(item => item.id),
    ['hypotension', 'healthy', 'elevated', 'hypertension', 'hypertension-2', 'crisis']);
assert.deepEqual(series.map(item => item.points.length), [1, 0, 1, 1, 1, 1]);
assert.deepEqual(series.find(item => item.id === 'crisis').points[0], {x: 4, y: 181, yEnd: 70});
console.log('Biometrics blood pressure checks passed');
