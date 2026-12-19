import * as http from 'node:http';
import type {BiometricBloodPressure, BiometricSleep} from '../../../shared/types/index.js';
import {withingsFetch} from './withings-fetch.js';
import {formatUtcTimestamp} from '../../../shared/date.js';

/** Authentication failures from data endpoints, distinct from other provider errors. */
export class WithingsInvalidTokenError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'WithingsInvalidTokenError';
    }
}

/** The provider explicitly rejected a refresh token, rather than a transient request failure. */
export class WithingsInvalidRefreshTokenError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'WithingsInvalidRefreshTokenError';
    }
}

function checkInvalidRefreshToken(params: Record<string, string>, error: unknown): void {
    if (params.grant_type !== 'refresh_token' || typeof error !== 'string') return;
    if (/\binvalid_grant\b|\b(?:invalid|expired|revoked)[\s_-]+refresh[\s_-]+token\b|\brefresh[\s_-]+token[\s_-]+(?:invalid|expired|revoked)\b/i.test(error)) {
        throw new WithingsInvalidRefreshTokenError(error);
    }
}

function checkInvalidToken(status: number | undefined, error: string | undefined, fallback: string): void {
    if (status === 401 || (typeof error === 'string' && /\binvalid_token\b/i.test(error))) {
        throw new WithingsInvalidTokenError(error || fallback);
    }
}

async function checkDataHttpResponse(response: Response, request: string): Promise<void> {
    if (response.ok) return;
    const fallback = `Withings ${request} request failed with HTTP ${response.status}`;
    if (response.status === 401) throw new WithingsInvalidTokenError(fallback);
    let result: {status?: number; error?: string} | undefined;
    try {
        result = await response.clone().json() as {status?: number; error?: string};
    } catch {
        // Non-JSON HTTP errors retain their original status message.
    }
    checkInvalidToken(result?.status, result?.error, fallback);
    throw new Error(fallback);
}

export interface WithingsConfig {
    clientId: string;
    clientSecret: string;
    apiEndpoint: string;
    callbackUrl: string;
    scope: string;
}

export interface WithingsToken {
    userid: string | number;
    access_token: string;
    refresh_token: string;
    expires_in: number;
    scope?: string;
}

export interface WithingsMeasure {
    value: number;
    type: number;
    unit: number;
    algo?: number;
    fm?: number;
    position?: number;
}

export interface WithingsMeasureGroup {
    grpid: number;
    attrib: number;
    date: number;
    created: number;
    modified: number;
    category: number;
    deviceid: string | null;
    hash_deviceid: string | null;
    measures: WithingsMeasure[];
    modelid: number | null;
    model: string | null;
    comment: string | null;
    timezone: string;
}

export interface WithingsMeasureBody {
    updatetime: number;
    timezone: string;
    measuregrps: WithingsMeasureGroup[];
    more?: number;
    offset?: number;
}

export interface WithingsMeasureResponse {
    status: number;
    error?: string;
    body?: WithingsMeasureBody;
}

export interface WithingsGetMeasParams {
    meastype?: number;
    meastypes?: string;
    category?: number;
    startdate?: number;
    enddate?: number;
    lastupdate?: number;
    offset?: number;
}

export interface WithingsHeartRateSample {
    date: number;
    rate: number;
    brand: 'Withings';
    model: string;
}

/** Extract timestamp-keyed intraday readings, retaining the reported device model. */
export function extractIntradayHeartRate(series: unknown): WithingsHeartRateSample[] {
    if (!series || typeof series !== 'object' || Array.isArray(series)) throw new Error('Invalid Withings intraday series.');
    const samples: WithingsHeartRateSample[] = [];
    for (const [timestamp, value] of Object.entries(series)) {
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid Withings intraday record.');
        const item = value as Record<string, unknown>;
        if (item.heart_rate === undefined || item.heart_rate === null) continue;
        const date = Number(timestamp);
        if (!/^\d+$/.test(timestamp) || !Number.isSafeInteger(date) ||
            typeof item.heart_rate !== 'number' || !Number.isFinite(item.heart_rate) || item.heart_rate <= 0 ||
            typeof item.model !== 'string' || !item.model.trim()) {
            throw new Error('Invalid Withings intraday heart-rate measurement or model.');
        }
        samples.push({date, rate: item.heart_rate, brand: 'Withings', model: item.model.trim()});
    }
    return samples;
}

