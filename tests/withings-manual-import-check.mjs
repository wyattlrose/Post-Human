import assert from 'node:assert/strict';
import {rmSync} from 'node:fs';
import {openTestDatabaseModule} from './database-test-support.mjs';

const database = await openTestDatabaseModule();
const {handlers} = await import('electron');
const {getSettings, updateSetting} = await import('../dist/src/main_process/features/settings/settings.js');
const {registerWithingsIpc, syncWithingsOnStartup} = await import('../dist/src/main_process/features/withings/withings.ipc.js');
assert.equal(updateSetting('withings', 'oauth', {client_id: 'client', client_secret: 'secret'}), true);
assert.equal(updateSetting('withings', 'token', {
    user_id: '1', access_token: 'token', refresh_token: 'refresh', expires_at: Math.floor(Date.now() / 1000) + 3600
}), true);
const previousUpdate = Math.floor(Date.now() / 1000) - 7200;
assert.equal(updateSetting('withings', 'lastUpdate', previousUpdate), true);
registerWithingsIpc();
const handler = handlers.get('withings-fetch-weight');
assert.ok(handler);
const all = {weight: true, bloodPressure: true, sleep: true};

const requests = [];
let releaseFirst;
let firstStarted;
const started = new Promise(resolve => { firstStarted = resolve; });
const gate = new Promise(resolve => { releaseFirst = resolve; });
globalThis.fetch = async (url, options) => {
    const params = new URLSearchParams(options.body);
    requests.push({url, params});
    if (requests.length === 1) {
        firstStarted();
        await gate;
    }
    const start = Number(params.get('startdate'));
    const body = String(url).endsWith('/v2/sleep')
        ? {series: [0, 1, 2, 3, 4, 5, 15].map(state => ({startdate: start + state * 10, enddate: start + state * 10 + 5, state}))}
        : {measuregrps: [{date: 100000, measures: [
            {type: 1, value: 80000, unit: -3}, {type: 9, value: 800, unit: -1}, {type: 10, value: 120, unit: 0}
        ]}]};
    return new Response(JSON.stringify({status: 0, body}), {headers: {'content-type': 'application/json'}});
};

const sevenDaysAgo = new Date();
sevenDaysAgo.setHours(0, 0, 0, 0);
sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
const start = Math.floor(sevenDaysAgo.getTime() / 1000);
const automatic = syncWithingsOnStartup();
await started;
const manual = handler(null, start, all);
releaseFirst();
await automatic;
const result = await manual;
assert.equal(result.success, true);
assert.equal(result.saved, 1);
assert.equal(result.bloodPressureSaved, 1);
const measures = requests.filter(request => request.url.endsWith('/measure')).map(request => request.params);
const sleepRequests = requests.filter(request => request.url.endsWith('/v2/sleep')).map(request => request.params);
assert.equal(measures.length, 2);
assert.equal(measures[0].get('lastupdate'), String(previousUpdate));
assert.equal(measures[0].has('startdate'), false);
assert.equal(measures[0].get('meastypes'), '1,9,10,11');
assert.equal(measures[0].has('meastype'), false);
assert.equal(measures[1].get('startdate'), String(start));
assert.equal(measures[1].has('enddate'), true);
assert.equal(measures[1].has('lastupdate'), false);
assert.equal(sleepRequests[0].get('startdate'), String(previousUpdate));
assert.equal(sleepRequests[1].get('data_fields'), 'hr');
assert.equal(sleepRequests[2].get('startdate'), String(start));
for (const request of sleepRequests) {
    assert.equal(request.get('action'), 'get');
    assert.ok(Number(request.get('enddate')) - Number(request.get('startdate')) <= 86400);
}
assert.ok(sleepRequests.length >= 8);
assert.ok(database.db.prepare('SELECT COUNT(*) AS count FROM BIOMETRIC_SLEEP').get().count > 0);
assert.deepEqual(database.db.prepare('SELECT DISTINCT type FROM BIOMETRIC_SLEEP ORDER BY type').all().map(row => row.type), [0, 1, 2, 3, 4]);
assert.equal(database.db.prepare('SELECT weight FROM biometric_weight WHERE date = 100000').get().weight, 80);
assert.equal(database.db.prepare('SELECT systolic FROM BIOMETRIC_BLOOD_PRESSURE WHERE date = 100000').get().systolic, 120);
assert.equal(database.db.prepare('SELECT diastolic FROM BIOMETRIC_BLOOD_PRESSURE WHERE date = 100000').get().diastolic, 80);
const firstSleepCount = database.db.prepare('SELECT COUNT(*) AS count FROM BIOMETRIC_SLEEP').get().count;
assert.equal((await handler(null, start, all)).success, true);
assert.equal(database.db.prepare('SELECT COUNT(*) AS count FROM BIOMETRIC_SLEEP').get().count, firstSleepCount);
const countBeforeInvalid = requests.length;
assert.equal((await handler(null, start + 86400, all)).success, false);
assert.equal(requests.length, countBeforeInvalid);
const lastUpdate = getSettings().withings.lastUpdate;
const previousSleepCount = database.db.prepare('SELECT COUNT(*) AS count FROM BIOMETRIC_SLEEP').get().count;
globalThis.fetch = async url => String(url).endsWith('/v2/sleep')
    ? new Response('failure', {status: 500})
    : new Response(JSON.stringify({status: 0, body: {measuregrps: [
        {date: 100000, measures: [{type: 1, value: 90000, unit: -3}]}
    ]}}));
