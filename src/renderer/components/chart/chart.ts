import {linearScale, Scale} from './scale.js';
import {clampDateRange, dateTicks, yTicks, TARGET_Y_INTERVALS, DAY} from './ticks.js';
import {formatDate as formatEpochDate} from '../../utils/date.js';
import {nearestIndex} from './points.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
/** Retained for compatibility with existing chart consumers. */
export const EFFORT_MARKER_HOVER_DISTANCE = 18;
export {nearestIndex} from './points.js';

export interface ChartPoint {
    /** Unix epoch time in seconds. */
    x: number;
    y: number;
}

export interface ChartSeries<Point extends ChartPoint = ChartPoint> {
    id: string;
    label?: string;
    points: Point[];
    /** Extra class for styling (colour comes from CSS: `--lc-series-color`). */
    className?: string;
    /** Break line segments when consecutive x values are farther apart than this. */
    maxGap?: number;
    /** Whether this series participates in point hover and automatic marker thresholds. */
    interactive?: boolean;
    /** Override point-marker visibility for this series. */
    showPoints?: boolean;
}

type Content = string | Node;
export interface HorizontalGuide {
    value: number;
    /** CSS color, including custom properties. */
    color: string;
}
/** Backward-compatible aliases for existing chart consumers. */
export type LineChartPoint = ChartPoint;
export type LineChartSeries = ChartSeries;
export type LineChartHover = {series: ChartSeries; point: ChartPoint};

export interface ChartOptions<Point extends ChartPoint = ChartPoint> {
    /** Initial series of points; each inner array is one series, and x values are Unix epoch seconds. */
    series?: Point[][];
    /** Lowest y value allowed for generated ticks. */
    yMinimumRange?: number;
    /** Highest y value allowed for generated ticks. */
    yMaximumRange?: number;
    /** Lower y-axis bound when the series are empty; defaults to 0. */
    yMinimumDefault?: number;
    /** Upper y-axis bound when the series are empty; defaults to 10. */
    yMaximumDefault?: number;
    /** Seconds before now shown when empty and no explicit x domain is set; defaults to 28 days. */
    xDefaultRange?: number;
    /** Decimal places used for non-integer y-axis tick labels. */
    yDecimalPlaces?: number;
    /** Smallest allowed y-axis tick interval. */
    yMinimumUnitInterval?: number;
    /** Fixed y-axis tick interval; when set, the usual eight-interval target is not applied. */
    yTickInterval?: number;
    /** Place smaller y values at the top instead of the bottom. */
    yAxisInverted?: boolean;
    /** Minimum y-axis column width in pixels, including its padding. */
    yAxisWidth?: number;
    /** Override y-axis tick label formatting. */
    formatYTick?: (value: number) => string;
    /** Adds y-axis padding according to the chart type; defaults to false. */
    yAxisPadding?: boolean;
    /** Whether to show the built-in hover tooltip; defaults to true. */
    showTooltip?: boolean;
    /** Unit appended to tooltip values; defaults to kg. */
    tooltipUnit?: string;
    /** Whether to draw a circle at each data point; defaults to true. */
    showPoints?: boolean;
    /** Whether to show the legend for series that have labels; defaults to false. */
    showLegend?: boolean;
    /** Keep labelled legend entries visible when every series is empty; defaults to false. */
    showLegendWhenEmpty?: boolean;
    /** Opt in to console timings under this chart name. No data values are logged. */
    timingLabel?: string;
    /** Called after each render, including empty or zero-size renders; use `plotLayer`/`overlay` and `scales` to draw annotations. */
    onRender?: (chart: Chart<Point>) => void;
}

export type LineChartOptions = ChartOptions;

export function createSvg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] {
    const node = document.createElementNS(SVG_NS, tag);
    Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, String(v)));
    return node;
}

export function createDiv(className: string, content?: Content): HTMLDivElement {
    const node = document.createElement('div');
    node.className = className;
    if (content !== undefined) node.append(content);
    return node;
}

export class Chart<Point extends ChartPoint = ChartPoint> {
    readonly element: HTMLDivElement;
    /** HTML layer above the plot, sized to the plot area. */
    readonly overlay: HTMLDivElement;
    /** SVG group drawn above the lines, in plot pixel coordinates. */
    readonly plotLayer: SVGGElement;

