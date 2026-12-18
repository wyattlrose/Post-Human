import assert from 'node:assert/strict';
import {extractMeasureHeartRate, extractSleepHeartRate} from '../dist/src/main_process/features/withings/withings.server.js';

assert.deepEqual(extractSleepHeartRate([{model: 'Sleep', hr: {'100': 60, '101': 62}}]), [
    {date: 100, rate: 60, brand: 'Withings', model: 'Sleep'},
    {date: 101, rate: 62, brand: 'Withings', model: 'Sleep'}
]);
assert.throws(() => extractSleepHeartRate([{hr: {'100': 60}}]));
assert.deepEqual(extractMeasureHeartRate([{date: 100, model: 'Watch', measures: [{type: 11, value: 725, unit: -1}]}]),
    [{date: 100, rate: 72.5, brand: 'Withings', model: 'Watch'}]);
assert.throws(() => extractMeasureHeartRate([{date: 100, model: null, measures: [{type: 11, value: 72, unit: 0}]}]));
console.log('Withings heart-rate extraction checks passed');
