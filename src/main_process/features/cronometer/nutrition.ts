import type {DatabaseSync} from 'node:sqlite';
import type {CronometerExport} from './cronometer.server.js';
import {NUTRITION_COLUMNS} from './nutrition-columns.js';
import {parseUtcIsoDate} from '../../../shared/date.js';

const columns = NUTRITION_COLUMNS.map(([name]) => name);
const headers = NUTRITION_COLUMNS.map(([, header]) => header);
const quote = (name: string) => `"${name}"`;

/** Parse an ISO calendar date to UTC seconds, rejecting invalid and normalized dates. */
export function nutritionDate(value: string): number {
    const milliseconds = parseUtcIsoDate(value);
    if (milliseconds === null || value.startsWith('0000')) {
        throw new Error(`Invalid nutrition date: ${value}`);
    }
    return milliseconds / 1000;
}

/** Validate every chunk before starting the transaction, then upsert the complete import atomically. */
export function importNutrition(db: DatabaseSync, responses: CronometerExport[], startDate: string, endDate: string): number {
    const min = nutritionDate(startDate)
    const max = nutritionDate(endDate);
    const seen = new Set<number>();
    const records: (number | null)[][] = [];
    for (const result of responses) {
        if (headers.some(header => !result.columns.includes(header))) {
            throw new Error('Cronometer import response was missing one of the expected headers.');
        }
        const indices = headers.map(header => result.columns.indexOf(header));
        for (const row of result.rows) {
            if (row.length !== result.columns.length) throw new Error('Invalid nutrition import row.');
            const date = nutritionDate(row[indices[0]].trim());
            if (date < min || date > max || seen.has(date)) throw new Error('Duplicate or out-of-range nutrition date.');
            seen.add(date);
            const values = indices.slice(1).map(index => {
                const text = row[index].trim();
                if (!text) return null;
                if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(text) || !Number.isFinite(Number(text))) {
                    throw new Error('Invalid numeric value in nutrition import.');
                }
                return Number(text);
            });
            records.push([date, ...values]);
        }
    }
    const statement = db.prepare(`INSERT INTO NUTRITION (${columns.map(quote).join(', ')})
        VALUES (${columns.map(() => '?').join(', ')})
        ON CONFLICT(DATE) DO UPDATE SET ${columns.slice(1).map(name => `${quote(name)} = excluded.${quote(name)}`).join(', ')}`);
    db.exec('BEGIN');
    try {
        for (const record of records) statement.run(...record);
        db.exec('COMMIT');
    } catch (error) {
        db.exec('ROLLBACK');
        throw error;
    }
    return records.length;
}
