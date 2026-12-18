import assert from 'node:assert/strict';
import {withingsFetch} from '../dist/src/main_process/features/withings/withings-fetch.js';

const originalFetch = globalThis.fetch;
const originalLog = console.log;
const logs = [];
try {
    console.log = (...args) => logs.push(args.join(' '));
    globalThis.fetch = async () => new Response(JSON.stringify({
        status: 0, body: {access_token: 'secret-access', refresh_token: 'secret-refresh'}
    }), {status: 200});
    const tokenResponse = await withingsFetch('https://wbsapi.withings.net/v2/oauth2');
    assert.equal((await tokenResponse.json()).body.access_token, 'secret-access');
    assert.match(logs[0], /\/v2\/oauth2 HTTP 200/);
    assert.match(logs[0], /\[REDACTED\]/);
    assert.doesNotMatch(logs[0], /secret-access|secret-refresh/);

    globalThis.fetch = async () => new Response('provider error', {status: 503});
    const errorResponse = await withingsFetch('https://wbsapi.withings.net/measure');
    assert.equal(await errorResponse.text(), 'provider error');
    assert.match(logs[1], /\/measure HTTP 503.*provider error/);
} finally {
    globalThis.fetch = originalFetch;
    console.log = originalLog;
}
console.log('Withings response logging checks passed');
