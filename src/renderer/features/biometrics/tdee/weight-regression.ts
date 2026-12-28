import type {LineChartPoint} from '../../../components/line-chart/line-chart.js';

const DAY = 86_400;

export interface WeightRegression {
    start: number;
    end: number;
    slopePerDay: number;
    origin: number;
    meanX: number;
    meanWeight: number;
    count: number;
}

/** Fit the current 28-local-calendar-day weight window, independent of nutrition. */
export function weightRegression(weights: LineChartPoint[], now: number): {regression: WeightRegression | null; count: number} {
    const startDate = new Date(now * 1000);
    startDate.setHours(0, 0, 0, 0);
    startDate.setDate(startDate.getDate() - 27);
    const start = startDate.getTime() / 1000;
    const readings = weights.filter(point => point.x >= start && point.x <= now &&
        Number.isFinite(point.x) && Number.isFinite(point.y));
    const count = readings.length;
    if (count < 2) return {regression: null, count};
    const origin = readings[0].x;
    const meanX = readings.reduce((sum, point) => sum + (point.x - origin) / DAY, 0) / count;
    const meanWeight = readings.reduce((sum, point) => sum + point.y, 0) / count;
    let covariance = 0, variance = 0;
    for (const point of readings) {
        const x = (point.x - origin) / DAY - meanX;
        covariance += x * (point.y - meanWeight);
        variance += x * x;
    }
    if (variance === 0) return {regression: null, count};
    return {regression: {start, end: now, slopePerDay: covariance / variance, origin, meanX, meanWeight, count}, count};
}

export function regressionWeightAt(regression: WeightRegression, timestamp: number): number {
    return regression.meanWeight + regression.slopePerDay * ((timestamp - regression.origin) / DAY - regression.meanX);
}
