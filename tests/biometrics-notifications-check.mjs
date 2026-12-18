import assert from 'node:assert/strict';
import {openTestDatabaseModule} from './database-test-support.mjs';

const database = await openTestDatabaseModule();
const {windows} = await import('electron');
const events = [];
windows.push({
    isDestroyed: () => false,
    webContents: {
        isDestroyed: () => false,
        send: (channel, kind) => events.push({channel, kind,
            weights: database.db.prepare('SELECT COUNT(*) AS n FROM biometric_weight').get().n,
            sleep: database.db.prepare('SELECT COUNT(*) AS n FROM biometric_sleep').get().n})
    }
});
const {upsertBiometricWeights, upsertBiometricBloodPressure, saveWithingsSleep} = await import('../dist/src/main_process/features/biometrics/biometrics.ipc.js');
upsertBiometricWeights([]);
saveWithingsSleep([], 1, 5);
assert.equal(events.length, 0);
upsertBiometricWeights([{date: 1, weight: 70}]);
assert.deepEqual(events.at(-1), {channel: 'biometric-data-changed', kind: 'weight', weights: 1, sleep: 0});
saveWithingsSleep([{start: 2, end: 3, type: 1}], 1, 5);
assert.deepEqual(events.at(-1), {channel: 'biometric-data-changed', kind: 'sleep', weights: 1, sleep: 1});
const previous = events.length;
assert.throws(() => saveWithingsSleep([{start: 2, end: 3, type: 99}], 1, 5));
assert.equal(events.length, previous);
assert.equal(database.db.prepare('SELECT COUNT(*) AS n FROM biometric_sleep').get().n, 1);
saveWithingsSleep([], 1, 5);
assert.deepEqual(events.at(-1), {channel: 'biometric-data-changed', kind: 'sleep', weights: 1, sleep: 0});
upsertBiometricBloodPressure([{date: 10, systolic: 120, diastolic: 80}]);
upsertBiometricBloodPressure([{date: 10, systolic: 125, diastolic: 82}]);
assert.deepEqual(events.at(-1), {channel: 'biometric-data-changed', kind: 'bloodPressure', weights: 1, sleep: 0});
assert.equal(database.db.prepare('SELECT COUNT(*) AS n FROM BIOMETRIC_BLOOD_PRESSURE').get().n, 1);
assert.equal(database.db.prepare('SELECT systolic FROM BIOMETRIC_BLOOD_PRESSURE WHERE date = 10').get().systolic, 125);
database.cleanup();
console.log('Biometric notification checks passed');
