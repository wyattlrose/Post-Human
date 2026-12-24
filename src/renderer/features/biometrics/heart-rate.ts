import type {BiometricHeartRate, BiometricSleep} from '../../../shared/types/index.js';
import type {LineChartPoint, LineChartSeries} from '../../components/line-chart/line-chart.js';

const DAY = 86_400;

/** Classify by actual sleep intervals, independently of their chart representation. */
export function heartRateSeries(readings: BiometricHeartRate[], sleep: BiometricSleep[], start: number, end: number): {awake: LineChartSeries[]; asleep: LineChartSeries[]} {
    const intervals = sleep.filter(item => item.type >= 1 && item.type <= 4 && Number.isInteger(item.type) &&
        Number.isFinite(item.start) && Number.isFinite(item.end) && item.end > item.start)
        .sort((a, b) => a.start - b.start);
    const awake: BiometricHeartRate[] = [], asleep: BiometricHeartRate[] = [];
    const ordered = readings.filter(reading => Number.isFinite(reading.date) && reading.date >= start && reading.date <= end)
        .sort((a, b) => a.date - b.date);
    let index = 0, latestEnd = -Infinity;
    for (const reading of ordered) {
        while (index < intervals.length && intervals[index].start <= reading.date) {
            latestEnd = Math.max(latestEnd, intervals[index].end);
            index++;
        }
        (reading.date < latestEnd ? asleep : awake).push(reading);
    }
    const makeSeries = (items: BiometricHeartRate[], kind: 'awake' | 'asleep'): LineChartSeries[] => {
        const points = heartRatePoints(items, start, end);
        const interval = heartRateInterval(start, end);
        const days = (end - start) / DAY;
        const detailStep = days <= 94 ? 0 : days <= 365 ? 3600 : DAY;
        const result: LineChartSeries[] = [{
            id: `${kind}-raw`, label: detailStep === 0 ? 'Readings' : detailStep === DAY ? 'Daily average' : 'Hourly average',
            className: `biometrics-heart-rate-${kind} biometrics-heart-rate-raw`,
            points: detailStep ? heartRateAverages(points, start, end, detailStep) : points, maxGap: 36 * 3600
        }];
        if (interval) result.push({
            id: `${kind}-average`, label: `${interval}-day average`,
            className: `biometrics-heart-rate-${kind} biometrics-heart-rate-average`,
            points: heartRateAverages(points, start, end, interval * DAY), maxGap: 3 * interval * DAY
        });
        return result;
    };
    return {awake: makeSeries(awake, 'awake'), asleep: makeSeries(asleep, 'asleep')};
}

/** Select the raw readings used for both display and interval averages. */
export function heartRatePoints(readings: BiometricHeartRate[], start: number, end: number): LineChartPoint[] {
    return readings.filter(reading => Number.isFinite(reading.date) && Number.isFinite(reading.rate) &&
        reading.date >= start && reading.date <= end).sort((a, b) => a.date - b.date)
        .map(reading => ({x: reading.date, y: reading.rate}));
}

function heartRateInterval(start: number, end: number): number {
    const days = (end - start) / DAY;
    return days <= 28 ? 0 : days <= 94 ? 1 : days <= 365 ? 3 : 7;
}

/** Average readings in non-overlapping intervals anchored to the selected range. */
function heartRateAverages(points: LineChartPoint[], start: number, end: number, step: number): LineChartPoint[] {
    const last = Math.max(0, Math.ceil((end - start) / step) - 1);
    const intervals = new Map<number, {sum: number; count: number}>();
    for (const point of points) {
        const index = Math.min(last, Math.floor((point.x - start) / step));
        const bucket = intervals.get(index) ?? {sum: 0, count: 0};
        bucket.sum += point.y;
        bucket.count++;
        intervals.set(index, bucket);
    }
    return [...intervals].sort(([a], [b]) => a - b).map(([index, bucket]) => {
        const left = start + index * step;
        return {x: (left + Math.min(left + step, end)) / 2, y: bucket.sum / bucket.count};
    });
}
