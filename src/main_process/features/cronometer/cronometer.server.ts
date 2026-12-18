// Ported from cronometer-mcp (packages/cronometer-client/src/cronometer.ts), MIT licensed.
// Talks to Cronometer's private web (GWT) API, which can change whenever Cronometer redeploys.
import type { CronometerExportType } from '../../../shared/types/index.js';
import {parseUtcIsoDate} from '../../../shared/date.js';

const LOGIN_PAGE_URL = 'https://cronometer.com/login/';
const LOGIN_URL = 'https://cronometer.com/login';
const GWT_URL = 'https://cronometer.com/cronometer/app';
const EXPORT_URL = 'https://cronometer.com/export';
const ORIGIN = 'https://cronometer.com';

// GWT build identifiers, captured from a cronometer.com web session (2026-11-13).
// If calls start failing with HTTP 500 or //EX responses, re-capture these from any
// POST to /cronometer/app: X-GWT-Permutation header and the 2nd field of the request body.
const GWT_CONTENT_TYPE = 'text/x-gwt-rpc; charset=UTF-8';
const GWT_MODULE_BASE = 'https://cronometer.com/cronometer/';
const GWT_PERMUTATION = '0EFF06F8710774B34D04BFA3409289E9';
const GWT_POLICY = 'B82D6F42004DB8749BB1C2080E1A4479';
const GWT_SERVICE = 'com.cronometer.shared.rpc.CronometerService';
const GWT_AUTHENTICATE_BODY =
    `7|0|5|${GWT_MODULE_BASE}|${GWT_POLICY}|${GWT_SERVICE}|authenticate|` +
    'java.lang.Integer/3438268394|1|2|3|4|1|5|5|-300|';

const MAX_AUTH_RESPONSE_BYTES = 1024 * 1024;
const MAX_EXPORT_RESPONSE_BYTES = 2 * 1024 * 1024;
const UPSTREAM_TIMEOUT_MS = 15_000;

const exportGenerators: Record<CronometerExportType, string> = {
    daily_nutrition: 'dailySummary',
    servings: 'servings',
    exercises: 'exercises',
    biometrics: 'biometrics',
    notes: 'notes'
};

export const CRONOMETER_EXPORT_TYPES = Object.keys(exportGenerators) as CronometerExportType[];

export interface CronometerSession {
    cookies: string;
    userId: string;
}

export interface CronometerExport {
    columns: string[];
    rows: string[][];
}

export type CronometerAuthenticationFailure = 'credentials' | 'session';

export class CronometerAuthenticationError extends Error {
    constructor(readonly reason: CronometerAuthenticationFailure) {
        super(`Cronometer authentication failed during ${reason}`);
        this.name = 'CronometerAuthenticationError';
    }
}

export type CronometerExportFailure = 'date_range' | 'format' | 'rate_limit' | 'session' | 'too_large' | 'upstream';

export class CronometerExportError extends Error {
    constructor(readonly reason: CronometerExportFailure) {
        super(`Cronometer data request failed during ${reason}`);
        this.name = 'CronometerExportError';
    }
}

type Fetcher = typeof fetch;

class CookieJar {
    readonly #cookies = new Map<string, string>();

    update(headers: Headers): void {
        for (const setCookie of headers.getSetCookie()) {
            const pair = setCookie.split(';', 1)[0];
            const separator = pair.indexOf('=');
            if (separator <= 0) continue;

            const name = pair.slice(0, separator).trim();
            const value = pair.slice(separator + 1).trim();
            if (value === '') this.#cookies.delete(name);
            else this.#cookies.set(name, value);
        }
    }

    header(): string {
        return [...this.#cookies.entries()].map(([name, value]) => `${name}=${value}`).join('; ');
    }

    has(name: string): boolean {
        return this.#cookies.has(name);
    }
}

// Logs in the same way the cronometer.com login page does: anti-CSRF token, form post, then GWT authenticate
export const authenticateCronometer = async (
    username: string,
    password: string,
    fetcher: Fetcher = fetch
): Promise<CronometerSession> => {
    const jar = new CookieJar();

    const loginPage = await fetcher(LOGIN_PAGE_URL, {
        headers: browserHeaders(),
        redirect: 'manual',
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)
    });
    assertUpstreamOk(loginPage, 'loading the login page');
    jar.update(loginPage.headers);
    const antiCsrf = extractAntiCsrf(await readLimitedText(loginPage));
    if (!antiCsrf) {
        throw new Error('Cronometer\'s login page did not contain an anti-CSRF token');
    }

