import {Chart} from '../chart/chart.js';
import type {ChartOptions, ChartPoint, ChartSeries} from '../chart/chart.js';
import type {Scale} from '../chart/scale.js';

export interface RangeBarPoint extends ChartPoint {
    /** End value along the y-axis; `y` is the start value. */
    yEnd: number;
}

export type RangeBarSeries = ChartSeries<RangeBarPoint>;

export interface RangeBarChartOptions extends Omit<ChartOptions<RangeBarPoint>, 'series' | 'showPoints' | 'showTooltip' | 'onRender'> {
    /** Fixed y-axis domain, independent of the data. */
    yDomain?: [number, number];
    /** Maximum bar width in pixels; defaults to 10. */
    barWidth?: number;
    onRender?: (chart: RangeBarChart) => void;
}

/** Draws independent vertical ranges at date positions; ranges are never stacked or aggregated. */
export class RangeBarChart extends Chart<RangeBarPoint> {
    private readonly barWidth: number;
    private readonly yDomain?: [number, number];

    protected get renderEmptyAxes(): boolean { return this.yDomain !== undefined; }

    constructor(container: HTMLElement, options: RangeBarChartOptions = {}) {
        const {yDomain, barWidth, onRender, ...chartOptions} = options;
        super(container, {...chartOptions, showTooltip: false,
            onRender: onRender ? chart => onRender(chart as RangeBarChart) : undefined});
        this.yDomain = yDomain && yDomain[1] > yDomain[0] ? yDomain : undefined;
        this.barWidth = Number.isFinite(barWidth) && barWidth! > 0 ? barWidth! : 10;
        this.element.classList.add('range-bar-chart');
    }

    setRanges(series: RangeBarSeries[]): void {
        this.setData(series);
    }

    protected getEmptyYExtent(): [number, number] {
        return this.yDomain ?? super.getEmptyYExtent();
    }

    protected getYExtent(): [number, number] {
        if (this.yDomain) return this.yDomain;
        let min = Infinity, max = -Infinity;
        for (const series of this.series) {
            for (const point of series.points) {
                min = Math.min(min, point.y, point.yEnd);
                max = Math.max(max, point.y, point.yEnd);
            }
        }
        return [min, max];
    }

    protected renderSeries(sx: Scale, sy: Scale): void {
        const width = this.getBarWidth(sx, this.barWidth, 1);
        for (const series of this.series) {
            const group = this.createSeriesGroup(series);
            for (const point of series.points) {
                const rect = this.createBar(sx, sy, {x: point.x, from: point.y, to: point.yEnd}, width,
                    {className: 'rbc-range', minimumHeight: 1, requireCenter: true});
                if (rect) group.appendChild(rect);
            }
            this.seriesLayer.appendChild(group);
        }
    }
}
