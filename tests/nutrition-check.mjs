import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {NUTRITION_COLUMNS} from '../dist/src/main_process/features/cronometer/nutrition-columns.js';
import {importNutrition, nutritionDate} from '../dist/src/main_process/features/cronometer/nutrition.js';
import {validateExportDateRange} from '../dist/src/main_process/features/cronometer/cronometer.server.js';
import {openTestDatabaseModule} from './database-test-support.mjs';

const databaseModule = await openTestDatabaseModule();
const db = new DatabaseSync(':memory:');
databaseModule.initializeDatabase(db);
const headers = NUTRITION_COLUMNS.map(([, header]) => header);
const row = (date, value = '1.5') => headers.map((_, i) => i === 0 ? date : value);
const result = (...rows) => ({columns: headers, rows});
const start = '2020-01-01', end = '2026-11-14';
validateExportDateRange(start, end);
assert.throws(() => validateExportDateRange(end, start));
assert.throws(() => nutritionDate('2026-02-30'));
assert.equal(importNutrition(db, [result(row('2026-01-01'), row('2026-01-02', '0'))], start, end), 2);
let records = db.prepare('SELECT DATE, ENERGY, PROTEIN FROM NUTRITION ORDER BY DATE').all();
assert.equal(records[0].DATE, Date.UTC(2026, 0, 1) / 1000);
assert.equal(records[0].ENERGY, 1.5);
assert.equal(records[1].PROTEIN, 0);

const reversed = {columns: [...headers].reverse(), rows: [row('2026-01-01', '').reverse()]};
assert.equal(importNutrition(db, [reversed], start, end), 1);
records = db.prepare('SELECT DATE, ENERGY, PROTEIN FROM NUTRITION ORDER BY DATE').all();
assert.equal(records[0].ENERGY, null);
assert.equal(records[1].ENERGY, 0);

assert.throws(() => importNutrition(db, [result(row('2026-01-01', '8'), row('2026-01-03', 'invalid'))], start, end));
assert.throws(() => importNutrition(db, [result(row('2026-01-03'), row('2026-01-03'))], start, end));
assert.throws(() => importNutrition(db, [{columns: headers.slice(1), rows: []}], start, end));
assert.throws(() => importNutrition(db, [result(row('2019-12-31'))], start, end));
db.exec(`CREATE TRIGGER reject_nutrition BEFORE INSERT ON NUTRITION
    WHEN NEW.DATE = ${nutritionDate('2026-01-04')} BEGIN SELECT RAISE(ABORT, 'test'); END`);
assert.throws(() => importNutrition(db, [result(row('2026-01-03'), row('2026-01-04'))], start, end));
assert.equal(db.prepare('SELECT ENERGY FROM NUTRITION WHERE DATE = ?').get(nutritionDate('2026-01-01')).ENERGY, null);
assert.equal(db.prepare('SELECT COUNT(*) AS count FROM NUTRITION').get().count, 2);
assert.equal(importNutrition(db, [result()], start, end), 0);
db.close();
databaseModule.cleanup();
console.log('Nutrition checks passed');