    const loginResponse = await fetcher(LOGIN_URL, {
        body: new URLSearchParams({ anticsrf: antiCsrf, password, username }),
        headers: {
            ...browserHeaders(),
            'Content-Type': 'application/x-www-form-urlencoded',
            Cookie: jar.header(),
            Origin: ORIGIN,
            Referer: LOGIN_PAGE_URL
        },
        method: 'POST',
        redirect: 'manual',
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)
    });
    assertUpstreamOk(loginResponse, 'submitting credentials');
    jar.update(loginResponse.headers);

    const loginResult = parseLoginResponse(await readLimitedText(loginResponse));
    if (loginResult.error || !jar.has('sesnonce')) throw new CronometerAuthenticationError('credentials');

    const gwtResponse = await fetcher(GWT_URL, {
        body: GWT_AUTHENTICATE_BODY,
        headers: gwtHeaders(jar.header()),
        method: 'POST',
        redirect: 'manual',
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)
    });
    assertUpstreamOk(gwtResponse, 'authenticating the Cronometer session');
    jar.update(gwtResponse.headers);
    const userId = /^\/\/OK\[(\d+),/.exec(await readLimitedText(gwtResponse))?.[1];
    if (!userId) {
        throw new CronometerAuthenticationError('session');
    }

    return { cookies: jar.header(), userId };
}

// Mints a short-lived export nonce over GWT, then downloads the CSV. Dates are inclusive YYYY-MM-DD.
export const exportCronometerData = async (
    session: CronometerSession,
    type: CronometerExportType,
    startDate: string,
    endDate: string,
    fetcher: Fetcher = fetch
): Promise<CronometerExport> => {
    if (!Object.hasOwn(exportGenerators, type)) throw new CronometerExportError('format');
    validateExportDateRange(startDate, endDate);

    const sessionNonce = cookieValue(session.cookies, 'sesnonce');
    if (!sessionNonce || !/^\d+$/.test(session.userId)) {
        throw new CronometerExportError('session');
    }

    const tokenResponse = await fetcher(GWT_URL, {
        body: authorizationTokenBody(sessionNonce, session.userId),
        headers: gwtHeaders(session.cookies),
        method: 'POST',
        redirect: 'manual',
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)
    });
    assertExportResponse(tokenResponse);
    const exportNonce = parseAuthorizationToken(await readLimitedText(tokenResponse, MAX_AUTH_RESPONSE_BYTES));

    const exportUrl = new URL(EXPORT_URL);
    exportUrl.search = new URLSearchParams({
        nonce: exportNonce,
        generate: exportGenerators[type],
        start: startDate,
        end: endDate
    }).toString();

    const exportResponse = await fetcher(exportUrl, {
        headers: {
            Accept: 'text/csv,*/*;q=0.8',
            Cookie: session.cookies,
            Referer: GWT_MODULE_BASE
        },
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)
    });
    assertExportResponse(exportResponse);

    const contentType = exportResponse.headers.get('Content-Type')?.toLowerCase() ?? '';
    if (contentType.includes('text/html')) throw new CronometerExportError('session');

    let csv: string;
    try {
        csv = await readLimitedText(exportResponse, MAX_EXPORT_RESPONSE_BYTES);
    } catch (error) {
        if (error instanceof ResponseTooLargeError) throw new CronometerExportError('too_large');
        throw error;
    }
    if (/^\s*</.test(csv)) throw new CronometerExportError('session');
    return parseCronometerCsv(csv);
}

export const validateExportDateRange = (startDate: string, endDate: string): void => {
    const days = (parseIsoDate(endDate) - parseIsoDate(startDate)) / 86_400_000 + 1;
    if (days < 1) {
        throw new CronometerExportError('date_range');
    }
}

export const parseCronometerCsv = (csv: string): CronometerExport => {
    const records: string[][] = [];
    let record: string[] = [];
    let field = '';
    let quoted = false;
    let endedWithNewline = false;

    for (let index = 0; index < csv.length; index++) {
        const character = csv[index];
        if (quoted) {
            if (character === '"' && csv[index + 1] === '"') {
                field += '"';
                index++;
            } else if (character === '"') {
                quoted = false;
            } else {
                field += character;
            }
            endedWithNewline = false;
            continue;
        }

        if (character === '"' && field === '') {
            quoted = true;
        } else if (character === ',') {
            record.push(field);
            field = '';
        } else if (character === '\n' || character === '\r') {
            if (character === '\r' && csv[index + 1] === '\n') index++;
            record.push(field);
            records.push(record);
            record = [];
            field = '';
            endedWithNewline = true;
            continue;
        } else {
            field += character;
        }
        endedWithNewline = false;
    }
    if (quoted) throw new CronometerExportError('format');
    if (!endedWithNewline && (field !== '' || record.length > 0)) {
        record.push(field);
        records.push(record);
    }
    if (records.length === 0) return { columns: [], rows: [] };

    const columns = records[0];
    if (columns[0]?.charCodeAt(0) === 0xfeff) columns[0] = columns[0].slice(1);
    const rows = records.slice(1).filter(row => row.some(value => value !== ''));
    if (rows.some(row => row.length !== columns.length)) {
        throw new CronometerExportError('format');
    }
    return { columns, rows };
}