/** Fetch intraday heart rate in windows of at most 24 hours. */
export async function* getIntradayHeartRate(
    config: WithingsConfig, accessToken: string, startDate: number, endDate: number
): AsyncGenerator<WithingsHeartRateSample[]> {
    const endpoint = `${config.apiEndpoint.replace(/\/+$/, '')}/v2/measure`;
    for (let start = startDate; start < endDate; start += 86_400) {
        const end = Math.min(start + 86_400, endDate);
        console.log(`[Withings] Intraday heart-rate request: ${formatUtcTimestamp(start)} to ${formatUtcTimestamp(end)}.`);
        const response = await withingsFetch(endpoint, {
            method: 'POST',
            headers: {Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/x-www-form-urlencoded'},
            body: new URLSearchParams({
                action: 'getintradayactivity', startdate: String(start), enddate: String(end), data_fields: 'heart_rate'
            })
        });
        await checkDataHttpResponse(response, 'intraday activity');
        const result = await response.json() as {status?: number; error?: string; body?: {series?: unknown}};
        checkInvalidToken(result.status, result.error, 'Withings intraday activity request rejected the access token.');
        if (result.status !== 0) throw new Error(result.error || `Withings intraday activity request failed with status ${result.status}`);
        yield extractIntradayHeartRate(result.body?.series).filter(sample => sample.date >= start && sample.date < end);
    }
}

/** ECG list identifies devices by numeric model ID rather than a model name. */
export function extractEcgHeartRate(series: unknown): WithingsHeartRateSample[] {
    if (!Array.isArray(series)) throw new Error('Invalid Withings ECG series.');
    const samples: WithingsHeartRateSample[] = [];
    for (const value of series) {
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid Withings ECG record.');
        const item = value as Record<string, unknown>;
        if (item.heart_rate === undefined || item.heart_rate === null) continue;
        if (typeof item.timestamp !== 'number' || !Number.isSafeInteger(item.timestamp) ||
            typeof item.heart_rate !== 'number' || !Number.isFinite(item.heart_rate) || item.heart_rate <= 0 ||
            typeof item.model !== 'number' || !Number.isSafeInteger(item.model) || item.model < 0) {
            throw new Error('Invalid Withings ECG heart-rate measurement or model ID.');
        }
        samples.push({date: item.timestamp, rate: item.heart_rate, brand: 'Withings', model: `Model ID ${item.model}`});
    }
    return samples;
}

/** Fetch ECG records page by page, retaining their reported device model IDs. */
export async function* getEcgHeartRate(
    config: WithingsConfig, accessToken: string, startDate: number, endDate: number
): AsyncGenerator<WithingsHeartRateSample[]> {
    const endpoint = `${config.apiEndpoint.replace(/\/+$/, '')}/v2/heart`;
    const seen = new Set<number>();
    let offset: number | undefined;
    for (let page = 0; page < 1000; page++) {
        const params = new URLSearchParams({action: 'list', startdate: String(startDate), enddate: String(endDate)});
        if (offset !== undefined) params.set('offset', String(offset));
        const response = await withingsFetch(endpoint, {
            method: 'POST',
            headers: {Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/x-www-form-urlencoded'},
            body: params
        });
        await checkDataHttpResponse(response, 'ECG');
        const result = await response.json() as {status?: number; error?: string; body?: {series?: unknown; more?: boolean | number; offset?: number}};
        checkInvalidToken(result.status, result.error, 'Withings ECG request rejected the access token.');
        if (result.status !== 0) throw new Error(result.error || `Withings ECG request failed with status ${result.status}`);
        if (!result.body || !Array.isArray(result.body.series)) throw new Error('Withings ECG response did not include a series.');
        yield extractEcgHeartRate(result.body.series).filter(sample => sample.date >= startDate && sample.date <= endDate);
        if (!result.body.more) return;
        const next = result.body.offset;
        if (typeof next !== 'number' || !Number.isSafeInteger(next) || next < 0 || next === offset || seen.has(next)) {
            throw new Error('Withings ECG pagination returned an invalid offset.');
        }
        seen.add(next);
        offset = next;
    }
    throw new Error('Withings ECG pagination exceeded the 1000-page limit.');
}

/** Extract timestamped sleep heart-rate values using the series' string model. */
export function extractSleepHeartRate(series: unknown): WithingsHeartRateSample[] {
    if (!Array.isArray(series)) throw new Error('Invalid Withings sleep series.');
    const samples: WithingsHeartRateSample[] = [];
    for (const value of series) {
        if (typeof value !== 'object' || value === null) throw new Error('Invalid Withings sleep series.');
        const item = value as Record<string, unknown>;
        if (item.hr === undefined || item.hr === null) continue;
        if (typeof item.hr !== 'object' || Array.isArray(item.hr)) throw new Error('Invalid Withings sleep heart rate.');
        const entries = Object.entries(item.hr);
        if (!entries.length) continue;
        if (typeof item.model !== 'string' || !item.model.trim()) throw new Error('Withings sleep heart rate has no model.');
        for (const [timestamp, rate] of entries) {
            const date = Number(timestamp);
            if (!/^\d+$/.test(timestamp) || !Number.isSafeInteger(date) ||
                typeof rate !== 'number' || !Number.isFinite(rate) || rate <= 0) {
                throw new Error('Invalid Withings sleep heart-rate sample.');
            }
            samples.push({date, rate, brand: 'Withings', model: item.model.trim()});
        }
    }
    return samples;
}

/** Extract individual pulse measurements (Withings type 11) and their model. */
export function extractMeasureHeartRate(groups: WithingsMeasureGroup[]): WithingsHeartRateSample[] {
    const samples: WithingsHeartRateSample[] = [];
    for (const group of groups) {
        for (const measure of group.measures ?? []) {
            if (measure.type !== 11) continue;
            if (!Number.isSafeInteger(group.date) ||  !Number.isFinite(measure.value) || !Number.isInteger(measure.unit)) {
                throw new Error('Invalid Withings heart-rate measurement or model.');
            }
            const rate = Number(`${measure.value}e${measure.unit}`);
            if (!Number.isFinite(rate) || rate <= 0) throw new Error('Invalid Withings heart-rate value.');
            let model = (group.model != null) ? group.model.trim() : 'Unknown';
            samples.push({date: group.date, rate, brand: 'Withings', model: model});
        }
    }
    return samples;
}

/** Fetch sleep heart-rate samples in the API's maximum 24-hour windows. */
export async function* getSleepHeartRate(
    config: WithingsConfig, accessToken: string, startDate: number, endDate: number
): AsyncGenerator<WithingsHeartRateSample[]> {
    const endpoint = `${config.apiEndpoint.replace(/\/+$/, '')}/v2/sleep`;
    for (let start = startDate; start < endDate; start += 86_400) {
        const end = Math.min(start + 86_400, endDate);
        const response = await withingsFetch(endpoint, {
            method: 'POST',
            headers: {Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/x-www-form-urlencoded'},
            body: new URLSearchParams({action: 'get', startdate: String(start), enddate: String(end), data_fields: 'hr'})
        });
        await checkDataHttpResponse(response, 'sleep heart-rate');
        const result = await response.json() as {status?: number; error?: string; body?: {series?: unknown}};
        checkInvalidToken(result.status, result.error, 'Withings sleep heart-rate request rejected the access token.');
        if (result.status !== 0) throw new Error(result.error || `Withings sleep heart-rate request failed with status ${result.status}`);
        if (result.body?.series === undefined || result.body.series === null) throw new Error('Withings sleep response did not include a series.');
        const series = Array.isArray(result.body.series) ? result.body.series : [result.body.series];
        yield extractSleepHeartRate(series).filter(sample => sample.date >= start && sample.date < end);
    }
}

/** Withings sleep/get returns at most 24 hours per request. */
export async function* getSleep(
    config: WithingsConfig, accessToken: string, startDate: number, endDate: number
): AsyncGenerator<{start: number; end: number; intervals: BiometricSleep[]}> {
    const endpoint = `${config.apiEndpoint.replace(/\/+$/, '')}/v2/sleep`;
    const total = Math.ceil(Math.max(0, endDate - startDate) / 86_400);
    console.log(`[Withings] Sleep import: ${total} request(s), ${formatUtcTimestamp(startDate)} to ${formatUtcTimestamp(endDate)}.`);
    for (let start = startDate; start < endDate; start += 86_400) {
        const end = Math.min(start + 86_400, endDate);
        const page = Math.floor((start - startDate) / 86_400) + 1;
        const intervals = new Map<string, BiometricSleep>();
        console.log(`[Withings] Sleep import ${page}/${total}: requesting ${formatUtcTimestamp(start)} to ${formatUtcTimestamp(end)}.`);
        const response = await withingsFetch(endpoint, {
            method: 'POST',
            headers: {Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/x-www-form-urlencoded'},
            body: new URLSearchParams({action: 'get', startdate: String(start), enddate: String(end)})
        });
        await checkDataHttpResponse(response, 'sleep');
        const result = await response.json() as {status?: number; error?: string; body?: {series?: unknown}};
        checkInvalidToken(result.status, result.error, 'Withings sleep request rejected the access token.');
        if (result.status !== 0) throw new Error(result.error || `Withings sleep request failed with status ${result.status}`);
        if (!result.body || result.body.series === undefined || result.body.series === null) {
            throw new Error('Withings sleep response did not include a series.');
        }
        const series = Array.isArray(result.body.series) ? result.body.series : [result.body.series];
        for (const item of series) {
            if (typeof item !== 'object' || item === null) throw new Error('Invalid Withings sleep interval.');
            const {startdate, enddate, state} = item as Record<string, unknown>;
            if (state === 5 || state === 15) continue;
            if (typeof state !== 'number' || !Number.isInteger(state) || state < 0 || state > 4 ||
                typeof startdate !== 'number' || !Number.isSafeInteger(startdate) ||
                typeof enddate !== 'number' || !Number.isSafeInteger(enddate) || enddate <= startdate) {
                throw new Error('Invalid Withings sleep interval.');
            }
            intervals.set(`${startdate}:${enddate}:${state}`, {start: startdate, end: enddate, type: state});
        }
        yield {start, end, intervals: [...intervals.values()]};
        console.log(`[Withings] Sleep import ${page}/${total}: processed ${intervals.size} stages from this response.`);
    }
    console.log('[Withings] Sleep import requests complete.');
}

export class CallbackRequestError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'CallbackRequestError';
    }
}

export const buildAuthorizeUrl = (config: WithingsConfig, state: string): string => {
    const url = new URL('https://account.withings.com/oauth2_user/authorize2');
    url.search = new URLSearchParams({
        response_type: 'code',
        client_id: config.clientId,
        scope: config.scope,
        redirect_uri: config.callbackUrl,
        state
    }).toString();
    return url.toString();
}

export const requestToken = async (config: WithingsConfig, params: Record<string, string>): Promise<WithingsToken> => {
    const body = new URLSearchParams({
        action: 'requesttoken',
        client_id: config.clientId,
        client_secret: config.clientSecret,
        ...params
    });
    const endpoint = `${config.apiEndpoint.replace(/\/+$/, '')}/v2/oauth2`;
    const response = await withingsFetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body
    });
    if (!response.ok) {
        let error: unknown;
        try {
            const result = await response.clone().json() as {error?: unknown};
            error = result?.error;
        } catch {
            // An HTTP failure without a recognized OAuth error does not invalidate credentials.
        }
        checkInvalidRefreshToken(params, error);
        throw new Error(`Withings token request failed with HTTP ${response.status}`);
    }

    const result = await response.json() as { status?: number; body?: WithingsToken; error?: string };
    if (result.status !== 0 || !result.body) {
        checkInvalidRefreshToken(params, result.error);
        throw new Error(result.error || `Withings token request failed with status ${result.status}`);
    }
    return result.body;
}