    protected readonly options: ChartOptions<Point> & Required<Pick<ChartOptions<Point>,
        'series' | 'yDecimalPlaces' | 'yMinimumUnitInterval' | 'yAxisPadding' | 'showTooltip' | 'showPoints' | 'showLegend'>>;
    protected readonly yAxis: HTMLDivElement;
    protected readonly xAxis: HTMLDivElement;
    protected readonly legend: HTMLDivElement;
    protected readonly plot: HTMLDivElement;
    protected readonly svgEl: SVGSVGElement;
    protected readonly gridLayer: SVGGElement;
    protected readonly seriesLayer: SVGGElement;
    protected readonly hoverLayer: SVGGElement;
    protected readonly tooltip: HTMLDivElement;
    protected readonly observer: ResizeObserver;

    protected series: ChartSeries<Point>[] = [];
    protected width = 0;
    protected height = 0;
    protected sx: Scale | null = null;
    protected sy: Scale | null = null;
    protected xDomain: [number, number] | null = null;

    constructor(container: HTMLElement, options: ChartOptions<Point> = {}) {
        this.options = {
            series: [],
            yDecimalPlaces: 1,
            yMinimumUnitInterval: 0.1,
            yAxisPadding: false,
            showPoints: true,
            showLegend: false,
            showTooltip: true,
            ...options
        };
        this.series = this.options.series.map((points, index) => ({
            id: `series-${index}`,
            points: [...points].sort((a, b) => a.x - b.x)
        }));

        this.element = createDiv('chart line-chart');
        if (options.yAxisWidth !== undefined && Number.isFinite(options.yAxisWidth) && options.yAxisWidth >= 0) {
            this.element.style.setProperty('--lc-y-axis-width', `${options.yAxisWidth}px`);
        }
        this.yAxis = createDiv('lc-y-axis');
        this.plot = createDiv('lc-plot');
        this.xAxis = createDiv('lc-x-axis');
        this.legend = createDiv('lc-legend');

        this.svgEl = createSvg('svg', {class: 'lc-svg'});
        this.gridLayer = createSvg('g', {class: 'lc-grid'});
        this.seriesLayer = createSvg('g', {class: 'lc-series-layer'});
        this.plotLayer = createSvg('g', {class: 'lc-plot-layer'});
        this.hoverLayer = createSvg('g', {class: 'lc-hover'});
        this.svgEl.append(this.gridLayer, this.seriesLayer, this.plotLayer, this.hoverLayer);

        this.overlay = createDiv('lc-overlay');
        this.tooltip = createDiv('lc-tooltip');
        this.tooltip.hidden = true;
        this.plot.append(this.svgEl, this.overlay, this.tooltip);

        this.element.append(this.yAxis, this.plot, createDiv('lc-corner'), this.xAxis, this.legend);
        container.appendChild(this.element);
        this.renderLegend();

        this.plot.addEventListener('pointermove', e => this.onPointerMove(e));
        this.plot.addEventListener('pointerleave', this.hideHover);

        this.observer = new ResizeObserver(entries => {
            const {width, height} = entries[0].contentRect;
            if (width === this.width && height === this.height) return;
            this.width = width;
            this.height = height;
            this.renderTimed('resize');
        });
        this.observer.observe(this.plot);
    }

    /** Accepts a single series of points or multiple series. */
    setData(data: Point[] | ChartSeries<Point>[]) {
        const start = performance.now();
        const list: ChartSeries<Point>[] = data.length && 'points' in data[0]
            ? data as ChartSeries<Point>[]
            : [{id: 'default', points: data as Point[]}];
        this.series = list.map(s => ({...s, points: [...s.points].sort((a, b) => a.x - b.x)}));
        this.renderLegend();
        this.logTiming('setData sort and legend', start);
        this.renderTimed('setData');
    }

    /** Fixes the visible x range in epoch seconds (instead of the data extent); null restores the data extent. */
    setXDomain(domain: [number, number] | null) {
        this.xDomain = domain && domain[1] > domain[0] ? clampDateRange(domain[0], domain[1]) : null;
        this.renderTimed('setXDomain');
    }

