import {ipcMain} from 'electron';
import {db} from '../database/db.js';
import type {
    BiometricBloodPressure,
    BiometricEffort,
    BiometricHeartRate,
    BiometricNutrition,
    BiometricSleep,
    BiometricWeight,
    EffortType,
    EffortUpdate
} from '../../../shared/types/index.js';
import {notifyBiometricDataChanged} from './biometric-events.js';
import {MEASUREMENTS} from '../../../shared/measurements.js';
import type {BiometricMeasurement} from '../../../shared/types/index.js';

export function saveBiometricMeasurement(value: unknown): boolean {
    if (!value || typeof value !== 'object') return false;
    const row = value as BiometricMeasurement;
    if (!Number.isSafeInteger(row.DATE) || row.DATE > Math.floor(Date.now() / 1000)) return false;
    const date = new Date(row.DATE * 1000);
    if (!Number.isFinite(date.getTime()) || date.getHours() !== 0 || date.getMinutes() !== 0 ||
        date.getSeconds() !== 0 || date.getMilliseconds() !== 0) return false;
    const values = MEASUREMENTS.map(([key]) => row[key]);
    if (!values.some(item => item !== null) ||
        values.some(item => item !== null && (typeof item !== 'number' || !Number.isFinite(item) || item <= 0))) return false;
    const columns = MEASUREMENTS.map(([key]) => key);
    try {
        db.prepare(`insert into biometric_measurement_progress (date, ${columns.join(', ')})
                    values (${columns.map(() => '?').concat('?').join(', ')}) on CONFLICT(date) DO
        update set ${columns.map(column => `${column} = excluded.${column}`).join(', ')}`)
            .run(row.DATE, ...values);
        notifyBiometricDataChanged('measurements');
        return true;
    } catch (error) {
        console.error('Error saving biometric measurements:', error);
        return false;
    }
}

/** Retain the existing reading unless the incoming source has strictly higher priority. */
export const upsertBiometricHeartRate = (readings: BiometricHeartRate[]): number => {
    const statement = db.prepare(`insert into biometric_heart_rate (date, rate, source)
                                  values (?, ?, ?) on CONFLICT(date) DO
    update set rate = excluded.RATE, source = excluded.SOURCE
    where (select PRIORITY from BIOMETRIC_SOURCE where SOURCE_ID = excluded.SOURCE)
        > (select PRIORITY from BIOMETRIC_SOURCE where SOURCE_ID = BIOMETRIC_HEART_RATE.SOURCE)`);
    let saved = 0;
    db.exec('BEGIN');
    try {
        for (const reading of readings) {
            if (!Number.isSafeInteger(reading.date) || !Number.isFinite(reading.rate) || reading.rate <= 0 ||
                !Number.isSafeInteger(reading.source)) throw new Error('Invalid heart-rate reading.');
            saved += Number(statement.run(reading.date, reading.rate, reading.source).changes);
        }
        db.exec('COMMIT');
    } catch (error) {
        db.exec('ROLLBACK');
        throw error;
    }
    if (saved) notifyBiometricDataChanged('heartRate');
    return saved;
};

/** Inserts weights, overwriting the weight of any row with the same date. Returns the number of rows written. */
export const upsertBiometricWeights = (weights: BiometricWeight[]): number => {
    const upsert = db.prepare(`insert into biometric_weight (weight, date)
                               values (?, ?) on CONFLICT(date) DO
    update set weight = excluded.weight`);
    db.exec('BEGIN');
    try {
        for (const {weight, date} of weights) upsert.run(weight, date);
        db.exec('COMMIT');
    } catch (e) {
        db.exec('ROLLBACK');
        throw e;
    }
    if (weights.length) notifyBiometricDataChanged('weight');
    return weights.length;
};

/** Insert or replace paired systolic and diastolic measurements at each timestamp. */
export const upsertBiometricBloodPressure = (readings: BiometricBloodPressure[]): number => {
    const statement = db.prepare(`insert into biometric_blood_pressure (date, systolic, diastolic)
                                  values (?, ?, ?) on CONFLICT(date) DO
    update set systolic = excluded.systolic, diastolic = excluded.diastolic`);
    db.exec('BEGIN');
    try {
        for (const reading of readings) statement.run(reading.date, reading.systolic, reading.diastolic);
        db.exec('COMMIT');
    } catch (error) {
        db.exec('ROLLBACK');
        throw error;
    }
    if (readings.length) notifyBiometricDataChanged('bloodPressure');
    return readings.length;
};

/** Replace one successfully fetched sleep window in a transaction. */
export const saveWithingsSleep = (sleep: BiometricSleep[], start: number, end: number): number => {
    const sleepStatement = db.prepare('INSERT OR IGNORE INTO BIOMETRIC_SLEEP (start, end, type) VALUES (?, ?, ?)');
    let saved = 0;
    let deleted = 0;
    db.exec('BEGIN');
    try {
        deleted = Number(db.prepare('delete from biometric_sleep where start >= ? and start < ?').run(start, end).changes);
        for (const item of sleep) saved += Number(sleepStatement.run(item.start, item.end, item.type).changes);
        db.exec('COMMIT');
    } catch (error) {
        db.exec('ROLLBACK');
        throw error;
    }
    if (deleted || saved) notifyBiometricDataChanged('sleep');
    return saved;
};

const EFFORT_SELECT = 'select effort_id, start_date, type, description from current_effort';

const toEffort = (row: any): BiometricEffort => ({
    effortId: row.EFFORT_ID,
    startDate: row.START_DATE,
    typeKey: row.TYPE,
    description: row.DESCRIPTION ?? ''
});

