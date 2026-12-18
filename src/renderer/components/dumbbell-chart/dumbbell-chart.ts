import {Chart, createDiv, createSvg} from '../chart/chart.js';
import type {ChartOptions, ChartPoint, ChartSeries} from '../chart/chart.js';
import type {Scale} from '../chart/scale.js';

export interface DumbbellPoint extends ChartPoint {
    /** Second value paired with `y` at this date. */
    yEnd: number;
}

export type DumbbellSeries = ChartSeries<DumbbellPoint>;

export interface DumbbellChartOptions extends Omit<ChartOptions<DumbbellPoint>, 'onRender'> {
    firstValueLabel?: string;
    secondValueLabel?: string;
    onRender?: (chart: DumbbellChart) => void;
}

/** Displays pairs of values at each date, connected by an independent vertical line. */
export class DumbbellChart extends Chart<DumbbellPoint> {
    private readonly firstValueLabel: string;
    private readonly secondValueLabel: string;

    constructor(container: HTMLElement, options: DumbbellChartOptions = {}) {
        const {firstValueLabel = 'First', secondValueLabel = 'Second', onRender, ...chartOptions} = options;
        super(container, {...chartOptions, onRender: onRender ? chart => onRender(chart as DumbbellChart) : undefined});
        this.firstValueLabel = firstValueLabel;
        this.secondValueLabel = secondValueLabel;
        this.element.classList.add('dumbbell-chart');
    }

    protected getYExtent(points: DumbbellPoint[]): [number, number] {
        let min = Infinity, max = -Infinity;
        for (const point of points) {
            min = Math.min(min, point.y, point.yEnd);
            max = Math.max(max, point.y, point.yEnd);
        }
        return [min, max];
    }

    protected renderSeries(sx: Scale, sy: Scale): void {
        for (const series of this.series) {
            const group = this.createSeriesGroup(series);
            for (const point of series.points) {
                const x = sx(point.x), y1 = sy(point.y), y2 = sy(point.yEnd);
                group.append(
                    createSvg('line', {class: 'dbc-line', x1: x, x2: x, y1, y2}),
                    createSvg('circle', {class: 'dbc-point', cx: x, cy: y1, r: 3.5}),
                    createSvg('circle', {class: 'dbc-point', cx: x, cy: y2, r: 3.5})
                );
            }
            this.seriesLayer.appendChild(group);
        }
    }

    protected onPointerMove = (event: PointerEvent) => {
        const {sx, sy} = this;
        if (!sx || !sy) return;
        const xValue = sx.invert(event.clientX - this.plot.getBoundingClientRect().left);
        const best = this.nearestPoint(xValue);
        if (!best) return;
        const x = sx(best.point.x), y1 = sy(best.point.y), y2 = sy(best.point.yEnd);
        const top = Math.min(y1, y2);
        this.hoverLayer.replaceChildren(
            createSvg('line', {class: 'lc-crosshair', x1: x, x2: x, y1: top, y2: this.height}),
            createSvg('circle', {class: 'lc-hover-point', cx: x, cy: y1, r: 5}),
            createSvg('circle', {class: 'lc-hover-point', cx: x, cy: y2, r: 5})
        );
        if (this.options.showTooltip) {
            const content = document.createDocumentFragment();
            content.appendChild(createDiv('lc-tooltip-x', this.formatDate(best.point.x)));
            const unit = this.options.tooltipUnit ? ` ${this.options.tooltipUnit}` : '';
            content.appendChild(createDiv('lc-tooltip-y', `${this.firstValueLabel}: ${best.point.y.toFixed(1)}${unit}`));
            content.appendChild(createDiv('lc-tooltip-y', `${this.secondValueLabel}: ${best.point.yEnd.toFixed(1)}${unit}`));
            if (best.series.label) content.appendChild(createDiv('lc-tooltip-y', best.series.label));
            this.tooltip.replaceChildren(content);
        } else {
            this.tooltip.replaceChildren();
        }
        this.positionTooltip(x, top);
    };
}
