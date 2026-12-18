import {ipcMain} from 'electron';
import {getSettings, updateSetting} from '../settings/settings.js';
import {importNutrition, nutritionDate} from './nutrition.js';
import {db} from '../database/db.js';
import {notifyBiometricDataChanged} from '../biometrics/biometric-events.js';
import {DATE_FORMATS, formatLocalIsoDate} from '../../../shared/date.js';
import {
    authenticateCronometer,
    CronometerAuthenticationError,
    CronometerExport,
    CronometerExportError,
    CronometerSession,
    CRONOMETER_EXPORT_TYPES,
    exportCronometerData
} from './cronometer.server.js';
import type {
    CronometerAuthResult,
    CronometerExportResult,
    CronometerImportResult,
    CronometerExportType,
    CronometerStatus
} from '../../../shared/types/index.js';

export interface CronometerCredentials {
    username: string;
    password: string;
}

let reauthenticatePromise: Promise<CronometerSession> | null = null;

const getStoredSession = (): CronometerSession | null => {
    const session = getSettings().cronometer?.session;
    if (!session?.cookies || !session.user_id) return null;
    return {cookies: session.cookies, userId: session.user_id};
}

const saveSession = (session: CronometerSession) => {
    if (!updateSetting('cronometer', 'session', {
        user_id: session.userId,
        cookies: session.cookies,
        authenticated_at: Math.floor(Date.now() / 1000)
    })) throw new Error('Could not save the Cronometer session.');
}

const clearSession = () => {
    if (!updateSetting('cronometer', 'session', {})) throw new Error('Could not clear the Cronometer session.');
}

// Logs in with explicit credentials and stores both the credentials and the resulting session
export const authenticateCronometerUser = async (credentials: CronometerCredentials): Promise<CronometerSession> => {
    const username = credentials.username.trim();
    if (!username || !credentials.password) {
        throw new CronometerAuthenticationError('credentials');
    }
    const session = await authenticateCronometer(username, credentials.password);
    const old = getSettings().cronometer?.credentials;
    if (old?.username !== username || old?.password !== credentials.password) clearSession();
    if (!updateSetting('cronometer', 'credentials', {username, password: credentials.password})) {
        throw new Error('Could not save Cronometer credentials.');
    }
    saveSession(session);
    return session;
}

// Logs in again with the stored credentials.
const reauthenticate = (): Promise<CronometerSession> => {
    if (reauthenticatePromise) return reauthenticatePromise;

    reauthenticatePromise = (async () => {
        const credentials = getSettings().cronometer?.credentials;
        if (!credentials?.username || !credentials.password) {
            throw new Error('Cronometer username and password are not configured.');
        }
        const session = await authenticateCronometer(credentials.username, credentials.password);
        saveSession(session);
        return session;
    })().finally(() => {
        reauthenticatePromise = null;
    });
    return reauthenticatePromise;
}

// Exports with the stored session, logging in again once if the session is missing or has expired
export const exportCronometer = async (type: CronometerExportType, startDate: string, endDate: string): Promise<CronometerExport> => {
    const storedSession = getStoredSession();
    if (!storedSession) {
        return exportCronometerData(await reauthenticate(), type, startDate, endDate);
    }
    try {
        return await exportCronometerData(storedSession, type, startDate, endDate);
    } catch (error) {
        if (!(error instanceof CronometerExportError) || error.reason !== 'session') throw error;
        clearSession();
        return exportCronometerData(await reauthenticate(), type, startDate, endDate);
    }
}

const errorMessage = (error: unknown): string => error instanceof Error ? error.message : String(error);

let nutritionImportRunning = false;

/** Import the full requested range and persist it before recording its trigger time. */
export const importCronometerNutrition = async (startDate: string, triggeredAt = Date.now()): Promise<number> => {
    if (nutritionImportRunning) throw new Error('A Cronometer data import is already running.');
    nutritionImportRunning = true;
    try {
        const endDate = formatLocalIsoDate(new Date(triggeredAt));
        if (nutritionDate(startDate) > nutritionDate(endDate)) {
            throw new Error('Start date must not be after today.');
        }
        const result = await exportCronometer('daily_nutrition', startDate, endDate);
        const count = importNutrition(db, [result], startDate, endDate);
        if (count) notifyBiometricDataChanged('nutrition');
        if (!updateSetting('cronometer', 'import_time', Math.floor(triggeredAt / 1000))) {
            throw new Error('Nutrition was saved, but the import time could not be saved.');
        }
        return count;
    } finally {
        nutritionImportRunning = false;
    }
};

