import assert from 'node:assert/strict';
import {extractBloodPressure} from '../dist/src/main_process/features/withings/withings.server.js';

const result = extractBloodPressure([
    {date: 100, measures: [{type: 9, value: 805, unit: -1}, {type: 10, value: 1230, unit: -1}]},
    {date: 200, measures: [{type: 9, value: 80, unit: 0}]},
    {date: 201, measures: [{type: 10, value: 120, unit: 0}]},
    {date: 300, measures: [{type: 9, value: 80, unit: 0}, {type: 10, value: 1, unit: 10000}]}
]);
assert.deepEqual(result, [{date: 100, systolic: 123, diastolic: 80.5}]);
console.log('Withings blood pressure checks passed');