export const getMeasures = async (config: WithingsConfig, accessToken: string, params: WithingsGetMeasParams): Promise<WithingsMeasureResponse> => {
    const endpoint = `${config.apiEndpoint.replace(/\/+$/, '')}/measure`;
    const body = new URLSearchParams({ action: 'getmeas' });
    for (const [key, value] of Object.entries(params)) {
        if (value !== undefined) body.set(key, String(value));
    }
    const response = await withingsFetch(endpoint, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/x-www-form-urlencoded'
        },
        body
    });
    await checkDataHttpResponse(response, 'measure');
    return await response.json() as WithingsMeasureResponse;
}

/** Yield one page at a time so the caller can persist it before the next request. */
export async function* getMeasurePages(
    config: WithingsConfig, accessToken: string, params: WithingsGetMeasParams
): AsyncGenerator<WithingsMeasureGroup[]> {
    const maxPages = 1000;
    const seenOffsets = new Set<number>();
    let requestOffset: number | undefined;
    let pages = 0;

    while (true) {
        const pageParams: WithingsGetMeasParams = {...params};
        if (requestOffset !== undefined) pageParams.offset = requestOffset;

        const result = await getMeasures(config, accessToken, pageParams);
        pages++;

        checkInvalidToken(result.status, result.error, 'Withings measure request rejected the access token.');
        if (result.status !== 0) {
            throw new Error(result.error || `Withings measure request failed with status ${result.status}`);
        }
        if (!result.body || !Array.isArray(result.body.measuregrps)) {
            throw new Error('Withings measure response did not include a body.');
        }

        const body = result.body;
        yield body.measuregrps;

        if (!body.more) break;
        const nextOffset = body.offset;
        if (typeof nextOffset !== 'number' || !Number.isSafeInteger(nextOffset) || nextOffset < 0 ||
            nextOffset === requestOffset || seenOffsets.has(nextOffset)) {
            throw new Error('Withings measure pagination returned an invalid offset.');
        }
        if (pages >= maxPages) {
            throw new Error(`Withings measure pagination exceeded the ${maxPages}-page limit.`);
        }
        seenOffsets.add(nextOffset);
        requestOffset = nextOffset;
    }

}

