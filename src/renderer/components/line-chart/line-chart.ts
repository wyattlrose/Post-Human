import {Chart, createDiv, createSvg} from '../chart/chart.js';
import type {ChartOptions, HorizontalGuide, LineChartHover} from '../chart/chart.js';
import type {Scale} from '../chart/scale.js';
import {nearestIndex} from '../chart/points.js';

export type {LineChartPoint, LineChartSeries} from '../chart/chart.js';
export {EFFORT_MARKER_HOVER_DISTANCE} from '../chart/chart.js';

export interface LineChartOptions extends Omit<ChartOptions, 'onRender'> {
    /** Colored horizontal guides at y values, replacing matching grid lines. */
    horizontalGuides?: HorizontalGuide[];
    /** Show all markers when the total point count across series is below this value. */
    showPointsBelow?: number;
    onRender?: (chart: LineChart) => void;
}

export class LineChart extends Chart {
    private readonly horizontalGuides: HorizontalGuide[];
    private readonly showPointsBelow: number;

    protected get renderEmptyAxes(): boolean { return true; }

    constructor(container: HTMLElement, options: LineChartOptions = {}) {
        super(container, {...options, onRender: options.onRender ? chart => options.onRender!(chart as LineChart) : undefined});
        this.horizontalGuides = options.horizontalGuides ?? [];
        this.showPointsBelow = Number.isFinite(options.showPointsBelow) && options.showPointsBelow! > 0
            ? options.showPointsBelow! : 0;
    }

    protected getHorizontalGuides(): readonly HorizontalGuide[] {
        return this.horizontalGuides ?? [];
    }

    protected renderSeries(sx: Scale, sy: Scale) {
        const showPoints = this.options.showPoints ||
            this.series.reduce((count, series) => count + (series.interactive === false ? 0 : series.points.length), 0) < this.showPointsBelow;
        this.series.forEach(s => {
            if (!s.points.length) return;
            const g = this.createSeriesGroup(s);
            const disconnected = (i: number) => i === 0 ||
                (s.maxGap !== undefined && s.points[i].x - s.points[i - 1].x > s.maxGap);
            const d = s.points.map((p, i) => `${disconnected(i) ? 'M' : 'L'}${sx(p.x)},${sy(p.y)}`).join(' ');
            g.appendChild(createSvg('path', {d, class: 'lc-line'}));
            // Isolated move commands are invisible without a marker.
            s.points.forEach((p, i) => {
                if ((s.showPoints ?? showPoints) ||
                    (s.showPoints !== false && disconnected(i) && (i === s.points.length - 1 || disconnected(i + 1)))) {
                    g.appendChild(createSvg('circle', {class: 'lc-point', cx: sx(p.x), cy: sy(p.y), r: 2.5}));
                }
            });
            this.seriesLayer.appendChild(g);
        });

    }

    protected onPointerMove = (e: PointerEvent) => {
        const {sx, sy} = this;
        if (!sx || !sy) return;
        const rect = this.plot.getBoundingClientRect();
        const xValue = sx.invert(e.clientX - rect.left);

        const best = this.nearestPoint(xValue);
        if (!best) return;
        const targetX = best.point.x;
        const hovers: LineChartHover[] = this.series
            .filter(s => s.points.length && s.interactive !== false)
            .map(s => ({series: s, point: s.points[nearestIndex(s.points, targetX)]}))
            .filter(hv => hv.point.x === targetX);

        const px = sx(targetX);
        const top = Math.min(...hovers.map(hv => sy(hv.point.y)));
        this.hoverLayer.replaceChildren(createSvg('line', {class: 'lc-crosshair', x1: px, x2: px, y1: top, y2: this.height}));
        hovers.forEach(hv => this.hoverLayer.appendChild(createSvg('circle', {
            class: `lc-hover-point ${hv.series.className ?? ''}`.trim(), cx: px, cy: sy(hv.point.y), r: 5
        })));

        if (this.options.showTooltip) {
            const content = document.createDocumentFragment();
            content.appendChild(createDiv('lc-tooltip-x', this.formatDate(targetX)));
            hovers.forEach(hv => content.appendChild(createDiv(
                'lc-tooltip-y',
                `${hv.series.label ? hv.series.label + ': ' : ''}${hv.point.y.toFixed(1)} ${this.options.tooltipUnit ?? 'kg'}`
            )));
            this.tooltip.replaceChildren(content);
        } else {
            this.tooltip.replaceChildren();
        }
        this.positionTooltip(px, top);
    };

}
