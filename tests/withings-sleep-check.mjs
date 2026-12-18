import assert from 'node:assert/strict';
import {getSleep} from '../dist/src/main_process/features/withings/withings.server.js';

const config = {clientId: '', clientSecret: '', apiEndpoint: 'https://example.test', callbackUrl: '', scope: ''};
const requests = [];
globalThis.fetch = async (url, options) => {
    requests.push({url, params: new URLSearchParams(options.body), headers: options.headers});
    const stage = {startdate: 100, enddate: 200, state: 1};
    const series = requests.length === 1 ? stage : [stage, {startdate: 201, enddate: 220, state: 5}, {state: 15}];
    return new Response(JSON.stringify({status: 0, body: {series}}));
};
const result = [];
for await (const page of getSleep(config, 'token', 0, 86401)) result.push(page);
assert.deepEqual(result, [
    {start: 0, end: 86400, intervals: [{start: 100, end: 200, type: 1}]},
    {start: 86400, end: 86401, intervals: [{start: 100, end: 200, type: 1}]}
]);
assert.equal(requests.length, 2);
assert.equal(requests[0].params.get('enddate'), '86400');
assert.equal(requests[1].params.get('startdate'), '86400');
assert.equal(requests[1].params.get('enddate'), '86401');
assert.equal(requests[0].headers.Authorization, 'Bearer token');
globalThis.fetch = async () => new Response(JSON.stringify({status: 0, body: {}}));
await assert.rejects(async () => {
    for await (const _page of getSleep(config, 'token', 0, 1)) {}
});
console.log('Withings sleep checks passed');