function timedRows<T>(name: string, query: () => T[]): T[] {
    let count: number | undefined;
    const rows = query();
    count = rows.length;
    return rows;
}

export const registerBiometricsIpc = () => {
    ipcMain.handle('create-heart-rate-source', (_event, brand: unknown, model: unknown, priority: unknown): boolean => {
        if (brand !== 'Withings' || typeof model !== 'string' || !model.trim() ||
            typeof priority !== 'number' || !Number.isSafeInteger(priority)) return false;
        db.prepare('INSERT OR IGNORE INTO BIOMETRIC_SOURCE (BRAND, MODEL, PRIORITY) VALUES (?, ?, ?)').run(brand, model.trim(), priority);
        return true;
    });

    ipcMain.handle('get-biometric-heart-rate', async (): Promise<BiometricHeartRate[]> => {
        try {
            return timedRows('get-biometric-heart-rate', () => db.prepare('select date as date, RATE as rate, source as source from BIOMETRIC_HEART_RATE order by date').all() as unknown as BiometricHeartRate[]);
        } catch (error) {
            console.error('Error fetching biometric heart rate:', error);
            throw error;
        }
    });

    ipcMain.handle('get-biometric-blood-pressure', async (): Promise<BiometricBloodPressure[]> => {
        try {
            return timedRows('get-biometric-blood-pressure', () => db.prepare('select date, systolic, diastolic from BIOMETRIC_BLOOD_PRESSURE order by date').all() as unknown as BiometricBloodPressure[]);
        } catch (error) {
            console.error('Error fetching biometric blood pressure:', error);
            throw error;
        }
    });

    ipcMain.handle('get-biometric-sleep', async (): Promise<BiometricSleep[]> => {
        try {
            return timedRows('get-biometric-sleep', () => db.prepare('select start, end, type from biometric_sleep order by start, end, type').all() as unknown as BiometricSleep[]);
        } catch (error) {
            console.error('Error fetching biometric sleep:', error);
            throw error;
        }
    });

    ipcMain.handle('get-biometric-nutrition', async (): Promise<BiometricNutrition[]> => {
        try {
            return timedRows('get-biometric-nutrition', () => {
                const rows = db.prepare('select date, ENERGY, PROTEIN, FAT, CARB from NUTRITION order by date').all() as {
                    DATE: number; ENERGY: number | null; PROTEIN: number | null; FAT: number | null; CARB: number | null;
                }[];
                return rows.map(row => ({date: row.DATE, energy: row.ENERGY, protein: row.PROTEIN, fat: row.FAT, carbs: row.CARB}));
            });
        } catch (error) {
            console.error('Error fetching biometric nutrition:', error);
            throw error;
        }
    });

    ipcMain.handle('get-biometric-weight', async () => {
        try {
            return timedRows('get-biometric-weight', () => {
                const rows = db.prepare('select weight, date from biometric_weight order by date asc').all() as any[];
                return rows.map(row => ({weight: row.weight, date: row.date}));
            });
        } catch (e) {
            console.error('Error fetching biometric weight:', e);
            throw e;
        }
    });

    ipcMain.handle('get-biometric-measurements', async () => {
        try {
            return timedRows('get-biometric-measurements', () => db.prepare('select * from biometric_measurement_progress order by date').all());
        } catch (error) {
            console.error('Error fetching biometric measurements:', error);
            throw error;
        }
    });

    ipcMain.handle('save-biometric-measurement', (_event, measurement: unknown) => saveBiometricMeasurement(measurement));

    ipcMain.handle('get-effort-types', async () => {
        try {
            return timedRows('get-effort-types', () => {
                const rows = db.prepare('select "KEY", "TEXT" from effort_type order by "KEY"').all() as any[];
                return rows.map((row): EffortType => ({key: row.KEY, text: row.TEXT}));
            });
        } catch (e) {
            console.error('Error fetching effort types:', e);
            return [];
        }
    });

    ipcMain.handle('get-biometric-efforts', async () => {
        try {
            return timedRows('get-biometric-efforts', () => {
                const rows = db.prepare(`${EFFORT_SELECT} ORDER BY START_DATE ASC, EFFORT_ID ASC`).all() as any[];
                return rows.map(toEffort);
            });
        } catch (e) {
            console.error('Error fetching biometric efforts:', e);
            return [];
        }
    });

    ipcMain.handle('create-biometric-effort', async (_event, startDate: number, typeKey: number, description: string) => {
        try {
            const result = db.prepare('insert into current_effort (start_date, type, description) values (?, ?, ?)')
                .run(startDate, typeKey, description);
            return toEffort(db.prepare(`${EFFORT_SELECT} WHERE EFFORT_ID = ?`).get(result.lastInsertRowid));
        } catch (e) {
            console.error('Error creating biometric effort:', e);
            return null;
        }
    });

    ipcMain.handle('update-biometric-effort', async (_event, effortId: number, update: EffortUpdate) => {
        const columns: Record<keyof EffortUpdate, string> = {
            startDate: 'START_DATE',
            typeKey: 'TYPE',
            description: 'DESCRIPTION'
        };
        const entries = (Object.keys(columns) as (keyof EffortUpdate)[]).filter(k => update[k] !== undefined);
        if (!entries.length) return false;
        try {
            const sets = entries.map(k => `${columns[k]} = ?`).join(', ');
            const result = db.prepare(`update current_effort
                                       set ${sets}
                                       where effort_id = ?`)
                .run(...entries.map(k => update[k] as number | string), effortId);
            return result.changes > 0;
        } catch (e) {
            console.error('Error updating biometric effort:', e);
            return false;
        }
    });
};
