import type {BiometricSleep} from '../../../shared/types/index.js';
import type {RangeBarSeries} from '../../components/range-bar-chart/range-bar-chart.js';
import {formatClockHour} from '../../utils/date.js';

const DAY = 86_400;
const MERGE_GAP = 30 * 60;
export const SLEEP_DETAIL_RANGE = 91 * DAY;

/** Local clock hours since noon, from 0 at noon through midnight to 24 at noon. */
function clockHour(date: Date): number {
    const hour = date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600 + date.getMilliseconds() / 3_600_000;
    return hour >= 12 ? hour - 12 : hour + 12;
}

/** Split sleep stages at local noon and group them under the ending calendar date. */
export function sleepSeries(records: BiometricSleep[]): RangeBarSeries[] {
    const light: RangeBarSeries = {id: 'light', label: 'Light', className: 'biometrics-sleep-light', points: []};
    const deep: RangeBarSeries = {id: 'deep', label: 'Deep', className: 'biometrics-sleep-deep', points: []};
    const rem: RangeBarSeries = {id: 'rem', label: 'REM', className: 'biometrics-sleep-rem', points: []};
    const manual: RangeBarSeries = {id: 'manual', label: 'Manual', className: 'biometrics-sleep-manual', points: []};
    const inBed: RangeBarSeries = {id: 'in-bed', label: 'Time in Bed', className: 'biometrics-sleep-in-bed', points: []};
    const byType = new Map([[0, inBed], [1, light], [2, deep], [3, rem], [4, manual]]);
    for (const record of records) {
        const series = byType.get(record.type);
        if (!series) continue;
        if (!Number.isFinite(record.start) || !Number.isFinite(record.end) || record.end <= record.start) continue;
        let start = record.start;
        while (start < record.end) {
            const date = new Date(start * 1000);
            if (!Number.isFinite(date.getTime())) break;
            const noon = new Date(date);
            noon.setHours(12, 0, 0, 0);
            if (noon.getTime() <= date.getTime()) noon.setDate(noon.getDate() + 1);
            const boundary = noon.getTime() / 1000;
            const end = Math.min(record.end, boundary);
            if (!(end > start)) break;
            const day = new Date(noon);
            day.setHours(0, 0, 0, 0);
            const x = day.getTime() / 1000;
            series.points.push({x, y: clockHour(date), yEnd: end === boundary ? 24 : clockHour(new Date(end * 1000))});
            start = end;
        }
    }
    return [light, deep, rem, manual, inBed];
}

/** Merge valid sleeping intervals before splitting at noon; awake records are not displayed. */
export function mergedSleepSeries(records: BiometricSleep[]): RangeBarSeries[] {
    const ordered = records.filter(record => Number.isInteger(record.type) && record.type >= 1 && record.type <= 4 &&
        Number.isFinite(record.start) && Number.isFinite(record.end) && record.end > record.start)
        .sort((a, b) => a.start - b.start || a.end - b.end);
    const merged: BiometricSleep[] = [];
    for (const record of ordered) {
        const previous = merged[merged.length - 1];
        if (previous && record.start - previous.end < MERGE_GAP) {
            previous.end = Math.max(previous.end, record.end);
        } else {
            merged.push({start: record.start, end: record.end, type: 1});
        }
    }
    const [series] = sleepSeries(merged);
    return [{...series, id: 'sleep', label: 'Sleep'}];
}

/** The 3M preset spans 91 days; only longer ranges use merged segments. */
export function sleepSeriesForRange(detailed: RangeBarSeries[], merged: RangeBarSeries[], start: number, end: number): RangeBarSeries[] {
    return end - start > SLEEP_DETAIL_RANGE ? merged : detailed;
}

export function formatSleepHour(value: number): string {
    const hour = (value + 12) % 24;
    return formatClockHour(hour);
}
