import {Chart} from '../chart/chart.js';
import type {ChartOptions, ChartPoint, ChartSeries} from '../chart/chart.js';
import type {Scale} from '../chart/scale.js';

export interface BarChartPoint extends ChartPoint {
    /** Optional Unix-second bounds for the interval represented by this bar. */
    intervalStart?: number;
    intervalEnd?: number;
}
export type BarChartSeries = ChartSeries<BarChartPoint>;

export interface BarChartOptions extends Omit<ChartOptions<BarChartPoint>, 'showPoints' | 'showTooltip' | 'onRender'> {
    /** Maximum width for bars without interval bounds, in pixels; defaults to 24. */
    barWidth?: number;
    /** Desired gap between interval bars in rem, capped at 20% of each interval; defaults to 5. */
    intervalGapRem?: number;
    /** Called after every render, including empty and zero-size renders. */
    onRender?: (chart: BarChart) => void;
}

type StackedSeries = {series: BarChartSeries; bars: {x: number; from: number; to: number; intervalStart?: number; intervalEnd?: number}[]};

/** Time series rendered as stacks, with positive and negative values stacked separately from zero. */
export class BarChart extends Chart<BarChartPoint> {
    private readonly barWidth: number;
    private readonly intervalGapRem: number;
    private stacks: StackedSeries[] = [];

    protected get renderEmptyAxes(): boolean { return true; }

    constructor(container: HTMLElement, options: BarChartOptions = {}) {
        super(container, {
            ...options, showTooltip: false,
            onRender: options.onRender ? chart => options.onRender!(chart as BarChart) : undefined
        });
        this.barWidth = Number.isFinite(options.barWidth) && options.barWidth! > 0 ? options.barWidth! : 24;
        this.intervalGapRem = Number.isFinite(options.intervalGapRem) && options.intervalGapRem! >= 0 ? options.intervalGapRem! : 5;
        this.element.classList.add('bar-chart');
    }

    protected render(): void {
        const totals = new Map<number, { positive: number; negative: number }>();
        this.stacks = this.series.map(series => ({
            series,
            bars: series.points.map(point => {
                const total = totals.get(point.x) ?? {positive: 0, negative: 0};
                const key = point.y >= 0 ? 'positive' : 'negative';
                const from = total[key];
                total[key] += point.y;
                totals.set(point.x, total);
                return {x: point.x, from, to: total[key], intervalStart: point.intervalStart, intervalEnd: point.intervalEnd};
            })
        }));
        super.render();
    }

    protected getYExtent(_points: BarChartPoint[]): [number, number] {
        let min = 0, max = 0;
        for (const {bars} of this.stacks) {
            for (const bar of bars) {
                min = Math.min(min, bar.from, bar.to);
                max = Math.max(max, bar.from, bar.to);
            }
        }
        return [min, max];
    }

    protected padYTicks(ticks: number[]): number[] {
        return super.padYTicks(ticks, false);
    }

    protected renderSeries(sx: Scale, sy: Scale): void {
        const width = this.getBarWidth(sx, this.barWidth);
        const fontSize = typeof getComputedStyle === 'function' && document.documentElement
            ? parseFloat(getComputedStyle(document.documentElement).fontSize) : 16;
        const gap = this.intervalGapRem * (Number.isFinite(fontSize) && fontSize > 0 ? fontSize : 16);
        for (const {series, bars} of this.stacks) {
            const group = this.createSeriesGroup(series);
            for (const bar of bars) {
                const {intervalStart, intervalEnd} = bar;
                let barWidth = width;
                let x = bar.x;
                if (typeof intervalStart === 'number' && typeof intervalEnd === 'number' &&
                    Number.isFinite(intervalStart) && Number.isFinite(intervalEnd) && intervalEnd > intervalStart) {
                    const start = Math.max(intervalStart, sx.domain[0]);
                    const end = Math.min(intervalEnd, sx.domain[1]);
                    if (end <= start) continue;
                    const intervalWidth = Math.abs(sx(end) - sx(start));
                    barWidth = intervalWidth - Math.min(gap, intervalWidth * 0.2);
                    x = (start + end) / 2;
                }
                const rect = this.createBar(sx, sy, {...bar, x}, barWidth, {className: 'bc-bar'});
                if (rect) group.appendChild(rect);
            }
            this.seriesLayer.appendChild(group);
        }
    }
}
