import assert from 'node:assert/strict';
import {getIntradayHeartRate, extractIntradayHeartRate} from '../dist/src/main_process/features/withings/withings.server.js';

const originalFetch = globalThis.fetch;
const originalLog = console.log;
const requests = [];
const logs = [];
try {
    console.log = (...args) => logs.push(args.join(' '));
    globalThis.fetch = async (url, init) => {
        requests.push({url, params: Object.fromEntries(init.body)});
        return new Response(JSON.stringify({status: 0, body: {series: {
            [init.body.get('startdate')]: {heart_rate: 70, model: 'Activite Steel HR'}
        }}}));
    };
    const pages = [];
    for await (const page of getIntradayHeartRate({apiEndpoint: 'https://example.com'}, 'token', 100, 86501)) pages.push(page);
    assert.deepEqual(pages.map(page => page[0]), [
        {date: 100, rate: 70, brand: 'Withings', model: 'Activite Steel HR'},
        {date: 86500, rate: 70, brand: 'Withings', model: 'Activite Steel HR'}
    ]);
    assert.deepEqual(extractIntradayHeartRate({'100': {steps: 20}}), []);
    assert.throws(() => extractIntradayHeartRate({'100': {heart_rate: 70}}));
    assert.throws(() => extractIntradayHeartRate({'bad': {heart_rate: 70, model: 'Watch'}}));
    assert.deepEqual(requests.map(request => request.params), [
        {action: 'getintradayactivity', startdate: '100', enddate: '86500', data_fields: 'heart_rate'},
        {action: 'getintradayactivity', startdate: '86500', enddate: '86501', data_fields: 'heart_rate'}
    ]);
    assert.ok(requests.every(request => request.url === 'https://example.com/v2/measure'));
    assert.ok(logs.some(line => line.includes('\n') && line.includes('"heart_rate": 70')));
} finally {
    globalThis.fetch = originalFetch;
    console.log = originalLog;
}
console.log('Withings intraday diagnostic checks passed');