    private logTiming(operation: string, start: number): void {
        if (!this.options.timingLabel) return;
        const count = this.series.reduce((total, series) => total + series.points.length, 0);
        console.log(`[chart timing] ${this.options.timingLabel} ${operation}: ${(performance.now() - start).toFixed(1)} ms; ${count} points`);
    }

    private renderTimed(reason: string): void {
        const start = performance.now();
        try {
            this.render();
        } finally {
            this.logTiming(`render (${reason})`, start);
        }
    }

    /** Current scales (data -> plot pixels); null before the first render with a usable plot size. */
    get scales(): {x: Scale; y: Scale} | null {
        return this.sx && this.sy ? {x: this.sx, y: this.sy} : null;
    }

    destroy() {
        this.observer.disconnect();
        this.element.remove();
    }

    protected formatDate(value: number): string {
        return formatEpochDate(value);
    }

    /** Find the nearest date across non-empty series. */
    protected nearestPoint(x: number): {series: ChartSeries<Point>; point: Point} | null {
        let best: {series: ChartSeries<Point>; point: Point} | null = null;
        for (const series of this.series) {
            if (!series.points.length || series.interactive === false) continue;
            const point = series.points[nearestIndex(series.points, x)];
            if (!best || Math.abs(point.x - x) < Math.abs(best.point.x - x)) best = {series, point};
        }
        return best;
    }

    protected positionTooltip(x: number, top: number): void {
        this.tooltip.hidden = !this.options.showTooltip;
        this.tooltip.style.left = `${x}px`;
        this.tooltip.style.top = `${top}px`;
        this.tooltip.style.setProperty('--lc-tooltip-point-y', `${top}px`);
    }

    private formatY(value: number, step: number): string {
        if (this.options.formatYTick) return this.options.formatYTick(value);
        const {yDecimalPlaces} = this.options;
        return Math.abs(step - Math.round(step)) < 1e-8 ? value.toFixed(0) : value.toFixed(yDecimalPlaces);
    }

