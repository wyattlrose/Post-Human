import assert from 'node:assert/strict';
import {authenticateCronometer, CronometerAuthenticationError} from '../dist/src/main_process/features/cronometer/cronometer.server.js';

const calls = [];
const fetcher = async (url, options) => {
    calls.push({url, options});
    if (calls.length === 1) {
        return new Response('<input name="anticsrf" value="token">', {
            headers: {'set-cookie': 'initial=value; Path=/'}
        });
    }
    if (calls.length === 2) {
        return new Response('{"success":true}', {
            headers: {'set-cookie': 'sesnonce=session; Path=/'}
        });
    }
    return new Response('//OK[123,0]');
};

const session = await authenticateCronometer('user@example.com', 'secret', fetcher);
assert.equal(session.userId, '123');
assert.match(session.cookies, /sesnonce=session/);
assert.deepEqual([...calls[1].options.body.entries()], [
    ['anticsrf', 'token'], ['password', 'secret'], ['username', 'user@example.com']
]);

let attempt = 0;
await assert.rejects(
    authenticateCronometer('user@example.com', 'bad', async () => {
        attempt++;
        return new Response(attempt === 1 ? '<input name="anticsrf" value="token">' : '{"error":"invalid"}');
    }),
    error => error instanceof CronometerAuthenticationError && error.reason === 'credentials'
);
console.log('Cronometer authentication checks passed');