// Withings measure type 1 is weight in KG, sent as value * 10^unit
export const extractWeights = (measuregrps: WithingsMeasureGroup[]): { weight: number; date: number }[] => {
    const weights: { weight: number; date: number }[] = [];
    for (const group of measuregrps) {
        if (typeof group.date !== 'number' || !Array.isArray(group.measures)) continue;
        const measure = group.measures.find(m => m.type === 1 && typeof m.value === 'number' && typeof m.unit === 'number');
        if (!measure) continue;
        // Parsing the decimal string avoids float artifacts such as 81807 * 10 ** -3 = 81.80699999999999
        const weight = Number(`${measure.value}e${measure.unit}`);
        if (Number.isFinite(weight)) weights.push({ weight, date: group.date });
    }
    return weights;
}

/** Types 9 and 10 are a diastolic/systolic pair, respectively, in mmHg. */
export const extractBloodPressure = (measuregrps: WithingsMeasureGroup[]): BiometricBloodPressure[] => {
    const readings: BiometricBloodPressure[] = [];
    for (const group of measuregrps) {
        if (!Number.isSafeInteger(group.date) || !Array.isArray(group.measures)) continue;
        const systolic = group.measures.find(measure => measure.type === 10);
        const diastolic = group.measures.find(measure => measure.type === 9);
        if (!systolic || !diastolic || !Number.isFinite(systolic.value) || !Number.isFinite(diastolic.value) ||
            !Number.isInteger(systolic.unit) || !Number.isInteger(diastolic.unit)) continue;
        const systolicValue = Number(`${systolic.value}e${systolic.unit}`);
        const diastolicValue = Number(`${diastolic.value}e${diastolic.unit}`);
        if (Number.isFinite(systolicValue) && Number.isFinite(diastolicValue)) {
            readings.push({date: group.date, systolic: systolicValue, diastolic: diastolicValue});
        }
    }
    return readings;
};

