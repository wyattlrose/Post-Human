import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {NUTRITION_COLUMNS} from '../dist/src/main_process/features/cronometer/nutrition-columns.js';
import {openTestDatabaseModule} from './database-test-support.mjs';

const databaseModule = await openTestDatabaseModule();
const db = new DatabaseSync(':memory:');
databaseModule.initializeDatabase(db);
db.exec('INSERT INTO biometric_weight VALUES (81, 1), (82, 2)');
assert.deepEqual(
    db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name COLLATE NOCASE").all().map(row => row.name.toUpperCase()),
    ['BIOMETRIC_BLOOD_PRESSURE', 'BIOMETRIC_HEART_RATE', 'BIOMETRIC_MEASUREMENT_PROGRESS', 'BIOMETRIC_SLEEP', 'BIOMETRIC_SLEEP_TYPE', 'BIOMETRIC_SOURCE', 'BIOMETRIC_WEIGHT', 'CURRENT_EFFORT',
        'DIARY_ENTRIES', 'EFFORT_TYPE', 'HABIT', 'HABIT_CATEGORY', 'HABIT_TRACKING', 'NUTRITION',
        'PROGRESS_ANGLE', 'PROGRESS_PHOTO', 'PROGRESS_POSE', 'PROGRESS_POSE_ANGLE']
);
assert.deepEqual(db.prepare('SELECT weight, date FROM biometric_weight ORDER BY date').all().map(row => [row.weight, row.date]), [[81, 1], [82, 2]]);
assert.equal(db.prepare('PRAGMA table_info(biometric_weight)').all().find(column => column.name === 'date').pk, 1);
assert.equal(db.prepare('PRAGMA table_info(BIOMETRIC_BLOOD_PRESSURE)').all().find(column => column.name === 'date').pk, 1);
assert.equal(db.prepare('PRAGMA table_info(BIOMETRIC_HEART_RATE)').all().find(column => column.name === 'DATE').pk, 1);
assert.deepEqual(db.prepare('PRAGMA table_info(BIOMETRIC_MEASUREMENT_PROGRESS)').all().map(column => column.name), [
    'DATE', 'LEFT_CALF', 'RIGHT_CALF', 'LEFT_THIGH', 'RIGHT_THIGH', 'HIP', 'WAIST',
    'ABDOMEN', 'CHEST', 'SHOULDER', 'RIGHT_UPPER_ARM', 'LEFT_UPPER_ARM', 'RIGHT_FOREARM', 'LEFT_FOREARM', 'NECK'
]);
assert.throws(() => db.prepare('INSERT INTO BIOMETRIC_HEART_RATE VALUES (1, 70, 999)').run());
assert.deepEqual(db.prepare('PRAGMA table_info(NUTRITION)').all().map(column => column.name), NUTRITION_COLUMNS.map(([name]) => name));
assert.equal(db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
assert.deepEqual(db.prepare('SELECT type, label FROM BIOMETRIC_SLEEP_TYPE ORDER BY type').all().map(row => [row.type, row.label]), [
    [0, 'Sleep state awake'], [1, 'Sleep state light'], [2, 'Sleep state deep'],
    [3, 'Sleep state rem'], [4, 'Sleep manual']
]);
assert.throws(() => db.prepare('INSERT INTO BIOMETRIC_SLEEP (start, end, type) VALUES (1, 2, 5)').run());
assert.deepEqual(db.prepare('SELECT "TEXT" FROM EFFORT_TYPE ORDER BY "KEY"').all().map(row => row.TEXT), ['Bulk', 'Cut', 'Maintain']);
db.exec(`UPDATE EFFORT_TYPE SET "TEXT" = 'Custom' WHERE "KEY" = 1`);
databaseModule.initializeDatabase(db);
assert.equal(db.prepare('SELECT "TEXT" FROM EFFORT_TYPE WHERE "KEY" = 1').get().TEXT, 'Custom');
assert.equal(db.prepare('SELECT COUNT(*) AS count FROM biometric_weight').get().count, 2);
db.close();
databaseModule.cleanup();
console.log('Database schema checks passed');
