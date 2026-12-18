import assert from 'node:assert/strict';
import {CHART_HEIGHT_DEFAULT, validChartHeight} from '../dist/src/shared/biometrics-chart-settings.js';

assert.equal(CHART_HEIGHT_DEFAULT, 320);
for (const value of [160, 200, 320, 640]) assert.equal(validChartHeight(value), true);
for (const value of [0, 159, 161, 321, 641, NaN, Infinity, '320', null]) assert.equal(validChartHeight(value), false);
console.log('Biometrics chart settings checks passed');
