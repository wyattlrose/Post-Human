import assert from 'node:assert/strict';
import {currentBmi} from '../dist/src/renderer/features/biometrics/bmi.js';

const now = 1000;
const weights = [{x: 900, y: 81}, {x: 500, y: 75}, {x: 1100, y: 200}];
assert.deepEqual(currentBmi(weights, 180, now), {value: 25, date: 900});
for (const height of [undefined, null, 0, -1, NaN, Infinity, '180']) {
    assert.equal(currentBmi(weights, height, now), null);
}
assert.equal(currentBmi([], 180, now), null);
assert.equal(currentBmi([{x: 900, y: 81}, {x: 950, y: 0}], 180, now), null);
assert.equal(currentBmi([{x: 900, y: NaN}], 180, now), null);
console.log('Biometrics BMI checks passed');
