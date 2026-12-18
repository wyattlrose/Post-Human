import assert from 'node:assert/strict';
import {extractEcgHeartRate, getEcgHeartRate} from '../dist/src/main_process/features/withings/withings.server.js';

assert.deepEqual(extractEcgHeartRate([{timestamp: 100, model: 94, heart_rate: 72}, {timestamp: 101, model: 94}]),
    [{date: 100, rate: 72, brand: 'Withings', model: 'Model ID 94'}]);
assert.throws(() => extractEcgHeartRate([{timestamp: 100, heart_rate: 72}]));
const requests = [];
globalThis.fetch = async (url, options) => {
    const params = new URLSearchParams(options.body);
    requests.push({url: String(url), params});
    return new Response(JSON.stringify({status: 0, body: params.has('offset')
        ? {series: [{timestamp: 150, model: 94, heart_rate: 75}], more: false}
        : {series: [{timestamp: 100, model: 94, heart_rate: 72}], more: true, offset: 1}}));
};
const pages = [];
for await (const page of getEcgHeartRate({apiEndpoint: 'https://example.test'}, 'token', 100, 200)) pages.push(page);
assert.equal(pages.length, 2);
assert.equal(pages[1][0].rate, 75);
assert.equal(requests[0].url, 'https://example.test/v2/heart');
assert.equal(requests[0].params.get('action'), 'list');
assert.equal(requests[0].params.get('startdate'), '100');
assert.equal(requests[1].params.get('offset'), '1');
console.log('Withings ECG heart-rate checks passed');
