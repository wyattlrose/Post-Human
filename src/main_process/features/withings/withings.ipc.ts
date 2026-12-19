import { ipcMain, shell } from 'electron';
import { randomBytes } from 'node:crypto';
import { getSettings, updateSetting } from '../settings/settings.js';
import { saveWithingsSleep, upsertBiometricBloodPressure, upsertBiometricHeartRate, upsertBiometricWeights } from '../biometrics/biometrics.ipc.js';
import {db} from '../database/db.js';
import { buildAuthorizeUrl, CallbackRequestError, WithingsInvalidTokenError, WithingsInvalidRefreshTokenError, extractBloodPressure, extractWeights, extractMeasureHeartRate, getMeasurePages, getSleep, getSleepHeartRate, getEcgHeartRate, getIntradayHeartRate, requestToken, startCallbackServer, WithingsConfig, WithingsToken } from './withings.server.js';
import type {WithingsHeartRateSample} from './withings.server.js';
import type { Server } from 'node:http';
import type { WithingsFetchResult, WithingsImportSelection, WithingsStatus } from '../../../shared/types/index.js';

const DEFAULT_API_ENDPOINT = 'https://wbsapi.withings.net';
const WITHINGS_CALLBACK_URL = 'http://localhost:5000/withings';
const WITHINGS_SCOPE = 'user.metrics,user.activity';
const STATE_TTL = 10 * 60 * 1000;

interface PendingState {
    expiresAt: number;
    settle: (error?: Error) => void;
}

const pendingStates = new Map<string, PendingState>();
let callbackServer: Server | null = null;
let weightSyncPromise: Promise<WithingsFetchResult> | null = null;

class MissingHeartRateSource extends Error {
    constructor(readonly model: string) { super(`Set a priority for Withings ${model}.`); }
}

function saveHeartRate(samples: WithingsHeartRateSample[]): number {
    const lookup = db.prepare('SELECT SOURCE_ID FROM BIOMETRIC_SOURCE WHERE BRAND = ? AND MODEL = ?');
    const readings = samples.map(sample => {
        const source = lookup.get(sample.brand, sample.model) as {SOURCE_ID: number} | undefined;
        if (!source) throw new MissingHeartRateSource(sample.model);
        return {date: sample.date, rate: sample.rate, source: source.SOURCE_ID};
    });
    return upsertBiometricHeartRate(readings);
}

const getConfig = (): WithingsConfig => {
    const oauth = getSettings().withings?.oauth;
    return {
        clientId: oauth?.client_id || '',
        clientSecret: oauth?.client_secret || '',
        apiEndpoint: oauth?.api_endpoint || DEFAULT_API_ENDPOINT,
        callbackUrl: WITHINGS_CALLBACK_URL,
        scope: WITHINGS_SCOPE
    };
}

const saveToken = (token: WithingsToken, refreshTokenFallback?: string) => {
    if (token.userid === undefined || token.userid === null) {
        throw new Error('Withings returned an incomplete token response.');
    }
    const userId = String(token.userid);
    const refreshToken = token.refresh_token || refreshTokenFallback;
    const expiresIn = Number(token.expires_in);
    if (!userId || !token.access_token || !refreshToken || !Number.isFinite(expiresIn) || expiresIn <= 0) {
        throw new Error('Withings returned an incomplete token response.');
    }
    const expiresAt = Math.floor(Date.now() / 1000) + expiresIn;
    const withingsSettings = getSettings().withings;
    if (!updateSetting('withings', 'token', {
        ...withingsSettings?.token,
        user_id: userId,
        access_token: token.access_token,
        refresh_token: refreshToken,
        expires_at: expiresAt
    })) throw new Error('Could not save the Withings token.');
}

const handleCallback = async (params: URLSearchParams) => {
    const state = params.get('state');
    const pending = state ? pendingStates.get(state) : undefined;
    if (!state || !pending || pending.expiresAt < Date.now()) {
        if (state) pendingStates.delete(state);
        pending?.settle(new Error('The Withings authorization request expired.'));
        throw new CallbackRequestError('The authorization request expired or could not be verified. Please try again.');
    }
    pendingStates.delete(state);

    try {
        await exchangeCallbackCode(params);
        pending.settle();
    } catch (error) {
        pending.settle(error instanceof Error ? error : new Error(String(error)));
        throw error;
    }
}

