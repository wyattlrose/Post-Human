import assert from 'node:assert/strict';
import {createWithingsRateLimitedFetch} from '../dist/src/main_process/features/withings/rate-limit.js';

let clock = 0;
const starts = [];
let resolveFirst;
const firstResponse = new Promise(resolve => { resolveFirst = resolve; });
const limited = createWithingsRateLimitedFetch(
    input => {
        starts.push([input, clock]);
        if (input === 'first') return firstResponse;
        if (input === 'failure') return Promise.reject(new Error('network failure'));
        if (input === 'throw') throw new Error('dispatch failure');
        return Promise.resolve(new Response('ok'));
    },
    () => clock,
    async milliseconds => { clock += milliseconds; }
);

const first = limited('first');
const second = limited('second');
const third = limited('third');
await Promise.all([second, third]);
assert.deepEqual(starts, [['first', 0], ['second', 600], ['third', 1200]]);
resolveFirst(new Response('ok'));
await first;

await assert.rejects(limited('failure'));
await assert.rejects(limited('throw'));
await limited('after-failure');
assert.deepEqual(starts.slice(3), [['failure', 1800], ['throw', 2400], ['after-failure', 3000]]);
console.log('Withings rate limit checks passed');
