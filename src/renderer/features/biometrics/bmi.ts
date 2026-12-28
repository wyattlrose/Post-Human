import type {LineChartPoint} from '../../components/line-chart/line-chart.js';

/** Current BMI uses the latest non-future weight and height in centimeters. */
export function currentBmi(weights: LineChartPoint[], heightCm: unknown, now: number): {value: number; date: number} | null {
    if (typeof heightCm !== 'number' || !Number.isFinite(heightCm) || heightCm <= 0) return null;
    let latest: LineChartPoint | undefined;
    for (const point of weights) {
        if (Number.isFinite(point.x) && point.x <= now && (!latest || point.x > latest.x)) latest = point;
    }
    if (!latest || !Number.isFinite(latest.y) || latest.y <= 0) return null;
    const value = latest.y / (heightCm / 100) ** 2;
    return Number.isFinite(value) ? {value, date: latest.x} : null;
}