    protected render() {
        const {yMinimumRange, yMaximumRange, yMinimumUnitInterval, yTickInterval, yAxisPadding, onRender} = this.options;
        const points = this.series.flatMap(s => s.points);
        const w = this.width, h = this.height;

        this.gridLayer.replaceChildren();
        this.seriesLayer.replaceChildren();
        this.yAxis.replaceChildren();
        this.xAxis.replaceChildren();
        this.hideHover();

        const isEmpty = points.length === 0;
        this.element.classList.toggle('is-empty', isEmpty);
        if (isEmpty) this.plotLayer.replaceChildren();
        if ((isEmpty && !this.renderEmptyAxes) || w === 0 || h === 0) {
            this.sx = this.sy = null;
            onRender?.(this);
            return;
        }

        this.svgEl.setAttribute('width', String(w));
        this.svgEl.setAttribute('height', String(h));

        let dataXMin = Infinity, dataXMax = -Infinity;
        for (const point of points) {
            dataXMin = Math.min(dataXMin, point.x);
            dataXMax = Math.max(dataXMax, point.x);
        }
        const now = Date.now() / 1000;
        const defaultRange = this.options.xDefaultRange;
        const emptyRange = typeof defaultRange === 'number' && Number.isFinite(defaultRange) && defaultRange > 0
            ? defaultRange : 28 * DAY;
        const [xMin, xMax] = this.xDomain ?? (isEmpty ? clampDateRange(now - emptyRange, now) : clampDateRange(dataXMin, dataXMax));
        let [yMin, yMax] = isEmpty
            ? this.getEmptyYExtent()
            : this.getYExtent(points);
        if (isEmpty && yMin >= yMax) [yMin, yMax] = [0, 10];
        const fixedInterval = yTickInterval !== undefined && Number.isFinite(yTickInterval) && yTickInterval > 0;
        const paddingIntervals = yAxisPadding ? this.padYTicks([0, 1]).length - 2 : 0;
        const ticks = yTicks(yMin, yMax, fixedInterval ? yTickInterval : yMinimumUnitInterval,
            isEmpty ? undefined : yMinimumRange, isEmpty ? undefined : yMaximumRange, fixedInterval,
            TARGET_Y_INTERVALS - paddingIntervals);
        const yValues = isEmpty
            ? [yMin, ...ticks.filter(value => value > yMin && value < yMax), yMax]
            : yAxisPadding ? this.padYTicks(ticks) : ticks;
        const yStep = ticks.length > 1 ? ticks[1] - ticks[0] : yMinimumUnitInterval;

        const sx = this.sx = linearScale([xMin, xMax], [0, w]);
        const sy = this.sy = linearScale([yValues[0], yValues[yValues.length - 1]], this.options.yAxisInverted ? [0, h] : [h, 0]);

        const xTicks = this.getXTicks(xMin, xMax);

        const axesStart = performance.now();
        this.renderAxisTicks(this.yAxis, yValues, sy, 'y', w, value => this.formatY(value, yStep));
        const drawnGuides = new Set<number>();
        for (const guide of this.getHorizontalGuides()) {
            if (!Number.isFinite(guide.value) || !guide.color ||
                guide.value < yValues[0] || guide.value > yValues[yValues.length - 1] ||
                drawnGuides.has(guide.value) || yValues.some(value => Math.abs(value - guide.value) < 1e-8)) continue;
            drawnGuides.add(guide.value);
            const y = sy(guide.value);
            this.gridLayer.appendChild(createSvg('line', {
                class: 'lc-grid-line lc-horizontal-guide', 'data-value': guide.value,
                x1: 0, x2: w, y1: y, y2: y, style: `--lc-guide-color: ${guide.color}`
            }));
        }
        this.renderAxisTicks(this.xAxis, xTicks.map(tick => tick.value), sx, 'x', h,
            value => {
                const date = this.formatDate(value);
                return xMax - xMin < 182 * DAY ? date.slice(0, 5) : date;
            }, xTicks.map(tick => tick.position));
        this.logTiming('draw axes', axesStart);

        if (!isEmpty) {
            const seriesStart = performance.now();
            try {
                this.renderSeries(sx, sy);
            } finally {
                this.logTiming('draw series', seriesStart);
            }
        }

        const callbackStart = performance.now();
        try {
            onRender?.(this);
        } finally {
            if (onRender) this.logTiming('render callback', callbackStart);
        }
    }

    /** Chart types opt in to rendering default axes when no series has points. */
    protected get renderEmptyAxes(): boolean { return false; }

    protected getEmptyYExtent(): [number, number] {
        const {yMinimumDefault, yMaximumDefault} = this.options;
        return [
            typeof yMinimumDefault === 'number' && Number.isFinite(yMinimumDefault) ? yMinimumDefault : 0,
            typeof yMaximumDefault === 'number' && Number.isFinite(yMaximumDefault) ? yMaximumDefault : 10
        ];
    }

    protected getYExtent(points: Point[]): [number, number] {
        let min = Infinity, max = -Infinity;
        for (const point of points) {
            min = Math.min(min, point.y);
            max = Math.max(max, point.y);
        }
        return [min, max];
    }

    protected padYTicks(ticks: number[], padLower = true): number[] {
        if (ticks.length < 2) return ticks;
        const first = ticks[0], last = ticks[ticks.length - 1];
        const step = padLower ? ticks[1] - first : last - ticks[ticks.length - 2];
        const upper = Number((last + step).toFixed(10));
        return padLower ? [Number((first - step).toFixed(10)), ...ticks, upper] : [...ticks, upper];
    }

    /** Creates the shared series group used by lines and bars. */
    protected createSeriesGroup(series: ChartSeries<Point>): SVGGElement {
        return createSvg('g', {class: `lc-series ${series.className ?? ''}`.trim(), 'data-series': series.id});
    }

    /** Size bars from their closest distinct date, with an optional pixel minimum. */
    protected getBarWidth(sx: Scale, maximum: number, minimum = 0): number {
        const xs = [...new Set(this.series.flatMap(series => series.points.map(point => point.x)))].sort((a, b) => a - b);
        let spacing = Infinity;
        for (let index = 1; index < xs.length; index++) spacing = Math.min(spacing, sx(xs[index]) - sx(xs[index - 1]));
        return Math.max(minimum, Math.min(maximum, spacing * 0.8));
    }

