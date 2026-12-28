import {LineChart, LineChartPoint} from '../../components/line-chart/line-chart.js';
import {BarChart} from '../../components/bar-chart/bar-chart.js';
import {RangeBarChart} from '../../components/range-bar-chart/range-bar-chart.js';
import {DumbbellChart} from '../../components/dumbbell-chart/dumbbell-chart.js';
import type {RangeBarSeries} from '../../components/range-bar-chart/range-bar-chart.js';
import {SegmentedControl} from '../../components/segmented-control/segmented-control.js';
import {Dropdown} from '../../components/dropdown/dropdown.js';
import {DateInput} from '../../components/date-input/date-input.js';
import type {BiometricBloodPressure, BiometricHeartRate, BiometricSleep, BiometricDataKind, BiometricEffort, BiometricNutrition, BiometricMeasurement, MeasurementKey, EffortType} from '../../../shared/types/index.js';
import {clampRange, DAY, formatDate} from './axes.js';
import {nutritionLocalDate, nutritionSeries} from './nutrition.js';
import {formatSleepHour, sleepSeries, mergedSleepSeries, sleepSeriesForRange} from './sleep.js';
import {createRefreshQueue} from './refresh-queue.js';
import {bloodPressureSeries} from './blood-pressure.js';
import {heartRateSeries} from './heart-rate.js';
import {CHART_HEIGHT_DEFAULT, validChartHeight} from '../../../shared/biometrics-chart-settings.js';
import {MEASUREMENTS} from '../../../shared/measurements.js';
import {MeasurementInput} from './measurements/measurement-input.js';
import {calculateTdee} from './tdee/tdee.js';
import {weightRegression, regressionWeightAt} from './tdee/weight-regression.js';
import {currentBmi} from './bmi.js';

type Period = 'L' | '12M' | '6M' | '3M';
type View = {kind: 'period'; period: Period} | {kind: 'effort'; effortId: number};
interface EffortDraft {
    startDate: number;
    typeKey: number;
    description: string;
}

const PERIOD_DAYS: Record<Exclude<Period, 'L'>, number> = {'12M': 364, '6M': 182, '3M': 91};
const EFFORT_LABEL_GAP = 8;
const EFFORT_LABEL_LEFT_INSET = 5;
const CHART_Y_AXIS_WIDTH = 56;

const nowSeconds = () => Math.floor(Date.now() / 1000);
const todayTimestamp = () => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return Math.floor(today.getTime() / 1000);
};
let activeCleanup: (() => void) | null = null;

/** CSS class carrying the effort type's shade. */
const typeClass = (type: EffortType | undefined) => type ? `effort-type-${type.text.toLowerCase()}` : 'effort-type-unknown';

function swatch(type: EffortType | undefined): HTMLSpanElement {
    const node = document.createElement('span');
    node.className = `biometrics-effort-swatch ${typeClass(type)}`;
    return node;
}

