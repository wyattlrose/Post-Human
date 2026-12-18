import type {BiometricHeartRate, BiometricSleep} from '../../../shared/types/index.js';
import type {LineChartPoint, LineChartSeries} from '../../components/line-chart/line-chart.js';

const DAY = 86_400;

/** Classify by actual sleep intervals, independently of their chart representation. */
export function heartRateSeries(readings: BiometricHeartRate[], sleep: BiometricSleep[], start: number, end: number): LineChartSeries[] {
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
    return [
        {id: 'awake', label: 'Awake', className: 'biometrics-heart-rate-awake', points: heartRatePoints(awake, start, end)},
        {id: 'asleep', label: 'Asleep', className: 'biometrics-heart-rate-asleep', points: heartRatePoints(asleep, start, end)}
    ];
}

/** Average readings in range-dependent windows for longer views. */
export function heartRatePoints(readings: BiometricHeartRate[], start: number, end: number): LineChartPoint[] {
    const days = (end - start) / DAY;
    const window = days <= 84 ? 0 : days <= 90 ? 1 : days <= 365 ? 3 : 7;
    const visible = readings.filter(reading => Number.isFinite(reading.date) && Number.isFinite(reading.rate) &&
        reading.date >= start && reading.date <= end).sort((a, b) => a.date - b.date);
    if (!window) return visible.map(reading => ({x: reading.date, y: reading.rate}));

    // Anchor both series to the same selected range, not to their first reading.
    const step = window * DAY;
    const last = Math.max(0, Math.ceil((end - start) / step) - 1);
    const intervals = new Map<number, {sum: number; count: number}>();
    for (const reading of visible) {
        const index = Math.min(last, Math.floor((reading.date - start) / step));
        const bucket = intervals.get(index) ?? {sum: 0, count: 0};
        bucket.sum += reading.rate;
        bucket.count++;
        intervals.set(index, bucket);
    }
    return [...intervals].sort(([a], [b]) => a - b).map(([index, bucket]) => {
        const left = start + index * step;
        return {x: (left + Math.min(left + step, end)) / 2, y: bucket.sum / bucket.count};
    });
}