    /** Clip an individual bar to the plot without affecting axis or pointer geometry. */
    protected createBar(
        sx: Scale, sy: Scale, bar: {x: number; from: number; to: number}, width: number,
        {className, minimumHeight = 0, requireCenter = false}: {
            className: string; minimumHeight?: number; requireCenter?: boolean;
        }
    ): SVGRectElement | null {
        const center = sx(bar.x);
        if (requireCenter && (center < 0 || center > this.width)) return null;
        const left = Math.max(0, center - width / 2);
        const right = Math.min(this.width, center + width / 2);
        const y1 = sy(bar.from), y2 = sy(bar.to);
        if (minimumHeight && (Math.max(y1, y2) < 0 || Math.min(y1, y2) > this.height)) return null;
        const top = minimumHeight
            ? Math.max(0, Math.min(this.height - minimumHeight, Math.min(y1, y2)))
            : Math.max(0, Math.min(y1, y2));
        const bottom = minimumHeight
            ? Math.min(this.height, Math.max(top + minimumHeight, y1, y2))
            : Math.min(this.height, Math.max(y1, y2));
        if (right <= left || bottom <= top) return null;
        return createSvg('rect', {class: className, x: left, y: top, width: right - left, height: bottom - top});
    }

    protected renderSeries(_sx: Scale, _sy: Scale): void {}

    protected getHorizontalGuides(): readonly HorizontalGuide[] { return []; }

    /** Tick values determine labels; positions may differ for interval-based charts. */
    protected getXTicks(min: number, max: number): Array<{value: number; position: number}> {
        return dateTicks(min, max).map(value => ({value, position: value}));
    }

    private renderAxisTicks(
        axis: HTMLDivElement,
        values: number[],
        scale: Scale,
        orientation: 'x' | 'y',
        extent: number,
        format: (value: number) => string,
        positions?: number[]
    ) {
        values.forEach((value, index) => {
            const position = scale(positions?.[index] ?? value);
            const guide = orientation === 'y' ? this.getHorizontalGuides().find(item =>
                Number.isFinite(item.value) && item.color && Math.abs(item.value - value) < 1e-8) : undefined;
            const line = orientation === 'x'
                ? createSvg('line', {class: 'lc-grid-line', x1: position, x2: position, y1: 0, y2: extent})
                : createSvg('line', {class: guide ? 'lc-grid-line lc-horizontal-guide' : 'lc-grid-line',
                    x1: 0, x2: extent, y1: position, y2: position, 'data-value': value,
                    ...(guide ? {style: `--lc-guide-color: ${guide.color}`} : {})});
            // The frame already draws ordinary lines at the plot edges.
            const atEdge = scale.range.some(edge => Math.abs(position - edge) < 1e-8);
            if (orientation === 'y' && (!atEdge || guide)) this.gridLayer.appendChild(line);

            const label = createDiv('lc-tick', format(value));
            label.style.setProperty('--lc-pos', `${position}px`);
            axis.appendChild(label);
        });
    }

    private renderLegend() {
        this.legend.replaceChildren();
        const labelled = this.series.filter(s => s.label);
        const hasData = this.series.some(s => s.points.length > 0);
        const showEntries = hasData || this.options.showLegendWhenEmpty === true;
        this.legend.hidden = !this.options.showLegend || !showEntries || labelled.length === 0;
        (showEntries ? labelled : []).forEach(s => {
            const item = createDiv(`lc-legend-item ${s.className ?? ''}`.trim());
            item.append(createDiv('lc-legend-swatch'), s.label!);
            this.legend.appendChild(item);
        });
    }

    protected onPointerMove = (_e: PointerEvent) => {};

    /** Hides the point-hover crosshair and tooltip. */
    hideHover = () => {
        this.hoverLayer.replaceChildren();
        this.tooltip.replaceChildren();
        this.tooltip.hidden = true;
    };
}