const exchangeCallbackCode = async (params: URLSearchParams) => {
    const providerError = params.get('error');
    if (providerError) {
        throw new CallbackRequestError('Withings authorization was not approved.');
    }
    const code = params.get('code');
    if (!code) {
        throw new CallbackRequestError('The callback did not include an authorization code.');
    }

    const config = getConfig();
    const token = await requestToken(config, {
        code,
        grant_type: 'authorization_code',
        redirect_uri: config.callbackUrl
    });
    saveToken(token);
}

// Opens the Withings consent page and resolves once the callback has stored a token
const authorize = async (): Promise<void> => {
    const config = getConfig();
    if (!config.clientId || !config.clientSecret) {
        throw new Error('Withings client_id and client_secret are not configured.');
    }
    if (!callbackServer?.listening) {
        throw new Error('The Withings callback server is not listening.');
    }

    const now = Date.now();
    for (const [pendingState, pending] of pendingStates) {
        if (pending.expiresAt < now) {
            pendingStates.delete(pendingState);
            pending.settle(new Error('The Withings authorization request expired.'));
        }
    }
    const state = randomBytes(32).toString('hex');
    const completion = new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => {
            pendingStates.delete(state);
            reject(new Error('Timed out waiting for Withings authorization.'));
        }, STATE_TTL);
        pendingStates.set(state, {
            expiresAt: now + STATE_TTL,
            settle: error => {
                clearTimeout(timeout);
                if (error) reject(error);
                else resolve();
            }
        });
    });
    try {
        await shell.openExternal(buildAuthorizeUrl(config, state));
    } catch (error) {
        pendingStates.get(state)?.settle(new Error('Failed to open the Withings authorization page.'));
        pendingStates.delete(state);
    }
    return completion;
}

