export const CHART_HEIGHT_MIN = 160;
export const CHART_HEIGHT_MAX = 640;
export const CHART_HEIGHT_STEP = 40;
export const CHART_HEIGHT_DEFAULT = 320;

export function validChartHeight(value: unknown): value is number {
    return typeof value === 'number' && Number.isInteger(value) &&
        value >= CHART_HEIGHT_MIN && value <= CHART_HEIGHT_MAX &&
        (value - CHART_HEIGHT_MIN) % CHART_HEIGHT_STEP === 0;
}