export const startCallbackServer = (options: {
    port: number;
    path: string;
    onCallback: (params: URLSearchParams) => Promise<void> | void;
}): http.Server => {
    const server = http.createServer((request, response) => {
        const requestUrl = new URL(request.url || '/', 'http://localhost');
        if (requestUrl.pathname !== options.path) {
            response.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
            response.end('<!doctype html><html><body><h1>Not found</h1></body></html>');
            return;
        }
        if (request.method !== 'GET') {
            response.writeHead(405, { Allow: 'GET', 'Content-Type': 'text/html; charset=utf-8' });
            response.end('<!doctype html><html><body><h1>Method not allowed</h1></body></html>');
            return;
        }
        if (!requestUrl.searchParams.has('error') && !requestUrl.searchParams.get('code')) {
            response.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
            response.end('<!doctype html><html><body><h1>Withings authorization failed</h1><p>The authorization was declined or no code was provided.</p></body></html>');
            return;
        }

        Promise.resolve().then(() => options.onCallback(requestUrl.searchParams)).then(() => {
            response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            response.end('<!doctype html><html><body><h1>Withings connected</h1><p>You can close this window.</p></body></html>');
        }).catch(error => {
            const isInvalidRequest = error instanceof CallbackRequestError;
            const status = isInvalidRequest ? 400 : 500;
            const message = isInvalidRequest ? error.message : 'Unable to complete Withings authorization.';
            const safeMessage = message.replace(/[&<>"']/g, character => ({
                '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
            }[character] || character));
            response.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' });
            response.end(`<!doctype html><html><body><h1>Withings authorization failed</h1><p>${safeMessage}</p></body></html>`);
        });
    });
    server.listen(options.port, 'localhost');
    return server;
}