const syncWeight = (
    interactive: boolean, startDate?: number,
    selection: WithingsImportSelection = {weight: true, bloodPressure: true, sleep: true, heartRate: true}
): Promise<WithingsFetchResult> => {
    if (weightSyncPromise) {
        // A queued import must run with its own date range and measurement selection.
        return weightSyncPromise.then(() => syncWeight(interactive, startDate, selection));
    }

    weightSyncPromise = (async (): Promise<WithingsFetchResult> => {
        try {
            const reauthorize = async (rejectedRefreshToken: string | undefined): Promise<string> => {
                const currentRefreshToken = getSettings().withings?.token?.refresh_token;
                if (currentRefreshToken && currentRefreshToken !== rejectedRefreshToken) {
                    const current = await getWithingsAccessToken();
                    if (current) return current;
                    throw new Error('The updated Withings credentials are incomplete.');
                }
                if (!updateSetting('withings', 'token', undefined)) throw new Error('Could not clear the invalid Withings token.');
                console.log('[Withings] Refresh token rejected; opening Withings authorization.');
                await authorize();
                const token = await getWithingsAccessToken();
                if (!token) throw new Error('Withings authorization did not provide a usable token.');
                return token;
            };
            let accessToken: string | null;
            const initialRefreshToken = getSettings().withings?.token?.refresh_token;
            try {
                accessToken = await getWithingsAccessToken();
            } catch (error) {
                if (!(error instanceof WithingsInvalidRefreshTokenError)) throw error;
                accessToken = await reauthorize(initialRefreshToken);
            }
            if (!accessToken && interactive) {
                await authorize();
                accessToken = await getWithingsAccessToken();
            }
            if (!accessToken) throw new Error('No Withings access token is available.');

            const storedLastUpdate = getSettings().withings?.lastUpdate;
            const lastUpdate = typeof storedLastUpdate === 'number' && Number.isFinite(storedLastUpdate) ? storedLastUpdate : 0;
            const startedAt = Math.floor(Date.now() / 1000);
            const importOnce = async (token: string): Promise<WithingsFetchResult> => {
                let saved = 0;
                let bloodPressureSaved = 0;
                let pageNumber = 0;
                let heartRateSaved = 0;
                const measureTypes = [...(selection.weight ? [1] : []), ...(selection.bloodPressure ? [9, 10] : []), ...(selection.heartRate ? [11] : [])];
                if (measureTypes.length) {
                    for await (const page of getMeasurePages(getConfig(), token, {
                        meastypes: measureTypes.join(','),
                        category: 1,
                        ...(startDate === undefined ? {lastupdate: lastUpdate} : {startdate: startDate, enddate: startedAt})
                    })) {
                        pageNumber++;
                        if (selection.weight) {
                            const count = upsertBiometricWeights(extractWeights(page));
                            saved += count;
                            console.log(`[Withings] Weight page ${pageNumber}: saved ${count} measurements (${saved} total).`);
                        }
                        if (selection.bloodPressure) {
                            const count = upsertBiometricBloodPressure(extractBloodPressure(page));
                            bloodPressureSaved += count;
                            console.log(`[Withings] Blood pressure page ${pageNumber}: saved ${count} readings (${bloodPressureSaved} total).`);
                        }
                        if (selection.heartRate) heartRateSaved += saveHeartRate(extractMeasureHeartRate(page));
                    }
                }
                let sleepSaved = 0;
                if (selection.sleep) {
                    const sleepStart = startDate ?? lastUpdate;
                    console.log(`[Withings] Starting sleep import for ${sleepStart} to ${startedAt}.`);
                    for await (const window of getSleep(getConfig(), token, sleepStart, startedAt)) {
                        sleepSaved += saveWithingsSleep(window.intervals, window.start, window.end);
                    }
                }
                if (selection.heartRate) {
                    for await (const samples of getSleepHeartRate(getConfig(), token, startDate ?? lastUpdate, startedAt)) {
                        heartRateSaved += saveHeartRate(samples);
                    }
                    for await (const samples of getEcgHeartRate(getConfig(), token, startDate ?? lastUpdate, startedAt)) {
                        heartRateSaved += saveHeartRate(samples);
                    }
                    for await (const samples of getIntradayHeartRate(getConfig(), token, startDate ?? lastUpdate, startedAt)) {
                        heartRateSaved += saveHeartRate(samples);
                    }
                }
                // A partial manual import must not advance the shared cursor for omitted measurements.
                if (selection.weight && selection.bloodPressure && selection.sleep && selection.heartRate &&
                    !updateSetting('withings', 'lastUpdate', startedAt)) {
                    throw new Error('Withings data was saved, but the sync time could not be saved.');
                }
                return { success: true, saved, bloodPressureSaved, sleepSaved, heartRateSaved };
            };
            try {
                return await importOnce(accessToken);
            } catch (error) {
                if (!(error instanceof WithingsInvalidTokenError)) throw error;
                console.log('[Withings] Access token rejected; refreshing and retrying the import.');
                const rejectedRefreshToken = getSettings().withings?.token?.refresh_token;
                try {
                    accessToken = await refreshWithingsAccessToken();
                } catch (refreshError) {
                    if (refreshError instanceof WithingsInvalidRefreshTokenError) {
                        accessToken = await reauthorize(rejectedRefreshToken);
                        return await importOnce(accessToken);
                    }
                    const message = refreshError instanceof Error ? refreshError.message : String(refreshError);
                    throw new Error(`Withings access token was rejected and could not be refreshed: ${message}`);
                }
                return await importOnce(accessToken);
            }
        } catch (error) {
            if (error instanceof MissingHeartRateSource) return {success: false, error: error.message, missingHeartRateModel: error.model};
            return { success: false, error: error instanceof Error ? error.message : String(error) };
        }
    })().finally(() => {
        weightSyncPromise = null;
    });
    return weightSyncPromise;
}

