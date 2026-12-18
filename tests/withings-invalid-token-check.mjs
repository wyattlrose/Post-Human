import assert from 'node:assert/strict';
import {rmSync} from 'node:fs';
import {openTestDatabaseModule} from './database-test-support.mjs';

const database = await openTestDatabaseModule();
try {
    const {handlers} = await import('electron');
    const {getSettings, updateSetting} = await import('../dist/src/main_process/features/settings/settings.js');
    const {registerWithingsIpc, syncWithingsOnStartup} = await import('../dist/src/main_process/features/withings/withings.ipc.js');
    updateSetting('withings', 'oauth', {client_id: 'client', client_secret: 'secret'});
    const token = {user_id: '1', access_token: 'stale-access', refresh_token: 'stale-refresh',
        expires_at: Math.floor(Date.now() / 1000) + 3600};
    const reset = () => {
        updateSetting('withings', 'token', token);
        updateSetting('withings', 'lastUpdate', Math.floor(Date.now() / 1000) - 7200);
    };
    reset();
    registerWithingsIpc();
    const run = handlers.get('withings-fetch-weight');
    const startDate = new Date();
    startDate.setHours(0, 0, 0, 0);
    startDate.setDate(startDate.getDate() - 7);
    const start = startDate.getTime() / 1000;
    const selected = {weight: true, bloodPressure: false, sleep: false, heartRate: false};
    const message = 'XRequestID: Not provided invalid_token: The access token provided is invalid.';
    const invalid = () => new Response(JSON.stringify({status: 401, error: message}));
    const tokenResponse = () => new Response(JSON.stringify({status: 0, body: {
        userid: '1', access_token: 'new-access', refresh_token: 'new-refresh', expires_in: 3600
    }}));
    const measure = (data = {}) => new Response(JSON.stringify({status: 0, body: {measuregrps: [], ...data}}));
    const calls = [];
    globalThis.fetch = async (url, options) => {
        const endpoint = new URL(url).pathname;
        const params = new URLSearchParams(options.body);
        calls.push({endpoint, authorization: options.headers.Authorization, params});
        if (endpoint === '/v2/oauth2') {
            assert.equal(params.get('grant_type'), 'refresh_token');
            assert.equal(params.get('refresh_token'), 'stale-refresh');
            return tokenResponse();
        }
        return options.headers.Authorization === 'Bearer stale-access' ? invalid() : measure();
    };
    const before = getSettings().withings.lastUpdate;
    const result = await run(null, start, selected);
    assert.equal(result.success, true);
    assert.deepEqual(calls.map(call => call.endpoint), ['/measure', '/v2/oauth2', '/measure']);
    assert.equal(calls[0].authorization, 'Bearer stale-access');
    assert.equal(calls[2].authorization, 'Bearer new-access');
    assert.equal(calls[0].params.toString(), calls[2].params.toString());
    assert.equal(getSettings().withings.token.refresh_token, 'new-refresh');
    assert.equal(getSettings().withings.lastUpdate, before, 'partial selection advanced the cursor');

    reset();
    let httpRefreshes = 0;
    globalThis.fetch = async (url, options) => {
        if (new URL(url).pathname === '/v2/oauth2') { httpRefreshes++; return tokenResponse(); }
        return options.headers.Authorization === 'Bearer stale-access'
            ? new Response(JSON.stringify({error: 'invalid_token'}), {status: 400}) : measure();
    };
    assert.equal((await run(null, start, selected)).success, true);
    assert.equal(httpRefreshes, 1);

    reset();
    let refreshes = 0, measures = 0;
    globalThis.fetch = async url => {
        if (new URL(url).pathname === '/v2/oauth2') { refreshes++; return tokenResponse(); }
        measures++;
        return new Response('unauthorized', {status: 401});
    };
    const twiceInvalid = await run(null, start, selected);
    assert.equal(twiceInvalid.success, false);
    assert.match(twiceInvalid.error, /HTTP 401/);
    assert.equal(refreshes, 1);
    assert.equal(measures, 2);

    reset();
    const automaticCursor = getSettings().withings.lastUpdate;
    refreshes = measures = 0;
    globalThis.fetch = async url => {
        if (new URL(url).pathname === '/v2/oauth2') { refreshes++; return tokenResponse(); }
        measures++;
        return invalid();
    };
    assert.equal((await syncWithingsOnStartup()).success, false);
    assert.equal(refreshes, 1);
    assert.equal(measures, 2);
    assert.equal(getSettings().withings.lastUpdate, automaticCursor);

    reset();
    const previous = getSettings().withings.lastUpdate;
    refreshes = measures = 0;
    globalThis.fetch = async url => {
        if (new URL(url).pathname === '/v2/oauth2') {
            refreshes++;
            return new Response('temporary failure', {status: 500});
        }
        measures++;
        return invalid();
    };
    const failedRefresh = await run(null, start, selected);
    assert.equal(failedRefresh.success, false);
    assert.match(failedRefresh.error, /could not be refreshed.*HTTP 500/);
    assert.equal(refreshes, 1);
    assert.equal(measures, 1);
    assert.deepEqual(getSettings().withings.token, token);
    assert.equal(getSettings().withings.lastUpdate, previous);

    reset();
    const unrelatedCalls = [];
    globalThis.fetch = async url => {
        unrelatedCalls.push(new URL(url).pathname);
        return new Response('failure', {status: 500});
    };
    assert.equal((await run(null, start, selected)).success, false);
    assert.deepEqual(unrelatedCalls, ['/measure']);

    reset();
    let oldPageCalls = 0;
    const pageRequests = [];
    globalThis.fetch = async (url, options) => {
        if (new URL(url).pathname === '/v2/oauth2') return tokenResponse();
        const params = new URLSearchParams(options.body);
        const auth = options.headers.Authorization;
        pageRequests.push({auth, params: params.toString()});
        if (auth === 'Bearer stale-access' && ++oldPageCalls === 2) return invalid();
        if (!params.has('offset')) return measure({
            more: 1, offset: 42, measuregrps: [{date: 100000, measures: [{type: 1, value: 80, unit: 0}]}]
        });
        return measure({measuregrps: [{date: 100001, measures: [{type: 1, value: 81, unit: 0}]}]});
    };
    assert.equal((await run(null, start, selected)).success, true);
    assert.deepEqual(pageRequests.map(item => item.auth), [
        'Bearer stale-access', 'Bearer stale-access', 'Bearer new-access', 'Bearer new-access'
    ]);
    assert.equal(pageRequests[0].params, pageRequests[2].params);
    assert.equal(pageRequests[1].params, pageRequests[3].params);
    assert.equal(database.db.prepare('SELECT COUNT(*) AS n FROM biometric_weight WHERE date IN (100000, 100001)').get().n, 2);

    for (const failedKind of ['sleep', 'sleep heart rate']) {
        reset();
        let rejected = false;
        const calls = [];
        globalThis.fetch = async (url, options) => {
            const endpoint = new URL(url).pathname;
            const params = new URLSearchParams(options.body);
            calls.push({endpoint, auth: options.headers.Authorization, hr: params.get('data_fields')});
            if (endpoint === '/v2/oauth2') return tokenResponse();
            if (endpoint === '/measure') return measure();
            const hr = params.get('data_fields') === 'hr';
            if (!rejected && (failedKind === 'sleep heart rate') === hr) {
                rejected = true;
                return invalid();
            }
            return new Response(JSON.stringify({status: 0, body: {series: []}}));
        };
        const previousCursor = getSettings().withings.lastUpdate;
        const automatic = await syncWithingsOnStartup();
        assert.equal(automatic.success, true, failedKind);
        assert.equal(calls.filter(call => call.endpoint === '/v2/oauth2').length, 1);
        assert.ok(calls.some(call => call.endpoint === '/v2/sleep' && call.auth === 'Bearer new-access'));
        assert.ok(getSettings().withings.lastUpdate > previousCursor);
    }

    reset();
    const windowStart = Math.floor(Date.now() / 1000) - 90000;
    updateSetting('withings', 'lastUpdate', windowStart);
    let sleepRequests = 0;
    globalThis.fetch = async (url, options) => {
        const endpoint = new URL(url).pathname;
        const params = new URLSearchParams(options.body);
        if (endpoint === '/v2/oauth2') return tokenResponse();
        if (endpoint === '/measure') return measure();
        if (params.get('data_fields') === 'hr') return new Response(JSON.stringify({status: 0, body: {series: []}}));
        sleepRequests++;
        if (options.headers.Authorization === 'Bearer stale-access' && sleepRequests === 2) return invalid();
        const window = Number(params.get('startdate'));
        return new Response(JSON.stringify({status: 0, body: {series: [
            {startdate: window + 10, enddate: window + 20, state: 1}
        ]}}));
    };
    assert.equal((await syncWithingsOnStartup()).success, true);
    assert.equal(sleepRequests, 4);
    assert.equal(database.db.prepare('SELECT COUNT(*) AS n FROM BIOMETRIC_SLEEP WHERE start IN (?, ?)').get(
        windowStart + 10, windowStart + 86400 + 10).n, 2);
    console.log('Withings invalid token checks passed');
} finally {
    rmSync(database.settingsPath, {force: true});
    database.cleanup();
}
