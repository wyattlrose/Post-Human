import assert from 'node:assert/strict';
import {calculateTdee} from '../dist/src/renderer/features/biometrics/tdee/tdee.js';
import {weightRegression, regressionWeightAt} from '../dist/src/renderer/features/biometrics/tdee/weight-regression.js';

const now = new Date(2026, 2, 30, 12).getTime() / 1000;
const local = day => new Date(2026, 2, day, 12).getTime() / 1000;
const nutrition = (day, energy) => ({date: Date.UTC(2026, 2, day) / 1000, energy});
const weights = [{x: local(3), y: 80}, {x: local(13), y: 79}, {x: local(23), y: 78}];
const intake = [nutrition(2, 2400), nutrition(20, 2600), nutrition(29, 2500),
    nutrition(1, 10000), nutrition(30, 10000), nutrition(15, null)];
const result = calculateTdee(weights, intake, now);
const {regression, count} = weightRegression(weights, now);
assert.equal(count, 3);
assert.ok(Math.abs(regression.slopePerDay * 7 + 0.7) < 0.005);
assert.ok(Math.abs(regressionWeightAt(regression, weights[1].x) - 79) < 0.01);
assert.ok(Math.abs(result.kcalPerDay - (2500 - regression.slopePerDay * 7700)) < 1e-8);
assert.equal(result.intakeDays, 3);
assert.equal(result.weightReadings, 3);
assert.ok(Math.abs(result.kcalPerDay - 3270) < 5); // DST can alter elapsed-day regression slightly.
assert.equal(calculateTdee([weights[0]], intake, now).kcalPerDay, null);
assert.equal(calculateTdee([weights[0], weights[0]], intake, now).kcalPerDay, null);
assert.equal(weightRegression([weights[0], weights[0]], now).regression, null);
assert.equal(calculateTdee(weights, [], now).kcalPerDay, null);
const stable = calculateTdee([{x: local(29), y: 80}, {x: local(30), y: 80}], [nutrition(29, 0)], now);
assert.equal(stable.kcalPerDay, 0);
assert.equal(calculateTdee([{x: local(2), y: 80}, {x: local(3), y: 80}], intake, now).kcalPerDay, null);
console.log('Biometrics TDEE checks passed');