const browserHeaders = (): Record<string, string> => ({
    Accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
    'User-Agent': 'health/1.0 (Electron)'
});

const gwtHeaders = (cookies: string): Record<string, string> => ({
    'Content-Type': GWT_CONTENT_TYPE,
    Cookie: cookies,
    Origin: ORIGIN,
    Referer: GWT_MODULE_BASE,
    'X-GWT-Module-Base': GWT_MODULE_BASE,
    'X-GWT-Permutation': GWT_PERMUTATION
});

const assertUpstreamOk = (response: Response, action: string): void => {
    if (response.status < 200 || response.status >= 300) {
        throw new Error(`Cronometer returned HTTP ${response.status} while ${action}`);
    }
}

const assertExportResponse = (response: Response): void => {
    if (response.status === 401 || response.status === 403 || response.status === 302) {
        throw new CronometerExportError('session');
    }
    if (response.status === 429) throw new CronometerExportError('rate_limit');
    if (response.status < 200 || response.status >= 300) {
        throw new CronometerExportError('upstream');
    }
}

// generateAuthorizationToken(sessionNonce, userId, lifetimeSeconds, AuthScope)
const authorizationTokenBody = (sessionNonce: string, userId: string): string =>
    `7|0|8|${GWT_MODULE_BASE}|${GWT_POLICY}|${GWT_SERVICE}|generateAuthorizationToken|` +
    'java.lang.String/2004016611|I|com.cronometer.shared.user.AuthScope/2065601159|' +
    `${sessionNonce}|1|2|3|4|4|5|6|6|7|8|${userId}|3600|7|2|`;

const parseAuthorizationToken = (body: string): string => {
    // A GWT exception (//EX) means the session nonce was rejected or the RPC signature is stale
    if (body.startsWith('//EX')) throw new CronometerExportError('session');
    const quoted = /"(?:[^"\\]|\\.)*"/.exec(body)?.[0];
    if (!quoted) throw new CronometerExportError('format');

    try {
        const token: unknown = JSON.parse(quoted);
        if (typeof token !== 'string' || token.length < 1 || token.length > 4096) throw new Error();
        return token;
    } catch {
        throw new CronometerExportError('format');
    }
}

const cookieValue = (cookieHeader: string, name: string): string | undefined => {
    for (const cookie of cookieHeader.split(';')) {
        const separator = cookie.indexOf('=');
        if (separator < 1) continue;
        if (cookie.slice(0, separator).trim() === name) {
            return cookie.slice(separator + 1).trim();
        }
    }
    return undefined;
}

const parseIsoDate = (value: string): number => {
    const timestamp = parseUtcIsoDate(value);
    if (timestamp === null) {
        throw new CronometerExportError('date_range');
    }
    return timestamp;
}

const extractAntiCsrf = (html: string): string | undefined => {
    for (const match of html.matchAll(/<input\b[^>]*>/gi)) {
        const attributes = new Map<string, string>();
        for (const attribute of match[0].matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
            attributes.set(attribute[1].toLowerCase(), attribute[2] ?? attribute[3] ?? attribute[4]);
        }
        if (attributes.get('name') === 'anticsrf') return attributes.get('value');
    }
    return undefined;
}

const parseLoginResponse = (body: string): { error: string; redirect: string; success: boolean } => {
    try {
        const value: unknown = JSON.parse(body);
        if (typeof value !== 'object' || value === null) throw new Error();
        const record = value as Record<string, unknown>;
        return {
            error: typeof record.error === 'string' ? record.error : '',
            redirect: typeof record.redirect === 'string' ? record.redirect : '',
            success: record.success === true
        };
    } catch {
        throw new Error('Cronometer returned an unexpected login response');
    }
}

class ResponseTooLargeError extends Error {}

const readLimitedText = async (response: Response, maxBytes = MAX_AUTH_RESPONSE_BYTES): Promise<string> => {
    if (!response.body) return '';

    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            size += value.byteLength;
            if (size > maxBytes) {
                await reader.cancel('Response body exceeded limit');
                throw new ResponseTooLargeError('Cronometer returned an unexpectedly large response');
            }
            chunks.push(value);
        }
    } finally {
        reader.releaseLock();
    }

    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
    }
    return new TextDecoder().decode(bytes);
}
