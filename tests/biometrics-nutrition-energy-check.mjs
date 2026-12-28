import assert from 'node:assert/strict';
import {openTestDatabaseModule} from './database-test-support.mjs';

const database = await openTestDatabaseModule();
try {
    const {handlers} = await import('electron');
    const {registerBiometricsIpc} = await import('../dist/src/main_process/features/biometrics/biometrics.ipc.js');
    database.db.prepare('insert into NUTRITION (DATE, ENERGY, PROTEIN, FAT, CARB) values (?, ?, ?, ?, ?)')
        .run(100, 2000, 100, 50, 250);
    database.db.prepare('insert into NUTRITION (DATE) values (?)').run(200);
    registerBiometricsIpc();
    const rows = await handlers.get('get-biometric-nutrition')();
    assert.deepEqual(rows, [
        {date: 100, energy: 2000, protein: 100, fat: 50, carbs: 250},
        {date: 200, energy: null, protein: null, fat: null, carbs: null}
    ]);
} finally {
    database.cleanup();
}
console.log('Biometrics nutrition energy checks passed');
