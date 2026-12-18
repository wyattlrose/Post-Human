import assert from 'node:assert/strict';
import {openTestDatabaseModule} from './database-test-support.mjs';

const database = await openTestDatabaseModule();
const {windows, handlers} = await import('electron');
const events = [];
windows.push({
    isDestroyed: () => false,
    webContents: {
        isDestroyed: () => false,
        send: (channel, kind) => events.push({
            channel, kind,
            count: database.db.prepare('SELECT COUNT(*) AS count FROM BIOMETRIC_MEASUREMENT_PROGRESS').get().count
        })
    }
});
const {MEASUREMENTS} = await import('../dist/src/shared/measurements.js');
const {registerBiometricsIpc} = await import('../dist/src/main_process/features/biometrics/biometrics.ipc.js');
registerBiometricsIpc();
const save = handlers.get('save-biometric-measurement');
const get = handlers.get('get-biometric-measurements');
const today = new Date();
today.setHours(0, 0, 0, 0);
const date = today.getTime() / 1000;
const row = Object.fromEntries([['DATE', date], ...MEASUREMENTS.map(([key]) => [key, null])]);
row.WAIST = 80.25;
assert.equal(save(null, row), true);
assert.deepEqual(events.at(-1), {channel: 'biometric-data-changed', kind: 'measurements', count: 1});
let saved = await get();
assert.equal(saved[0].WAIST, 80.25);
assert.equal(saved[0].HIP, null);
row.WAIST = null;
row.HIP = 99.5;
assert.equal(save(null, row), true);
saved = await get();
assert.equal(saved.length, 1);
assert.equal(saved[0].WAIST, null);
assert.equal(saved[0].HIP, 99.5);
const previousEvents = events.length;
for (const invalid of [
    {...row, HIP: -1}, {...row, HIP: 0}, {...row, HIP: Infinity}, {...row, HIP: '99'},
    {...row, HIP: null}, {...row, DATE: date + 60}, {...row, DATE: NaN}, {...row, HIP: undefined}
]) assert.equal(save(null, invalid), false);
assert.equal(events.length, previousEvents);
assert.equal((await get())[0].HIP, 99.5);
database.cleanup();
console.log('Measurement save checks passed');
