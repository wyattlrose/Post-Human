import assert from 'node:assert/strict';
import {getMeasurePages} from '../dist/src/main_process/features/withings/withings.server.js';

const config = {clientId: '', clientSecret: '', apiEndpoint: 'https://example.test', callbackUrl: '', scope: ''};
const requests = [];
globalThis.fetch = async (_url, options) => {
    const params = new URLSearchParams(options.body);
    requests.push(params);
    const first = requests.length === 1;
    return new Response(JSON.stringify({status: 0, body: {
        measuregrps: [{date: first ? 1 : 2, measures: []}],
        ...(first ? {more: 1, offset: 42} : {more: 0})
    }}));
};
const pages = getMeasurePages(config, 'token', {lastupdate: 0});
assert.equal((await pages.next()).value[0].date, 1);
assert.equal(requests.length, 1);
assert.equal((await pages.next()).value[0].date, 2);
assert.equal(requests[1].get('offset'), '42');
assert.equal((await pages.next()).done, true);

globalThis.fetch = async () => new Response(JSON.stringify({status: 0, body: {more: 1, measuregrps: []}}));
const invalid = getMeasurePages(config, 'token', {});
await invalid.next();
await assert.rejects(invalid.next(), /invalid offset/);
console.log('Withings weight pagination checks passed');
