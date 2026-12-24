export const DAY = 86_400;
export const MIN_DATE_RANGE_DAYS = 7;
export const MAX_DATE_RANGE_DAYS = 29_120;
export const DAILY_DETAIL_RANGE_DAYS = 84;

const WEEK = 7 * DAY;
const MAX_DATE_INTERVAL_DAYS = 364;
const TARGET_X_INTERVALS = 14;
export const TARGET_Y_INTERVALS = 8;

/** Limits an epoch-second date domain to the supported range, preserving the selected anchor. */
export function clampDateRange(start: number, end: number, anchor: 'start' | 'end' = 'end'): [number, number] {
    const lower = Math.min(start, end);
    const upper = Math.max(start, end);
    const span = Math.min(Math.max(upper - lower, MIN_DATE_RANGE_DAYS * DAY), MAX_DATE_RANGE_DAYS * DAY);
    return anchor === 'start' ? [lower, lower + span] : [upper - span, upper];
}

/** Daily local-date ticks for short ranges, otherwise fixed seven-day-multiple ticks. */
export function dateTicks(min: number, max: number): number[] {
    if (min === max) return [min];
    if (max - min <= 14 * DAY) {
        const date = new Date(min * 1000);
        const ticks: number[] = [];
        while (date.getTime() / 1000 <= max + 1e-6) {
            ticks.push(date.getTime() / 1000);
            date.setDate(date.getDate() + 1);
        }
        return ticks;
    }
    const weeks = Math.min(MAX_DATE_INTERVAL_DAYS / 7,
        Math.max(1, Math.ceil((max - min) / (TARGET_X_INTERVALS * WEEK) - 1e-9)));
    const step = weeks * WEEK;
    const ticks: number[] = [];
    for (let value = min; value <= max + 1e-6; value += step) ticks.push(value);
    return ticks;
}

/** Local calendar-day intervals, clipped to the selected range, with DST-aware boundaries. */
export function calendarDayIntervals(start: number, end: number): Array<{date: number; start: number; end: number}> {
    const day = new Date(start * 1000);
    day.setHours(0, 0, 0, 0);
    const intervals: Array<{date: number; start: number; end: number}> = [];
    while (day.getTime() / 1000 < end) {
        const date = day.getTime() / 1000;
        day.setDate(day.getDate() + 1);
        const next = day.getTime() / 1000;
        if (!(next > date)) break;
        intervals.push({date, start: Math.max(start, date), end: Math.min(end, next)});
    }
    return intervals;
}

/** Generates ticks using the fixed unit or the smallest multiple covering the data in at most eight intervals. */
export function yTicks(
    min: number,
    max: number,
    yMinimumUnitInterval: number,
    yMinimumRange?: number,
    yMaximumRange?: number,
    fixedInterval = false,
    targetIntervals = TARGET_Y_INTERVALS
): number[] {
    const unit = Number.isFinite(yMinimumUnitInterval) && yMinimumUnitInterval > 0 ? yMinimumUnitInterval : 0.1;
    const lowerLimit = Number.isFinite(yMinimumRange) ? yMinimumRange : undefined;
    const upperLimit = Number.isFinite(yMaximumRange) ? yMaximumRange : undefined;
    if (lowerLimit !== undefined && upperLimit !== undefined && lowerLimit > upperLimit) {
        throw new RangeError('yMinimumRange must not exceed yMaximumRange');
    }

    let low = Math.min(min, max);
    let high = Math.max(min, max);
    if (lowerLimit !== undefined) low = Math.max(low, lowerLimit);
    if (upperLimit !== undefined) high = Math.min(high, upperLimit);
    if (low > high) {
        low = high = upperLimit !== undefined && min > upperLimit ? upperLimit : lowerLimit ?? high;
    }

    const origin = lowerLimit ?? 0;
    let intervalCount = fixedInterval ? 1 : Math.max(1, Math.ceil((high - low) / (targetIntervals * unit) - 1e-10));
    let step = intervalCount * unit;
    let start: number;
    let end: number;
    let count: number;

    do {
        step = intervalCount * unit;
        start = origin + Math.floor((low - origin) / step + 1e-10) * step;
        end = origin + Math.ceil((high - origin) / step - 1e-10) * step;
        if (start === end) {
            start -= step;
            end += step;
        }
        if (lowerLimit !== undefined && start < lowerLimit) {
            end += lowerLimit - start;
            start = lowerLimit;
        }
        if (upperLimit !== undefined && end > upperLimit) {
            start -= end - upperLimit;
            end = upperLimit;
        }
        count = Math.round((end - start) / step);
        if (!fixedInterval && count > targetIntervals) intervalCount++;
    } while (!fixedInterval && count > targetIntervals);

    return Array.from({length: count + 1}, (_, index) => Number((start + index * step).toFixed(10)));
}
