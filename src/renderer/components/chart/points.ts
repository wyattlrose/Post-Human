import type {ChartPoint} from './chart.js';

/** Index of the point with x closest to `x` (points sorted by x). */
export function nearestIndex(points: ChartPoint[], x: number): number {
    let lo = 0, hi = points.length - 1;
    while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (points[mid].x < x) lo = mid + 1;
        else hi = mid;
    }
    if (lo > 0 && Math.abs(points[lo - 1].x - x) <= Math.abs(points[lo].x - x)) return lo - 1;
    return lo;
}