export const registerWithingsIpc = () => {
    ipcMain.handle('withings-sync-startup', () => syncWithingsOnStartup());
    ipcMain.handle('withings-authorize', async () => {
        try {
            await authorize();
            return true;
        } catch (error) {
            console.error('Withings authorization failed:', error);
            return false;
        }
    });

    ipcMain.handle('withings-fetch-weight', async (_event, startDate: unknown, selection: unknown): Promise<WithingsFetchResult> => {
        const latest = new Date();
        latest.setHours(0, 0, 0, 0);
        latest.setDate(latest.getDate() - 7);
        if (typeof startDate !== 'number' || !Number.isSafeInteger(startDate) ||
            startDate > Math.floor(latest.getTime() / 1000)) {
            return {success: false, error: 'Start date must be at least seven days ago.'};
        }
        if (typeof selection !== 'object' || selection === null ||
            typeof (selection as WithingsImportSelection).weight !== 'boolean' ||
            typeof (selection as WithingsImportSelection).bloodPressure !== 'boolean' ||
            typeof (selection as WithingsImportSelection).sleep !== 'boolean' ||
            ((selection as WithingsImportSelection).heartRate !== undefined && typeof (selection as WithingsImportSelection).heartRate !== 'boolean')) {
            return {success: false, error: 'Choose valid Withings measurements.'};
        }
        const {weight, bloodPressure, sleep, heartRate} = selection as WithingsImportSelection;
        if (!weight && !bloodPressure && !sleep && !heartRate) {
            return {success: false, error: 'Choose at least one Withings measurement.'};
        }
        const result = await syncWeight(true, startDate, {weight, bloodPressure, sleep, heartRate});
        if (result.success) {
            console.log(`Withings import complete: ${result.saved ?? 0} weight, ${result.bloodPressureSaved ?? 0} blood pressure, ${result.sleepSaved ?? 0} sleep stages.`);
        } else {
            console.error('Failed to fetch Withings weight data:', result.error);
        }
        return result;
    });

    ipcMain.handle('withings-status', async (): Promise<WithingsStatus> => {
        const config = getConfig();
        const token = getSettings().withings?.token;
        return {
            configured: !!(config.clientId && config.clientSecret),
            listening: !!callbackServer?.listening,
            connected: !!token?.access_token,
            userId: token?.user_id
        };
    });
}

export const syncWithingsOnStartup = async (): Promise<WithingsFetchResult> => {
    const storedLastUpdate = getSettings().withings?.lastUpdate;
    const lastUpdate = typeof storedLastUpdate === 'number' && Number.isFinite(storedLastUpdate) ? storedLastUpdate : 0;
    const currentHour = new Date();
    currentHour.setMinutes(0, 0, 0);
    const currentHourStart = Math.floor(currentHour.getTime() / 1000);
    if (lastUpdate >= currentHourStart) {
        console.log("Withings Integration Startup: Data up to date, not syncing.")
        return {success: true};
    }
    console.log("Withings Integration Startup: Data ready for update, syncing.")
    const result = await syncWeight(false);
    if (!result.success) {
        console.error('Withings Integration Startup: Sync failed:', result.error);
    }
    return result;
}

export const startWithingsCallbackServer = (portOverride?: number): Server | null => {
    if (callbackServer?.listening) return callbackServer;
    try {
        const callbackUrl = new URL(getConfig().callbackUrl);
        const port = portOverride ?? Number(callbackUrl.port || (callbackUrl.protocol === 'https:' ? 443 : 80));
        callbackServer = startCallbackServer({ port, path: callbackUrl.pathname, onCallback: handleCallback });
        callbackServer.on('error', error => {
            console.error(`Withings callback server could not listen on localhost:${port}:`, error);
        });
        return callbackServer;
    } catch (error) {
        console.error('Invalid Withings callback URL:', error);
        return null;
    }
}

export const closeWithingsCallbackServer = () => {
    callbackServer?.close();
    callbackServer = null;
}

const refreshWithingsAccessToken = async (): Promise<string> => {
    const refreshToken = getSettings().withings?.token?.refresh_token;
    if (!refreshToken) throw new Error('No Withings refresh token is available. Reconnect Withings.');
    const refreshedToken = await requestToken(getConfig(), {
        grant_type: 'refresh_token',
        refresh_token: refreshToken
    });
    saveToken(refreshedToken, refreshToken);
    return refreshedToken.access_token;
};

export const getWithingsAccessToken = async (): Promise<string | null> => {
    const token = getSettings().withings?.token;
    if (!token?.access_token || !token.refresh_token || typeof token.expires_at !== 'number') return null;
    if (token.expires_at > Math.floor(Date.now() / 1000)) return token.access_token;

    return await refreshWithingsAccessToken();
}