assert.equal((await handler(null, start - 86400 * 60, all)).success, false);
assert.equal(getSettings().withings.lastUpdate, lastUpdate);
assert.equal(database.db.prepare('SELECT weight FROM biometric_weight WHERE date = 100000').get().weight, 90);
assert.equal(database.db.prepare('SELECT COUNT(*) AS count FROM BIOMETRIC_SLEEP').get().count, previousSleepCount);
let sleepCalls = 0;
const partialStart = start - 86400 * 60;
globalThis.fetch = async (url, options) => {
    if (!String(url).endsWith('/v2/sleep')) {
        return new Response(JSON.stringify({status: 0, body: {measuregrps: [
            {date: 100000, measures: [{type: 1, value: 90000, unit: -3}]}
        ]}}));
    }
    sleepCalls++;
    if (sleepCalls === 1) {
        return new Response(JSON.stringify({status: 0, body: {series: [
            {startdate: partialStart + 100, enddate: partialStart + 200, state: 2}
        ]}}));
    }
    assert.equal(database.db.prepare('SELECT COUNT(*) AS count FROM BIOMETRIC_SLEEP WHERE start = ?').get(partialStart + 100).count, 1);
    return new Response('failure', {status: 500});
};
assert.equal((await handler(null, partialStart, all)).success, false);
assert.equal(sleepCalls, 2);
assert.equal(getSettings().withings.lastUpdate, lastUpdate);
assert.equal(database.db.prepare('SELECT weight FROM biometric_weight WHERE date = 100000').get().weight, 90);
assert.equal(database.db.prepare('SELECT COUNT(*) AS count FROM BIOMETRIC_SLEEP WHERE start = ?').get(partialStart + 100).count, 1);
let measureCalls = 0;
globalThis.fetch = async (url, options) => {
    assert.ok(String(url).endsWith('/measure'));
    const params = new URLSearchParams(options.body);
    measureCalls++;
    if (measureCalls === 1) {
        return new Response(JSON.stringify({status: 0, body: {more: 1, offset: 42, measuregrps: [
            {date: 200000, measures: [{type: 1, value: 71000, unit: -3}]}
        ]}}));
    }
    assert.equal(params.get('offset'), '42');
    assert.equal(database.db.prepare('SELECT weight FROM biometric_weight WHERE date = 200000').get().weight, 71);
    return new Response('failure', {status: 500});
};
assert.equal((await handler(null, start, all)).success, false);
assert.equal(measureCalls, 2);
assert.equal(database.db.prepare('SELECT weight FROM biometric_weight WHERE date = 200000').get().weight, 71);
assert.equal(getSettings().withings.lastUpdate, lastUpdate);
rmSync(database.settingsPath, {force: true});
database.cleanup();
console.log('Withings manual import checks passed');
