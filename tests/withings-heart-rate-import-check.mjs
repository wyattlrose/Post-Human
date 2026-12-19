import assert from 'node:assert/strict';
import {rmSync} from 'node:fs';
import {openTestDatabaseModule} from './database-test-support.mjs';

const database = await openTestDatabaseModule();
const {handlers} = await import('electron');
const {updateSetting} = await import('../dist/src/main_process/features/settings/settings.js');
const {registerWithingsIpc} = await import('../dist/src/main_process/features/withings/withings.ipc.js');
const {registerBiometricsIpc} = await import('../dist/src/main_process/features/biometrics/biometrics.ipc.js');
updateSetting('withings', 'oauth', {client_id: 'client', client_secret: 'secret'});
updateSetting('withings', 'token', {user_id: '1', access_token: 'token', refresh_token: 'refresh',
    expires_at: Math.floor(Date.now() / 1000) + 3600});
registerWithingsIpc();
registerBiometricsIpc();
const latest = new Date();
latest.setHours(0, 0, 0, 0);
latest.setDate(latest.getDate() - 7);
const start = Math.floor(latest.getTime() / 1000);
globalThis.fetch = async (url, options) => {
    const params = new URLSearchParams(options.body);
    const body = params.get('action') === 'getintradayactivity'
        ? {series: {[start + 20]: {heart_rate: 81, model: 'Activite Steel HR'}}}
        : String(url).endsWith('/v2/heart')
        ? {series: [{timestamp: start + 10, model: 94, heart_rate: 80}]}
        : String(url).endsWith('/v2/sleep')
        ? {series: [{model: 'Sleep', hr: {[Number(params.get('startdate')) + 10]: 55}}]}
        : {measuregrps: [{date: start + 10, model: 'Watch', measures: [{type: 11, value: 70, unit: 0}]}]};
    return new Response(JSON.stringify({status: 0, body}));
};
const run = () => handlers.get('withings-fetch-weight')(null, start,
    {weight: false, bloodPressure: false, sleep: false, heartRate: true});
let result = await run();
assert.equal(result.missingHeartRateModel, 'Watch');
assert.equal(handlers.get('create-heart-rate-source')(null, 'Withings', 'Watch', 1), true);
result = await run();
assert.equal(result.missingHeartRateModel, 'Sleep');
assert.equal(handlers.get('create-heart-rate-source')(null, 'Withings', 'Sleep', 2), true);
result = await run();
assert.equal(result.missingHeartRateModel, 'Model ID 94');
assert.equal(handlers.get('create-heart-rate-source')(null, 'Withings', 'Model ID 94', 3), true);
result = await run();
assert.equal(result.missingHeartRateModel, 'Activite Steel HR');
assert.equal(handlers.get('create-heart-rate-source')(null, 'Withings', 'Activite Steel HR', 4), true);
result = await run();
assert.equal(result.success, true);
assert.deepEqual({...database.db.prepare('SELECT RATE, SOURCE FROM BIOMETRIC_HEART_RATE WHERE DATE = ?').get(start + 10)},
    {RATE: 80, SOURCE: 3});
assert.deepEqual({...database.db.prepare('SELECT RATE, SOURCE FROM BIOMETRIC_HEART_RATE WHERE DATE = ?').get(start + 20)},
    {RATE: 81, SOURCE: 4});
assert.equal((await handlers.get('get-biometric-heart-rate')()).length > 0, true);
rmSync(database.settingsPath, {force: true});
database.cleanup();
console.log('Withings heart-rate import checks passed');
