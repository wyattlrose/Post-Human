/** Date formats used for display, native date inputs, and external APIs. */
export const DATE_FORMATS = {
    shortDisplay: 'DD-MM-YY',
    inputDisplay: 'DD-MM-YYYY',
    calendar: 'YYYY-MM-DD',
    utcTimestamp: 'YYYY-MM-DDTHH:mm:ss.sssZ',
    sleepHour: 'h AM/PM'
} as const;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DISPLAY_DATE = /^\s*(\d{1,2})[\/.\- ](\d{1,2})[\/.\- ](\d{4})\s*$/;
const pad = (value: number, width = 2) => String(value).padStart(width, '0');

/** Formats Unix seconds as a local DD-MM-YY date. */
export function formatDate(seconds: number): string {
    const date = new Date(seconds * 1000);
    return `${pad(date.getDate())}-${pad(date.getMonth() + 1)}-${pad(date.getFullYear() % 100)}`;
}

/** Formats a local calendar date for a native input or API without shifting its timezone. */
export function formatLocalIsoDate(date: Date): string {
    if (!Number.isFinite(date.getTime())) return '';
    const year = date.getFullYear();
    if (year < 1 || year > 9999) return '';
    return `${pad(year, 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Formats Unix seconds as a UTC ISO timestamp; invalid values retain their original text. */
export function formatUtcTimestamp(seconds: number): string {
    const date = new Date(seconds * 1000);
    return Number.isFinite(date.getTime()) ? date.toISOString() : String(seconds);
}

function localDate(year: number, month: number, day: number): Date | null {
    if (!Number.isInteger(year) || year < 1 || year > 9999) return null;
    const date = new Date(0);
    date.setHours(0, 0, 0, 0);
    date.setFullYear(year, month, day);
    if (date.getFullYear() !== year || date.getMonth() !== month || date.getDate() !== day) return null;
    return date;
}

/** Converts an ISO input date to local-midnight Unix seconds. */
export function inputDateToTimestamp(value: string): number | null {
    const match = ISO_DATE.exec(value);
    const date = match ? localDate(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : null;
    return date ? Math.floor(date.getTime() / 1000) : null;
}

/** Converts Unix seconds to a local ISO input date. */
export function timestampToInputDate(seconds: number | null | undefined): string {
    return typeof seconds === 'number' && Number.isFinite(seconds)
        ? formatLocalIsoDate(new Date(seconds * 1000)) : '';
}

/** Converts YYYY-MM-DD to DD-MM-YYYY without changing its calendar date. */
export function formatDisplayDate(iso: string): string {
    const match = ISO_DATE.exec(iso);
    return match ? `${match[3]}-${match[2]}-${match[1]}` : '';
}

/** Converts a valid local DD-MM-YYYY date to YYYY-MM-DD, allowing common separators. */
export function parseDisplayDate(text: string): string | null {
    const match = DISPLAY_DATE.exec(text);
    if (!match) return null;
    const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
    if (!localDate(year, month - 1, day)) return null;
    return `${pad(year, 4)}-${pad(month)}-${pad(day)}`;
}

/** Parses an exact ISO calendar date as UTC milliseconds, including year 0000. */
export function parseUtcIsoDate(value: string): number | null {
    if (!ISO_DATE.test(value)) return null;
    const timestamp = Date.parse(`${value}T00:00:00.000Z`);
    return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value ? timestamp : null;
}

/** Formats a clock hour as h AM/PM. */
export function formatClockHour(hour: number): string {
    return `${hour % 12 || 12} ${hour < 12 ? 'AM' : 'PM'}`;
}
