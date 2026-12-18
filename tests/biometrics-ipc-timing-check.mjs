import assert from 'node:assert/strict';
import {openTestDatabaseModule} from './database-test-support.mjs';

const database = await openTestDatabaseModule();
const {handlers} = await import('electron');
const {registerBiometricsIpc} = await import('../dist/src/main_process/features/biometrics/biometrics.ipc.js');
registerBiometricsIpc();
database.db.prepare('INSERT INTO BIOMETRIC_SLEEP (start, end, type) VALUES (?, ?, ?)').run(1234567, 1234667, 1);
const logs = [];
const originalLog = console.log;
const originalError = console.error;
try {
    console.log = message => logs.push(message);
    console.error = () => {};
    const sleep = await handlers.get('get-biometric-sleep')();
    assert.equal(sleep.length, 1);
    assert.ok(logs.some(message => /get-biometric-sleep: .* ms; 1 rows/.test(message)));
    assert.ok(logs.every(message => !message.includes('1234567')));
    database.db.exec('DROP TABLE BIOMETRIC_SLEEP');
    await assert.rejects(handlers.get('get-biometric-sleep')());
    assert.ok(logs.some(message => /get-biometric-sleep: .* ms; failed/.test(message)));
} finally {
    console.log = originalLog;
    console.error = originalError;
    database.cleanup();
}