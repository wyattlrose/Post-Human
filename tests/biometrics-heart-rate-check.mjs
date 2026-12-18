import assert from 'node:assert/strict';
import {openTestDatabaseModule} from './database-test-support.mjs';

const database = await openTestDatabaseModule();
const {upsertBiometricHeartRate} = await import('../dist/src/main_process/features/biometrics/biometrics.ipc.js');
database.db.exec(`INSERT INTO BIOMETRIC_SOURCE (SOURCE_ID, BRAND, MODEL, PRIORITY) VALUES
    (1, 'Withings', 'Sleep', 1), (2, 'Withings', 'Watch', 2), (3, 'Other', 'Watch', 2)`);
assert.equal(upsertBiometricHeartRate([{date: 10, rate: 60, source: 1}]), 1);
assert.equal(upsertBiometricHeartRate([{date: 10, rate: 61, source: 1}]), 0);
assert.equal(upsertBiometricHeartRate([{date: 10, rate: 70, source: 2}]), 1);
assert.equal(upsertBiometricHeartRate([{date: 10, rate: 80, source: 3}]), 0);
assert.deepEqual({...database.db.prepare('SELECT RATE, SOURCE FROM BIOMETRIC_HEART_RATE WHERE DATE = 10').get()},
    {RATE: 70, SOURCE: 2});
assert.throws(() => upsertBiometricHeartRate([{date: 11, rate: 65, source: 1}, {date: 12, rate: -1, source: 1}]));
assert.equal(database.db.prepare('SELECT COUNT(*) AS n FROM BIOMETRIC_HEART_RATE').get().n, 1);
database.cleanup();
console.log('Biometric heart-rate checks passed');