export async function loadBiometrics(page: 'biometrics' | 'measurements' = 'biometrics') {
    activeCleanup?.();

    const mainContent = document.getElementById('main-content');
    if (!mainContent) return;

    const template = document.getElementById('tpl-biometrics-dashboard') as HTMLTemplateElement | null;
    const dashboard = template?.content.firstElementChild?.cloneNode(true);
    if (!(dashboard instanceof HTMLElement)) {
        console.error('Could not find the Biometrics page template.');
        return;
    }

    mainContent.appendChild(dashboard);
    if (page === 'measurements') {
        dashboard.classList.add('measurements-dashboard');
        dashboard.querySelector('h1')!.textContent = 'Measurements';
    }

    const controller = new AbortController();
    const cleanupActions: Array<() => void> = [];
    let disposed = false;
    const cleanup = () => {
        if (disposed) return;
        disposed = true;
        controller.abort();
        cleanupActions.splice(0).reverse().forEach(dispose => dispose());
        dashboard.remove();
        if (activeCleanup === cleanup) activeCleanup = null;
    };
    activeCleanup = cleanup;

    const $ = <T extends HTMLElement>(selector: string) => dashboard.querySelector(selector) as T;
    const effortBtn = $<HTMLButtonElement>('.biometrics-effort-btn');
    const effortMenu = $<HTMLDivElement>('.biometrics-effort-menu');
    const editor = $<HTMLFormElement>('.biometrics-effort-editor');
    const typeBtn = $<HTMLButtonElement>('.biometrics-effort-type-btn');
    const typeMenu = $<HTMLDivElement>('.biometrics-effort-type-menu');
    const startInput = new DateInput($<HTMLInputElement>('.biometrics-effort-start'), {
        onChange: value => {
            if (value === null) return;
            void editEffort({startDate: Math.min(value, nowSeconds())});
        }
    });
    const descriptionInput = $<HTMLInputElement>('.biometrics-effort-description');
    const createBtn = $<HTMLButtonElement>('.biometrics-effort-create');
    const cancelBtn = $<HTMLButtonElement>('.biometrics-effort-cancel');
    const showTitles = $<HTMLInputElement>('.biometrics-show-titles');
    const chartHeight = $<HTMLInputElement>('.biometrics-chart-height');
    const heightValue = $<HTMLOutputElement>('.biometrics-height-value');
    const displayStatus = $<HTMLElement>('.biometrics-display-status');
    let savedTitles = true;
    let savedHeight = CHART_HEIGHT_DEFAULT;

    function applyDisplaySettings() {
        (dashboard as HTMLElement).classList.toggle('hide-chart-titles', !savedTitles);
        (dashboard as HTMLElement).style.setProperty('--biometrics-chart-height', `${savedHeight}px`);
        showTitles.checked = savedTitles;
        chartHeight.value = String(savedHeight);
        heightValue.textContent = `${savedHeight} px`;
    }

    async function saveDisplaySetting(key: 'showTitles' | 'chartHeight', value: boolean | number) {
        const previousTitles = savedTitles, previousHeight = savedHeight;
        if (key === 'showTitles' && typeof value === 'boolean') savedTitles = value;
        else if (key === 'chartHeight' && validChartHeight(value)) savedHeight = value;
        else return;
        applyDisplaySettings();
        showTitles.disabled = chartHeight.disabled = true;
        displayStatus.textContent = '';
        try {
            if (!await window.api.updateSetting('biometrics', key, value)) throw new Error('Save failed');
        } catch (error) {
            console.error('Could not save chart display setting:', error);
            savedTitles = previousTitles;
            savedHeight = previousHeight;
            if (!disposed) {
                applyDisplaySettings();
                displayStatus.textContent = 'Could not save chart settings.';
            }
        } finally {
            if (!disposed) showTitles.disabled = chartHeight.disabled = false;
        }
    }

    showTitles.addEventListener('change', () => void saveDisplaySetting('showTitles', showTitles.checked), {signal: controller.signal});
    chartHeight.addEventListener('input', () => { heightValue.textContent = `${chartHeight.value} px`; }, {signal: controller.signal});
    chartHeight.addEventListener('change', () => void saveDisplaySetting('chartHeight', Number(chartHeight.value)), {signal: controller.signal});

    const effortDropdown = new Dropdown(effortBtn, effortMenu);
    const typeDropdown = new Dropdown(typeBtn, typeMenu);
    cleanupActions.push(() => effortDropdown.dispose(), () => typeDropdown.dispose());

    let points: LineChartPoint[] = [];
    let measurements: BiometricMeasurement[] = [];
    let nutrition: BiometricNutrition[] = [];
    let bloodPressure: BiometricBloodPressure[] = [];
    let heartRate: BiometricHeartRate[] = [];
    let sleep: RangeBarSeries[] = sleepSeries([]);
    let mergedSleep: RangeBarSeries[] = mergedSleepSeries([]);
    let sleepRecords: BiometricSleep[] = [];
    let sleepLoaded = false;
    let heartRateLoaded = false;
    let weightLoaded = false, nutritionLoaded = false;
    let weightFailed = false, nutritionFailed = false;
    let profileHeight: number | undefined;
    let settingsLoaded = false, settingsFailed = false;
    let currentRange: [number, number] | null = null;
    let efforts: BiometricEffort[] = []; // sorted by start date
    let effortTypes: EffortType[] = [];
    let view: View = {kind: 'period', period: 'L'};
    /** Non-null while the editor is creating a new effort. */
    let draft: EffortDraft | null = null;
    const typeOf = (key: number) => effortTypes.find(t => t.key === key);
    const selectedEffort = () => view.kind === 'effort' ? efforts.find(e => e.effortId === (view as {effortId: number}).effortId) ?? null : null;
    const effortLabel = (e: BiometricEffort) => [formatDate(e.startDate), typeOf(e.typeKey)?.text, e.description].filter(Boolean).join(' · ');

    const chart = new LineChart($('.biometrics-chart'), {
        timingLabel: 'weight',
        yAxisWidth: CHART_Y_AXIS_WIDTH,
        series: [points],
        yMinimumRange: 0,
        yMaximumRange: 700,
        yDecimalPlaces: 1,
        yMinimumUnitInterval: 1,
        yAxisPadding: true,
        showPoints: false,
        showPointsBelow: 14,
        showLegend: true,
        onRender: renderEffortMarkers
    });
    cleanupActions.push(() => chart.destroy());
    const nutritionChart = new BarChart($('.biometrics-nutrition-chart'), {
        timingLabel: 'nutrition',
        yAxisWidth: CHART_Y_AXIS_WIDTH,
        yMinimumRange: 0,
        yTickInterval: 500,
        yDecimalPlaces: 0,
        yAxisPadding: true,
        showLegend: true
    });
    cleanupActions.push(() => nutritionChart.destroy());
    const sleepChart = new RangeBarChart($('.biometrics-sleep-chart'), {
        timingLabel: 'sleep',
        yAxisWidth: CHART_Y_AXIS_WIDTH,
        yDomain: [0, 24],
        yMinimumRange: 0,
        yMaximumRange: 24,
        yTickInterval: 3,
        yAxisInverted: true,
        formatYTick: formatSleepHour,
        showLegend: true,
        showLegendWhenEmpty: true
    });
    cleanupActions.push(() => sleepChart.destroy());
    const pressureChart = new DumbbellChart($('.biometrics-blood-pressure-chart'), {
        timingLabel: 'blood pressure',
        yAxisWidth: CHART_Y_AXIS_WIDTH,
        yMinimumUnitInterval: 5,
        yDecimalPlaces: 0,
        yAxisPadding: true,
        showLegend: true,
        tooltipUnit: 'mmHg',
        firstValueLabel: 'Systolic',
        secondValueLabel: 'Diastolic'
    });
    cleanupActions.push(() => pressureChart.destroy());
    const awakeHeartRateChart = new LineChart($('.biometrics-awake-heart-rate-chart'), {
        timingLabel: 'awake heart rate',
        yAxisWidth: CHART_Y_AXIS_WIDTH,
        yMinimumUnitInterval: 10,
        yDecimalPlaces: 0,
        yAxisPadding: true,
        showPoints: false,
        showLegend: true,
        horizontalGuides: [
            {value: 60, color: 'var(--chart-pressure-healthy-color)'},
            {value: 80, color: 'var(--chart-pressure-elevated-color)'},
            {value: 100, color: 'var(--chart-pressure-hypertension-2-color)'}
        ],
        tooltipUnit: 'bpm'
    });
    const asleepHeartRateChart = new LineChart($('.biometrics-asleep-heart-rate-chart'), {
        timingLabel: 'asleep heart rate',
        yAxisWidth: CHART_Y_AXIS_WIDTH,
        yMinimumUnitInterval: 10,
        yDecimalPlaces: 0,
        yAxisPadding: true,
        showPoints: false,
        showLegend: true,
        horizontalGuides: [
            {value: 40, color: 'var(--chart-pressure-healthy-color)'},
            {value: 60, color: 'var(--chart-pressure-elevated-color)'}
        ],
        tooltipUnit: 'bpm'
    });
    cleanupActions.push(() => awakeHeartRateChart.destroy(), () => asleepHeartRateChart.destroy());
    const measurementCharts: Array<{key: MeasurementKey; chart: LineChart}> = [];
    let measurementInput: MeasurementInput | null = null;
    if (page === 'measurements') {
        measurementInput = new MeasurementInput(dashboard, () => measurements, row => {
            measurements = [...measurements.filter(item => item.DATE !== row.DATE), row].sort((a, b) => a.DATE - b.DATE);
            render();
            refreshQueue.mark('measurements');
        });
        const input = measurementInput;
        cleanupActions.push(() => input.destroy());
        const grid = document.createElement('div');
        grid.className = 'measurements-grid';
        dashboard.appendChild(grid);
        for (const [key, label] of MEASUREMENTS) {
            const card = document.createElement('section');
            card.className = 'biometrics-chart-card';
            const title = document.createElement('h2');
            title.className = 'biometrics-chart-title';
            title.textContent = label;
            const container = document.createElement('div');
            card.append(title, container);
            grid.appendChild(card);
            const measurementChart = new LineChart(container, {
                timingLabel: `measurement ${label}`,
                yAxisWidth: CHART_Y_AXIS_WIDTH, yMinimumUnitInterval: 1,
                yDecimalPlaces: 1, yAxisPadding: true, showPoints: true, tooltipUnit: 'cm',
                yMinimumDefault: 0, yMaximumDefault: 50, xDefaultRange: 28 * DAY
            });
            measurementCharts.push({key, chart: measurementChart});
            cleanupActions.push(() => measurementChart.destroy());
        }
    }

    const chartStatuses = new Map<BiometricDataKind, HTMLElement[]>();
    const addStatus = (kind: BiometricDataKind, container: HTMLElement) => {
        const status = document.createElement('div');
        status.className = 'biometrics-chart-status';
        status.setAttribute('role', 'status');
        status.textContent = 'Loading…';
        container.appendChild(status);
        chartStatuses.set(kind, [...chartStatuses.get(kind) ?? [], status]);
    };
    addStatus('weight', $('.biometrics-chart'));
    addStatus('nutrition', $('.biometrics-nutrition-chart'));
    addStatus('sleep', $('.biometrics-sleep-chart'));
    addStatus('bloodPressure', $('.biometrics-blood-pressure-chart'));
    addStatus('heartRate', $('.biometrics-awake-heart-rate-chart'));
    addStatus('heartRate', $('.biometrics-asleep-heart-rate-chart'));
    for (const {chart: measurementChart} of measurementCharts) {
        addStatus('measurements', measurementChart.element.parentElement!);
    }
    const setStatus = (kind: BiometricDataKind, message: string) => {
        chartStatuses.get(kind)?.forEach(status => { status.textContent = message; status.hidden = !message; });
    };
    const timed = <T>(label: string, action: () => T): T => {
        const started = performance.now();
        try { return action(); }
        finally { console.log(`[biometrics timing] ${label}: ${(performance.now() - started).toFixed(1)} ms`); }
    };
    const timedQuery = async <T>(label: string, action: () => Promise<T>): Promise<T> => {
        const started = performance.now();
        try { return await action(); }
        finally { console.log(`[biometrics timing] ${label} query/IPC: ${(performance.now() - started).toFixed(1)} ms`); }
    };

    const effortLabels = document.createElement('div');
    effortLabels.className = 'biometrics-effort-labels';
    chart.element.appendChild(effortLabels);

    const periods = new SegmentedControl<Period>($('.biometrics-periods'), {
        label: 'Date range',
        value: 'L',
        options: [
            {value: 'L', label: 'L', title: 'Life Time'},
            {value: '12M', label: '12M', title: 'Past Year'},
            {value: '6M', label: '6M', title: 'Past 6 Months'},
            {value: '3M', label: '3M', title: 'Past 3 Months'}
        ],
        onChange: period => {
            view = {kind: 'period', period};
            render();
        }
    });

    const earliestData = () => {
        const earliestSleep = sleep.reduce((earliest, series) =>
            series.points.reduce((value, point) => Math.min(value, point.x), earliest), Infinity);
        return Math.min(points[0]?.x ?? Infinity, bloodPressure[0]?.date ?? Infinity, heartRate[0]?.date ?? Infinity,
            nutrition.length ? nutritionLocalDate(nutrition[0].date) : Infinity, earliestSleep,
            measurements.find(row => MEASUREMENTS.some(([key]) => typeof row[key] === 'number' && Number.isFinite(row[key])))?.DATE ?? Infinity);
    };

    /** Visible date range: a time range option, or an effort's start until the next effort's start (or today). */
    function range(): [number, number] {
        const now = nowSeconds();
        const effort = selectedEffort();
        if (effort) {
            const next = efforts[efforts.indexOf(effort) + 1];
            const end = next ? next.startDate : now;
            return clampRange(effort.startDate, Math.max(end, effort.startDate), 'start');
        }
        const period = view.kind === 'period' ? view.period : 'L';
        if (period === 'L') {
            const earliest = earliestData();
            return clampRange(Number.isFinite(earliest) ? Math.min(earliest, now) : now - 28 * DAY, now);
        }
        return clampRange(now - PERIOD_DAYS[period] * DAY, now);
    }

    function selectEffort(effort: BiometricEffort) {
        effortDropdown.close();
        view = {kind: 'effort', effortId: effort.effortId};
        draft = null;
        render();
    }

    /** Descriptions and pointers for effort starts in range (time range views only). */
    function renderEffortMarkers(c: LineChart) {
        c.overlay.replaceChildren();
        effortLabels.replaceChildren();
        const otherCharts = [nutritionChart, sleepChart, pressureChart, awakeHeartRateChart, asleepHeartRateChart];
        otherCharts.forEach(other => other.overlay.querySelectorAll('.biometrics-effort-indicator').forEach(node => node.remove()));
        if (!currentRange || view.kind !== 'period') {
            return;
        }
        const [start, end] = currentRange;
        const width = c.overlay.getBoundingClientRect().width;
        if (width <= 0) return;
        const visibleEfforts = efforts
            .filter(e => e.startDate >= start && e.startDate <= end)
            .map(e => ({effort: e, x: Math.max(0, Math.min(width, (e.startDate - start) / (end - start) * width))}))
            .sort((a, b) => a.x - b.x || a.effort.startDate - b.effort.startDate || a.effort.effortId - b.effort.effortId);
        const labels = visibleEfforts.map(({effort: e, x}) => {
            const type = typeOf(e.typeKey);
            const label = document.createElement('div');
            label.className = `biometrics-effort-marker-label ${typeClass(type)}`;
            label.textContent = e.description || `${type?.text ?? 'Effort'} (${formatDate(e.startDate)})`;
            label.style.left = `${x}px`;
            const selectOnClick = (event: MouseEvent) => {
                if (event.button !== 0) return;
                selectEffort(e);
            };
            const setHovered = (hovered: boolean) => {
                label.classList.toggle('is-hovered', hovered);
                if (hovered) c.hideHover();
            };
            label.addEventListener('click', selectOnClick);
            label.addEventListener('mouseenter', () => setHovered(true));
            label.addEventListener('mouseleave', () => setHovered(false));
            effortLabels.appendChild(label);
            const labelWidth = label.getBoundingClientRect().width;
            return {label, effort: e, x, width: labelWidth, left: x - labelWidth / 2};
        });

        for (let index = labels.length - 1; index >= 0; index--) {
            const entry = labels[index];
            const right = index === labels.length - 1 ? width : labels[index + 1].left - EFFORT_LABEL_GAP;
            entry.left = Math.min(entry.left, right - entry.width);
        }

        labels.forEach((entry, index) => {
            const previous = labels[index - 1];
            entry.left = Math.max(entry.left, previous ? previous.left + previous.width + EFFORT_LABEL_GAP : EFFORT_LABEL_LEFT_INSET);
            entry.label.style.left = `${entry.left}px`;
            const pointerX = Math.max(5, Math.min(entry.width - 5, entry.x - entry.left));
            entry.label.style.setProperty('--effort-pointer-x', `${pointerX}px`);
            otherCharts.forEach(other => {
                const indicator = document.createElement('div');
                indicator.className = `biometrics-effort-indicator ${typeClass(typeOf(entry.effort.typeKey))}`;
                indicator.style.left = `${entry.left}px`;
                indicator.style.width = `${entry.width}px`;
                indicator.style.setProperty('--effort-pointer-x', `${pointerX}px`);
                indicator.title = entry.label.textContent ?? '';
                indicator.addEventListener('click', event => {
                    if (event.button === 0) selectEffort(entry.effort);
                });
                other.overlay.appendChild(indicator);
            });
        });
    }

    function renderEffortMenu() {
        const selected = selectedEffort();
        effortBtn.disabled = efforts.length === 0;
        effortBtn.title = efforts.length ? 'Show an effort' : 'No efforts yet — create one with "New Effort"';
        effortBtn.classList.toggle('is-selected', !!selected);
        effortBtn.textContent = selected ? effortLabel(selected) : 'Effort';
        effortMenu.replaceChildren(...[...efforts].reverse().map(e => {
            const item = document.createElement('div');
            item.className = 'interactable-dropdown-item';
            item.append(swatch(typeOf(e.typeKey)), effortLabel(e));
            item.addEventListener('click', () => selectEffort(e));
            return item;
        }));
    }

    function renderTypeMenu(selectedKey: number) {
        const selected = typeOf(selectedKey);
        typeBtn.replaceChildren(swatch(selected), selected?.text ?? 'Type');
        typeMenu.replaceChildren(...effortTypes.map(t => {
            const item = document.createElement('div');
            item.className = 'interactable-dropdown-item';
            item.append(swatch(t), t.text);
            item.addEventListener('click', () => {
                typeDropdown.close();
                void editEffort({typeKey: t.key});
            });
            return item;
        }));
    }

    /** The editor is shown while creating a new effort, or for the effort being viewed. */
    function renderEditor() {
        const effort = selectedEffort();
        const values: EffortDraft | null = draft ?? effort;
        editor.hidden = !values;
        if (!values) return;
        editor.classList.toggle('is-new', !!draft);
        createBtn.hidden = cancelBtn.hidden = !draft;
        startInput.value = values.startDate;
        if (document.activeElement !== descriptionInput) descriptionInput.value = values.description;
        renderTypeMenu(values.typeKey);
    }

    function renderWeight(start: number, end: number) {
        const regression = weightRegression(points, nowSeconds()).regression;
        const left = Math.max(start, regression?.start ?? end);
        const right = Math.min(end, regression?.end ?? start);
        const trend = regression && left < right ? [
            {x: left, y: regressionWeightAt(regression, left)},
            {x: right, y: regressionWeightAt(regression, right)}
        ] : [];
        timed('weight update', () => chart.setData([
            {id: 'weight', label: 'Weight', points: points.filter(p => p.x >= start && p.x <= end)},
            {id: 'weight-trend', label: '28-day trend', className: 'biometrics-weight-trend',
                points: trend, interactive: false, showPoints: false}
        ]));
    }

    function renderNutrition(start: number, end: number) {
        timed('nutrition update', () => nutritionChart.setData(nutritionSeries(nutrition, start, end)));
    }

    function renderComputedValues() {
        const bmi = $<HTMLElement>('.biometrics-bmi-value');
        const bmiDetail = $<HTMLElement>('.biometrics-bmi-detail');
        if (weightFailed || settingsFailed) {
            bmi.textContent = 'Could not load data.';
            bmiDetail.textContent = '';
        } else if (!weightLoaded || !settingsLoaded) {
            bmi.textContent = 'Loading…';
            bmiDetail.textContent = '';
        } else {
            const result = currentBmi(points, profileHeight, nowSeconds());
            bmi.textContent = result ? result.value.toFixed(1) : 'Insufficient data';
            bmiDetail.textContent = result ? `Weight recorded ${formatDate(result.date)} · Height ${profileHeight} cm` :
                'A valid height in Settings and a weight reading are required.';
        }
        const change = $<HTMLElement>('.biometrics-weight-change-value');
        const changeDetail = $<HTMLElement>('.biometrics-weight-change-detail');
        if (weightFailed) {
            change.textContent = 'Could not load data.';
            changeDetail.textContent = '';
        } else if (!weightLoaded) {
            change.textContent = 'Loading…';
            changeDetail.textContent = '';
        } else {
            const {regression, count} = weightRegression(points, nowSeconds());
            const rate = regression ? regression.slopePerDay * 7 : null;
            const rounded = rate === null ? null : Math.round(rate * 100) / 100;
            change.textContent = rounded === null ? 'Insufficient data' :
                `${rounded > 0 ? '+' : ''}${(Object.is(rounded, -0) ? 0 : rounded).toFixed(2)} kg/week`;
            changeDetail.textContent = `Last 28 days · ${count} weight readings`;
        }
        const value = $<HTMLElement>('.biometrics-tdee-value');
        const detail = $<HTMLElement>('.biometrics-tdee-detail');
        if (weightFailed || nutritionFailed) {
            value.textContent = 'Could not load data.';
            detail.textContent = '';
        } else if (!weightLoaded || !nutritionLoaded) {
            value.textContent = 'Loading…';
            detail.textContent = '';
        } else {
            const estimate = calculateTdee(points, nutrition, nowSeconds());
            value.textContent = estimate.kcalPerDay === null ? 'Insufficient data' : `${Math.round(estimate.kcalPerDay)} kcal/day`;
            detail.textContent = `Last 28 days · ${estimate.intakeDays}/28 intake days · ${estimate.weightReadings} weight readings`;
        }
    }

    function renderSleep(start: number, end: number) {
        const startDate = new Date(start * 1000);
        startDate.setHours(0, 0, 0, 0);
        const endDate = new Date(end * 1000);
        endDate.setHours(0, 0, 0, 0);
        const firstDay = startDate.getTime() / 1000, lastDay = endDate.getTime() / 1000;
        const visibleSleep = timed('sleep filter and map', () => sleepSeriesForRange(sleep, mergedSleep, start, end).map(series => ({...series,
            points: series.points.filter(point => point.x >= firstDay && point.x <= lastDay)
                .map(point => ({...point, x: Math.max(start, Math.min(end, point.x))}))
        })));
        timed('sleep setRanges', () => sleepChart.setRanges(visibleSleep));
    }

    function renderBloodPressure(start: number, end: number) {
        timed('blood pressure update', () => pressureChart.setData(bloodPressureSeries(bloodPressure, start, end)));
    }

    function renderHeartRate(start: number, end: number) {
        if (!sleepLoaded || !heartRateLoaded) return;
        const series = timed('heart rate classify and aggregate', () => heartRateSeries(heartRate, sleepRecords, start, end));
        timed('heart rate setData', () => {
            awakeHeartRateChart.setData(series.awake);
            asleepHeartRateChart.setData(series.asleep);
        });
        setStatus('heartRate', '');
    }

    function renderMeasurements(start: number, end: number, updateDomain = false) {
        if (measurementCharts.length) timed('measurements update', () => {
            for (const {key, chart: measurementChart} of measurementCharts) {
                if (updateDomain) measurementChart.setXDomain([start, end]);
                measurementChart.setData(measurements.flatMap(row => {
                    const value = row[key];
                    return value !== null && Number.isFinite(value) && row.DATE >= start && row.DATE <= end
                        ? [{x: row.DATE, y: value}] : [];
                }));
            }
        });
    }

    function render() {
        if (disposed) return;
        if (view.kind === 'effort' && !selectedEffort()) view = {kind: 'period', period: 'L'};
        periods.setValue(view.kind === 'period' ? view.period : null);
        renderEffortMenu();
        renderEditor();
        const [start, end] = currentRange = range();
        chart.setXDomain([start, end]);
        nutritionChart.setXDomain([start, end]);
        sleepChart.setXDomain([start, end]);
        pressureChart.setXDomain([start, end]);
        awakeHeartRateChart.setXDomain([start, end]);
        asleepHeartRateChart.setXDomain([start, end]);
        renderWeight(start, end);
        renderNutrition(start, end);
        renderSleep(start, end);
        renderBloodPressure(start, end);
        renderHeartRate(start, end);
        renderMeasurements(start, end, true);
    }

    async function reloadEfforts() {
        const loadedEfforts = await window.api.getBiometricEfforts();
        if (disposed) return;
        efforts = loadedEfforts;
        render();
    }

    /** Applies a change to the draft, or saves it to the effort being viewed. */
    async function editEffort(update: Partial<EffortDraft>) {
        if (draft) {
            draft = {...draft, ...update};
            renderEditor();
            return;
        }
        const effort = selectedEffort();
        if (!effort) return;
        const updated = await window.api.updateBiometricEffort(effort.effortId, update);
        if (!disposed && updated) await reloadEfforts();
    }

    $('.biometrics-new-effort-btn').addEventListener('click', () => {
        draft = {startDate: todayTimestamp(), typeKey: effortTypes[0]?.key ?? 1, description: ''};
        descriptionInput.value = '';
        renderEditor();
        startInput.focus();
    }, {signal: controller.signal});

    descriptionInput.addEventListener('change', () => {
        void editEffort({description: descriptionInput.value.trim()});
    }, {signal: controller.signal});

    cancelBtn.addEventListener('click', () => {
        draft = null;
        renderEditor();
    }, {signal: controller.signal});

    editor.addEventListener('submit', async e => {
        e.preventDefault();
        if (!draft) return;
        const {startDate, typeKey, description} = {...draft, description: descriptionInput.value.trim()};
        if (!await window.api.createBiometricEffort(startDate, typeKey, description)) return;
        if (disposed) return;
        draft = null;
        await reloadEfforts();
    }, {signal: controller.signal});

    const refreshQueue = createRefreshQueue<BiometricDataKind>(async (kind, isCurrent) => {
      try {
        let before: number;
        if (kind === 'weight') {
            const rows = await timedQuery(kind, () => window.api.getBiometricWeight());
            if (!isCurrent()) return;
            before = earliestData();
            points = rows.map(row => ({x: row.date, y: row.weight})).sort((a, b) => a.x - b.x);
            weightLoaded = true;
            weightFailed = false;
        } else if (kind === 'nutrition') {
            const rows = await timedQuery(kind, () => window.api.getBiometricNutrition());
            if (!isCurrent()) return;
            before = earliestData();
            nutrition = rows;
            nutritionLoaded = true;
            nutritionFailed = false;
        } else if (kind === 'bloodPressure') {
            const rows = await timedQuery(kind, () => window.api.getBiometricBloodPressure());
            if (!isCurrent()) return;
            before = earliestData();
            bloodPressure = rows;
        } else if (kind === 'measurements') {
            const rows = await timedQuery(kind, () => window.api.getBiometricMeasurements());
            if (!isCurrent()) return;
            before = earliestData();
            measurements = rows;
            measurementInput?.enable();
        } else if (kind === 'heartRate') {
            const rows = await timedQuery(kind, () => window.api.getBiometricHeartRate());
            if (!isCurrent()) return;
            before = earliestData();
            heartRate = rows;
            heartRateLoaded = true;
        } else {
            const rows = await timedQuery(kind, () => window.api.getBiometricSleep());
            if (!isCurrent()) return;
            before = earliestData();
            sleepRecords = rows;
            sleep = timed('sleep preparation', () => sleepSeries(rows));
            mergedSleep = timed('sleep merge preparation', () => mergedSleepSeries(rows));
            sleepLoaded = true;
        }
        if (kind !== 'heartRate') setStatus(kind, '');
        if (kind === 'weight' || kind === 'nutrition') renderComputedValues();
        if (!currentRange) return;
        // Lifetime's shared x domain changes if the earliest record changes; keep all axes aligned.
        const lifetimeChanged = view.kind === 'period' && view.period === 'L' &&
            before !== earliestData() && range()[0] !== currentRange[0];
        const effort = selectedEffort();
        const endMoves = !effort || !efforts[efforts.indexOf(effort) + 1];
        const newReadingAfterEnd = endMoves && (kind === 'weight'
             ? points.some(point => point.x > currentRange![1] && point.x <= nowSeconds())
             : kind === 'bloodPressure' ? bloodPressure.some(reading => reading.date > currentRange![1] && reading.date <= nowSeconds())
             : kind === 'measurements' ? measurements.some(reading => reading.DATE > currentRange![1] && reading.DATE <= nowSeconds())
             : kind === 'heartRate' && heartRate.some(reading => reading.date > currentRange![1] && reading.date <= nowSeconds()));
        if (lifetimeChanged || newReadingAfterEnd) {
            render();
        } else {
            const [start, end] = currentRange;
            if (kind === 'weight') renderWeight(start, end);
            else if (kind === 'nutrition') renderNutrition(start, end);
            else if (kind === 'bloodPressure') renderBloodPressure(start, end);
            else if (kind === 'heartRate') renderHeartRate(start, end);
            else if (kind === 'measurements') renderMeasurements(start, end);
            else {
                renderSleep(start, end);
                renderHeartRate(start, end);
            }
        }
      } catch (error) {
        if (isCurrent()) {
            setStatus(kind, 'Could not load data.');
            if (kind === 'weight') weightFailed = true;
            if (kind === 'nutrition') nutritionFailed = true;
            if (kind === 'weight' || kind === 'nutrition') renderComputedValues();
            if (kind === 'sleep' && !sleepLoaded) setStatus('heartRate', 'Could not load sleep data.');
        }
        throw error;
      }
    });
    const unsubscribe = window.api.onBiometricDataChanged(kind => { void refreshQueue.mark(kind); });
    cleanupActions.push(() => { unsubscribe(); refreshQueue.dispose(); });
    render();
    refreshQueue.start();
    const kinds: BiometricDataKind[] = ['weight', 'nutrition', 'sleep', 'bloodPressure', 'heartRate', 'measurements'];
    const loads = kinds.map(kind => refreshQueue.mark(kind));
    const settingsLoad = timedQuery('settings', () => window.api.getSettings()).then(settings => {
        if (disposed) return;
        settingsLoaded = true;
        profileHeight = settings.biometrics?.height;
        savedTitles = settings.biometrics?.showTitles !== false;
        const height = settings.biometrics?.chartHeight;
        savedHeight = validChartHeight(height) ? height : CHART_HEIGHT_DEFAULT;
        applyDisplaySettings();
        showTitles.disabled = chartHeight.disabled = false;
        renderComputedValues();
    }).catch(error => {
        if (!disposed) {
            settingsFailed = true;
            renderComputedValues();
            console.error('Could not load biometric settings:', error);
            displayStatus.textContent = 'Could not load chart settings.';
        }
    });
    const metadata = Promise.all([
        timedQuery('efforts', () => window.api.getBiometricEfforts()),
        timedQuery('effort types', () => window.api.getEffortTypes())
    ]).then(([effortRows, typeRows]) => {
        if (disposed) return;
        efforts = effortRows;
        effortTypes = typeRows;
        render();
    }).catch(error => {
        if (!disposed) {
            console.error('Could not load biometric efforts:', error);
            displayStatus.textContent = 'Could not load efforts.';
        }
    });
    await Promise.all([...loads, metadata, settingsLoad]);
}

export function cleanupBiometrics(): void {
    activeCleanup?.();
}
