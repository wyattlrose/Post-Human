import assert from 'node:assert/strict';
import {rmSync} from 'node:fs';
import {openTestDatabaseModule} from './database-test-support.mjs';

const database = await openTestDatabaseModule();
const {handlers} = await import('electron');
const {getSettings, updateSetting} = await import('../dist/src/main_process/features/settings/settings.js');
const {registerWithingsIpc} = await import('../dist/src/main_process/features/withings/withings.ipc.js');
const {registerBiometricsIpc} = await import('../dist/src/main_process/features/biometrics/biometrics.ipc.js');
const previous = Math.floor(Date.now() / 1000) - 7200;
updateSetting('withings', 'oauth', {client_id: 'client', client_secret: 'secret'});
updateSetting('withings', 'token', {user_id: '1', access_token: 'token', refresh_token: 'refresh', expires_at: previous + 10800});
updateSetting('withings', 'lastUpdate', previous);
registerWithingsIpc();
registerBiometricsIpc();
let measureTypes;
globalThis.fetch = async (url, options) => {
    const params = new URLSearchParams(options.body);
    let body;
    if (String(url).endsWith('/measure')) {
        measureTypes = params.get('meastypes');
        body = {measuregrps: [{date: previous + 100, model: 'Watch', measures: [{type: 11, value: 70, unit: 0}]}]};
    } else if (params.get('data_fields') === 'hr') {
        body = {series: [{model: 'Sleep', hr: {[previous + 200]: 60}}]};
    } else {
        body = {series: []};
    }
    return new Response(JSON.stringify({status: 0, body}));
};
const run = () => handlers.get('withings-sync-startup')();
let result = await run();
assert.equal(measureTypes, '1,9,10,11');
assert.equal(result.missingHeartRateModel, 'Watch');
assert.equal(getSettings().withings.lastUpdate, previous);
assert.equal(handlers.get('create-heart-rate-source')(null, 'Withings', 'Watch', 1), true);
result = await run();
assert.equal(result.missingHeartRateModel, 'Sleep');
assert.equal(getSettings().withings.lastUpdate, previous);
assert.equal(handlers.get('create-heart-rate-source')(null, 'Withings', 'Sleep', 2), true);
result = await run();
assert.equal(result.success, true);
assert.ok(getSettings().withings.lastUpdate > previous);
assert.equal(database.db.prepare('SELECT COUNT(*) AS n FROM BIOMETRIC_HEART_RATE').get().n, 2);
rmSync(database.settingsPath, {force: true});
database.cleanup();
console.log('Withings heart-rate startup checks passed');
