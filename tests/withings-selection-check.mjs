import assert from 'node:assert/strict';
import {rmSync} from 'node:fs';
import {openTestDatabaseModule} from './database-test-support.mjs';

const database = await openTestDatabaseModule();
const {handlers} = await import('electron');
const {getSettings, updateSetting} = await import('../dist/src/main_process/features/settings/settings.js');
const {registerWithingsIpc} = await import('../dist/src/main_process/features/withings/withings.ipc.js');
updateSetting('withings', 'oauth', {client_id: 'client', client_secret: 'secret'});
updateSetting('withings', 'token', {
    user_id: '1', access_token: 'token', refresh_token: 'refresh', expires_at: Math.floor(Date.now() / 1000) + 3600
});
updateSetting('withings', 'lastUpdate', 123);
registerWithingsIpc();
const handler = handlers.get('withings-fetch-weight');
const latest = new Date();
latest.setHours(0, 0, 0, 0);
latest.setDate(latest.getDate() - 7);
const start = Math.floor(latest.getTime() / 1000);
let run = 0;
let requests = [];
globalThis.fetch = async (url, options) => {
    const params = new URLSearchParams(options.body);
    requests.push({url: String(url), params});
    const body = String(url).endsWith('/v2/sleep')
        ? {series: [{startdate: Number(params.get('startdate')) + 10, enddate: Number(params.get('startdate')) + 20, state: run % 5}]}
        : {measuregrps: [{date: 10000 + run, measures: [
            {type: 1, value: 80000, unit: -3},
            {type: 9, value: 80, unit: 0},
            {type: 10, value: 120, unit: 0}
        ]}]};
    return new Response(JSON.stringify({status: 0, body}));
};

const selections = [
    {weight: true, bloodPressure: false, sleep: false},
    {weight: false, bloodPressure: true, sleep: false},
    {weight: true, bloodPressure: true, sleep: false},
    {weight: false, bloodPressure: false, sleep: true},
    {weight: true, bloodPressure: false, sleep: true},
    {weight: false, bloodPressure: true, sleep: true}
];
for (const selection of selections) {
    run++;
    requests = [];
    const previousSleep = database.db.prepare('SELECT type FROM BIOMETRIC_SLEEP WHERE start = ?').get(start + 10)?.type;
    const result = await handler(null, start, selection);
    assert.equal(result.success, true);
    const measures = requests.filter(request => request.url.endsWith('/measure'));
    const sleepRequests = requests.filter(request => request.url.endsWith('/v2/sleep'));
    assert.equal(measures.length, selection.weight || selection.bloodPressure ? 1 : 0);
    assert.equal(sleepRequests.length > 0, selection.sleep);
    if (measures.length) {
        assert.equal(measures[0].params.get('meastypes'),
            [...(selection.weight ? [1] : []), ...(selection.bloodPressure ? [9, 10] : [])].join(','));
    }
    assert.equal(!!database.db.prepare('SELECT date FROM biometric_weight WHERE date = ?').get(10000 + run), selection.weight);
    assert.equal(!!database.db.prepare('SELECT date FROM BIOMETRIC_BLOOD_PRESSURE WHERE date = ?').get(10000 + run), selection.bloodPressure);
    const actualSleep = database.db.prepare('SELECT type FROM BIOMETRIC_SLEEP WHERE start = ?').get(start + 10)?.type;
    assert.equal(actualSleep, selection.sleep ? run % 5 : previousSleep);
    assert.equal(getSettings().withings.lastUpdate, 123);
}
const count = requests.length;
assert.equal((await handler(null, start, {weight: false, bloodPressure: false, sleep: false})).success, false);
assert.equal((await handler(null, start, {weight: true})).success, false);
assert.equal(requests.length, count);
rmSync(database.settingsPath, {force: true});
database.cleanup();
console.log('Withings selection checks passed');