export const syncCronometerOnStartup = async (): Promise<void> => {
    const settings = getSettings().cronometer;
    if (!settings?.credentials?.username || !settings.credentials.password) {
        console.log("Cronometer Integration Startup: No user credentials, skipping.")
        return;
    }
    const now = Date.now();
    const last = settings.import_time;
    if (typeof last === 'number' && Number.isFinite(last) && ((now / 1000) - last) < 86400) {
        console.log("Cronometer Integration Startup: Recent import detected, skipping.")
        return;
    }
    const sevenDaysAgo = new Date(now);
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    const start = typeof last === 'number' && Number.isFinite(last) && last > 0 && last * 1000 < sevenDaysAgo.getTime() ? new Date(last * 1000) : sevenDaysAgo;
    try {
        console.log("Cronometer Integration Startup: Attempting import.")
        await importCronometerNutrition(formatLocalIsoDate(start), now);
        console.log("Cronometer Integration Startup: Import completed.")
    } catch (error) {
        console.error('Cronometer Integration Startup: Import failed:', errorMessage(error));
    }
};

const toAuthResult = (error: unknown): CronometerAuthResult => ({
    success: false,
    reason: error instanceof CronometerAuthenticationError ? error.reason : 'upstream',
    error: errorMessage(error)
});

export const registerCronometerIpc = () => {
    ipcMain.handle('cronometer-save-credentials', async (_event, username: unknown, password: unknown) => {
        if (typeof username !== 'string' || typeof password !== 'string') {
            return {success: false, error: 'Invalid Cronometer credentials.'};
        }
        try {
            const old = getSettings().cronometer?.credentials;
            if (old?.username !== username.trim() || old?.password !== password) clearSession();
            if (!updateSetting('cronometer', 'credentials', {username: username.trim(), password})) {
                throw new Error('Could not save Cronometer credentials.');
            }
            return {success: true};
        } catch (error) {
            return {success: false, error: errorMessage(error)};
        }
    });

    ipcMain.handle('cronometer-import-nutrition', async (_event, startDate: unknown): Promise<CronometerImportResult> => {
        try {
            if (typeof startDate !== 'string') throw new Error('Choose a valid start date.');
            const latest = new Date();
            latest.setDate(latest.getDate() - 7);
            if (nutritionDate(startDate) > nutritionDate(formatLocalIsoDate(latest))) {
                throw new Error('Start date must be at least seven days ago.');
            }
            const count = await importCronometerNutrition(startDate);
            return {success: true, saved: count};
        } catch (error) {
            return {success: false, error: errorMessage(error)};
        }
    });
    ipcMain.handle('cronometer-authenticate', async (_event, username: unknown, password: unknown): Promise<CronometerAuthResult> => {
        if (typeof username !== 'string' || typeof password !== 'string') {
            return {success: false, reason: 'credentials', error: 'Invalid Cronometer credentials.'};
        }
        try {
            await authenticateCronometerUser({username, password});
            return {success: true};
        } catch (error) {
            console.error('Cronometer authentication failed:', errorMessage(error));
            return toAuthResult(error);
        }
    });

    ipcMain.handle('cronometer-export', async (_event, type: unknown, startDate: unknown, endDate: unknown): Promise<CronometerExportResult> => {
        if (typeof type !== 'string' || !CRONOMETER_EXPORT_TYPES.includes(type as CronometerExportType)) {
            return {success: false, reason: 'format', error: `Unknown Cronometer export type: ${String(type)}`};
        }
        if (typeof startDate !== 'string' || typeof endDate !== 'string') {
            return {success: false, reason: 'date_range', error: `Start and end dates must be ${DATE_FORMATS.calendar} strings.`};
        }
        try {
            const result = await exportCronometer(type as CronometerExportType, startDate, endDate);
            return {success: true, columns: result.columns, rows: result.rows};
        } catch (error) {
            console.error('Cronometer export failed:', errorMessage(error));
            const reason = error instanceof CronometerExportError || error instanceof CronometerAuthenticationError
                ? error.reason
                : 'upstream';
            return {success: false, reason, error: errorMessage(error)};
        }
    });

    ipcMain.handle('cronometer-status', async (): Promise<CronometerStatus> => {
        const cronometer = getSettings().cronometer;
        return {
            configured: !!(cronometer?.credentials?.username && cronometer.credentials.password),
            connected: !!(cronometer?.session?.cookies && cronometer.session.user_id),
            userId: cronometer?.session?.user_id,
            authenticatedAt: cronometer?.session?.authenticated_at
        };
    });
}
