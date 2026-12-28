import type {BiometricNutrition} from '../../../../shared/types/index.js';
import type {LineChartPoint} from '../../../components/line-chart/line-chart.js';
import {weightRegression} from './weight-regression.js';

const DAYS = 28;
const SECONDS_PER_DAY = 86_400;
const KCAL_PER_KG = 7700;

export interface TdeeEstimate {
    kcalPerDay: number | null;
    intakeDays: number;
    weightReadings: number;
}

/** Estimate current expenditure from a weight trend and the preceding days' recorded intake. */
export function calculateTdee(weights: LineChartPoint[], nutrition: BiometricNutrition[], now: number): TdeeEstimate {
    const today = new Date(now * 1000);
    // Nutrition dates are UTC-encoded calendar dates, not timestamps in the local timezone.
    const todayKey = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) / 1000;
    const intakeStart = todayKey - DAYS * SECONDS_PER_DAY;
    const recorded = nutrition.filter(row => row.date >= intakeStart && row.date < todayKey &&
        row.energy !== null && Number.isFinite(row.energy));
    const {regression, count} = weightRegression(weights, now);
    const result: TdeeEstimate = {kcalPerDay: null, intakeDays: recorded.length, weightReadings: count};
    if (!recorded.length || !regression) return result;
    const intake = recorded.reduce((sum, row) => sum + row.energy!, 0) / recorded.length;
    result.kcalPerDay = intake - regression.slopePerDay * KCAL_PER_KG;
    return result;
}
