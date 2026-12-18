import type {BiometricNutrition} from '../../../shared/types/index.js';
import type {BarChartSeries} from '../../components/bar-chart/bar-chart.js';
import {dateTicks, calendarDayIntervals, DAILY_DETAIL_RANGE_DAYS, DAY} from '../../components/chart/ticks.js';

/** Convert the stored UTC calendar date to a timestamp on the same local calendar date. */
export function nutritionLocalDate(timestamp: number): number {
    const date = new Date(timestamp * 1000);
    const local = new Date(0);
    local.setHours(0, 0, 0, 0);
    local.setFullYear(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
    return local.getTime() / 1000;
}

function localCalendarDay(timestamp: number): number {
    const date = new Date(timestamp * 1000);
    return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 1000;
}

/** Average complete recorded days in each interval between date ticks. */
export function nutritionSeries(rows: BiometricNutrition[], start: number, end: number): BarChartSeries[] {
    const series: BarChartSeries[] = [
        {id: 'protein', label: 'Protein', className: 'biometrics-nutrition-protein', points: []},
        {id: 'fat', label: 'Fat', className: 'biometrics-nutrition-fat', points: []},
        {id: 'carbs', label: 'Carbohydrates', className: 'biometrics-nutrition-carbs', points: []}
    ];
    if (end - start <= DAILY_DETAIL_RANGE_DAYS * DAY) {
        const days = new Map(calendarDayIntervals(start, end).map(interval => [interval.date, interval]));
        for (const row of rows) {
            if (row.protein === null || row.fat === null || row.carbs === null ||
                !Number.isFinite(row.protein) || !Number.isFinite(row.fat) || !Number.isFinite(row.carbs)) continue;
            const interval = days.get(nutritionLocalDate(row.date));
            if (!interval) continue;
            const x = (interval.start + interval.end) / 2;
            const bounds = {intervalStart: interval.start, intervalEnd: interval.end};
            series[0].points.push({x, ...bounds, y: row.protein * 4});
            series[1].points.push({x, ...bounds, y: row.fat * 9});
            series[2].points.push({x, ...bounds, y: row.carbs * 4});
        }
        return series;
    }
    const ticks = dateTicks(start, end);
    const step = ticks.length > 1 ? ticks[1] - ticks[0] : end - start;
    const startDay = localCalendarDay(start);
    const endDay = localCalendarDay(end);
    const finalBucket = Math.max(0, Math.ceil((end - start) / step) - 1);
    const buckets = new Map<number, {count: number; protein: number; fat: number; carbs: number}>();
    for (const row of rows) {
        if (row.date < startDay || row.date > endDay ||
            row.protein === null || row.fat === null || row.carbs === null ||
            !Number.isFinite(row.protein) || !Number.isFinite(row.fat) || !Number.isFinite(row.carbs)) continue;
        const bucketIndex = Math.min(finalBucket, Math.floor((row.date - startDay) / step));
        const bucket = buckets.get(bucketIndex) ?? {count: 0, protein: 0, fat: 0, carbs: 0};
        bucket.count++;
        bucket.protein += row.protein * 4;
        bucket.fat += row.fat * 9;
        bucket.carbs += row.carbs * 4;
        buckets.set(bucketIndex, bucket);
    }
    for (const [index, bucket] of [...buckets].sort(([a], [b]) => a - b)) {
        const left = start + index * step;
        const right = Math.min(end, left + step);
        const x = (left + right) / 2;
        const bounds = {intervalStart: left, intervalEnd: right};
        series[0].points.push({x, ...bounds, y: bucket.protein / bucket.count});
        series[1].points.push({x, ...bounds, y: bucket.fat / bucket.count});
        series[2].points.push({x, ...bounds, y: bucket.carbs / bucket.count});
    }
    return series;
}
