/** Time range selection for the weight chart. */

export {formatDate} from '../../utils/date.js';

export const DAY = 86400;

export const MIN_RANGE_DAYS = 7;
export const MAX_RANGE_DAYS = 29120;

/**
 * Clamps a time range to 7..29120 days.
 * `anchor` decides which end stays fixed when the range has to change.
 */
export function clampRange(start: number, end: number, anchor: 'start' | 'end' = 'end'): [number, number] {
    const span = Math.min(Math.max(end - start, MIN_RANGE_DAYS * DAY), MAX_RANGE_DAYS * DAY);
    return anchor === 'start' ? [start, start + span] : [end - span, end];
}

