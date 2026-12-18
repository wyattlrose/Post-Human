import assert from 'node:assert/strict';
import {readFileSync, rmSync} from 'node:fs';
import {get} from 'node:http';
import {once} from 'node:events';
import {openTestDatabaseModule} from './database-test-support.mjs';

const database = await openTestDatabaseModule();
let server;
try {
    const {handlers, shell} = await import('electron');
    const {getSettings, updateSetting} = await import('../dist/src/main_process/features/settings/settings.js');
    const {registerWithingsIpc, syncWithingsOnStartup, startWithingsCallbackServer, closeWithingsCallbackServer} =
        await import('../dist/src/main_process/features/withings/withings.ipc.js');
    updateSetting('withings', 'oauth', {client_id: 'client', client_secret: 'secret'});
    const token = {user_id: '1', access_token: 'bad-access', refresh_token: 'bad-refresh',
        expires_at: Math.floor(Date.now() / 1000) + 3600};
    const reset = (expired = false) => {
        updateSetting('withings', 'token', {...token, expires_at: expired ? 1 : token.expires_at});
        updateSetting('withings', 'lastUpdate', Math.floor(Date.now() / 1000) - 7200);
    };
    registerWithingsIpc();
    server = startWithingsCallbackServer(0);
    if (!server.listening) await once(server, 'listening');
    const port = server.address().port;
    const callbacks = [];
    let deny = false;
    let authorizations = 0;
    shell.openExternal = async url => {
        authorizations++;
        assert.equal(getSettings().withings.token, undefined, 'invalid token not cleared before authorization');
        const authorizeUrl = new URL(url);
        assert.equal(authorizeUrl.origin, 'https://account.withings.com');
        const params = new URLSearchParams({state: authorizeUrl.searchParams.get('state')});
        params.set(deny ? 'error' : 'code', deny ? 'access_denied' : 'test-code');
        callbacks.push(new Promise((resolve, reject) => {
            get(`http://localhost:${port}/withings?${params}`, response => {
                response.resume();
                response.on('end', () => resolve(response.statusCode));
            }).on('error', reject);
        }));
    };
    const calls = [];
    let invalidHttp = false;
    globalThis.fetch = async (url, options) => {
        const endpoint = new URL(url).pathname;
        const params = new URLSearchParams(options.body);
        const grant = params.get('grant_type');
        calls.push({endpoint, grant, auth: options.headers.Authorization, params: params.toString()});
        if (endpoint === '/v2/oauth2' && grant === 'refresh_token') {
            return new Response(JSON.stringify({status: 401, error: 'Invalid Params: invalid refresh_token'}),
                {status: invalidHttp ? 400 : 200});
        }
        if (endpoint === '/v2/oauth2' && grant === 'authorization_code') {
            assert.equal(params.get('code'), 'test-code');
            return new Response(JSON.stringify({status: 0, body: {
                userid: '1', access_token: 'fresh-access', refresh_token: 'fresh-refresh', expires_in: 3600
            }}));
        }
        if (endpoint === '/measure') {
            if (options.headers.Authorization === 'Bearer bad-access') {
                return new Response(JSON.stringify({status: 401, error: 'invalid_token'}));
            }
            return new Response(JSON.stringify({status: 0, body: {measuregrps: []}}));
        }
        return new Response(JSON.stringify({status: 0, body: {series: []}}));
    };
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - 7);
    const run = () => handlers.get('withings-fetch-weight')(null, start.getTime() / 1000,
        {weight: true, bloodPressure: false, sleep: false, heartRate: false});

    reset();
    const previous = getSettings().withings.lastUpdate;
    assert.equal((await run()).success, true);
    assert.equal(await callbacks.at(-1), 200);
    assert.equal(authorizations, 1);
    assert.deepEqual(calls.map(call => call.grant || call.endpoint),
        ['/measure', 'refresh_token', 'authorization_code', '/measure']);
    assert.equal(calls.at(-1).auth, 'Bearer fresh-access');
    assert.equal(calls[0].params, calls.at(-1).params, 'authorization changed the import range');
    assert.equal(getSettings().withings.token.refresh_token, 'fresh-refresh');
    assert.equal(getSettings().withings.lastUpdate, previous);

    reset(true);
    calls.length = 0;
    invalidHttp = true;
    const startupCursor = getSettings().withings.lastUpdate;
    assert.equal((await syncWithingsOnStartup()).success, true);
    assert.equal(await callbacks.at(-1), 200);
    assert.equal(authorizations, 2);
    assert.equal(calls[0].grant, 'refresh_token');
    assert.equal(calls[1].grant, 'authorization_code');
    assert.ok(getSettings().withings.lastUpdate > startupCursor);

    reset();
    calls.length = 0;
    deny = true;
    const deniedCursor = getSettings().withings.lastUpdate;
    const denied = await run();
    assert.equal(denied.success, false);
    assert.match(denied.error, /authorization was not approved/);
    assert.equal(await callbacks.at(-1), 400);
    assert.equal(getSettings().withings.token, undefined);
    assert.equal(JSON.parse(readFileSync(database.settingsPath, 'utf8')).withings.token, undefined);
    assert.equal(getSettings().withings.lastUpdate, deniedCursor);
    assert.ok(!calls.some(call => call.grant === 'authorization_code'));

    deny = false;
    calls.length = 0;
    assert.equal((await run()).success, true, 'a subsequent manual import should resume authorization');
    assert.equal(await callbacks.at(-1), 200);
    assert.equal(calls[0].grant, 'authorization_code');
    assert.equal(getSettings().withings.token.refresh_token, 'fresh-refresh');

    reset();
    const previousAuthorizations = authorizations;
    globalThis.fetch = async (url, options) => {
        if (new URL(url).pathname === '/v2/oauth2') {
            updateSetting('withings', 'token', {
                user_id: '1', access_token: 'concurrent-access', refresh_token: 'concurrent-refresh',
                expires_at: Math.floor(Date.now() / 1000) + 3600
            });
            return new Response(JSON.stringify({status: 401, error: 'invalid_grant'}));
        }
        return options.headers.Authorization === 'Bearer bad-access'
            ? new Response(JSON.stringify({status: 401, error: 'invalid_token'}))
            : new Response(JSON.stringify({status: 0, body: {measuregrps: []}}));
    };
    assert.equal((await run()).success, true);
    assert.equal(authorizations, previousAuthorizations, 'newer credentials should not be cleared');
    assert.equal(getSettings().withings.token.refresh_token, 'concurrent-refresh');
    closeWithingsCallbackServer();
    if (server.listening) await once(server, 'close');
    server = null;
    console.log('Withings reauthorization checks passed');
} finally {
    if (server) await new Promise(resolve => server.close(resolve));
    rmSync(database.settingsPath, {force: true});
    database.cleanup();
}
