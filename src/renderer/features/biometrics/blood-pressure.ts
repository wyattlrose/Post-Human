import type {BiometricBloodPressure} from '../../../shared/types/index.js';
import type {DumbbellSeries} from '../../components/dumbbell-chart/dumbbell-chart.js';

export type BloodPressureCategory = 'hypotension' | 'healthy' | 'elevated' | 'hypertension' | 'hypertension-2' | 'crisis';

/** Apply the highest-severity matching category to the complete measurement pair. */
export function bloodPressureCategory(systolic: number, diastolic: number): BloodPressureCategory {
    if (systolic > 180 || diastolic > 120) return 'crisis';
    if (systolic < 90 || diastolic < 60) return 'hypotension';
    if (systolic >= 140 || diastolic > 90) return 'hypertension-2';
    if (systolic >= 130 || diastolic >= 80) return 'hypertension';
    if (systolic >= 120) return 'elevated';
    return 'healthy';
}

export function bloodPressureSeries(readings: BiometricBloodPressure[], start: number, end: number): DumbbellSeries[] {
    const series: DumbbellSeries[] = [
        {id: 'hypotension', label: 'Hypotension', className: 'biometrics-pressure-hypotension', points: []},
        {id: 'healthy', label: 'Healthy', className: 'biometrics-pressure-healthy', points: []},
        {id: 'elevated', label: 'Elevated', className: 'biometrics-pressure-elevated', points: []},
        {id: 'hypertension', label: 'Hypertension', className: 'biometrics-pressure-hypertension', points: []},
        {id: 'hypertension-2', label: 'Hypertension 2', className: 'biometrics-pressure-hypertension-2', points: []},
        {id: 'crisis', label: 'Hypertension Crisis', className: 'biometrics-pressure-crisis', points: []}
    ];
    const byCategory = new Map(series.map(item => [item.id, item]));
    for (const reading of readings) {
        if (!Number.isFinite(reading.date) || !Number.isFinite(reading.systolic) || !Number.isFinite(reading.diastolic) ||
            reading.date < start || reading.date > end) continue;
        const category = bloodPressureCategory(reading.systolic, reading.diastolic);
        byCategory.get(category)!.points.push({x: reading.date, y: reading.systolic, yEnd: reading.diastolic});
    }
    return series;
}
