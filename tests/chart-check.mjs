import assert from 'node:assert/strict';

class Element {
    constructor(tag) {
        this.tag = tag;
        this.children = [];
        this.attributes = {};
        this.style = {values: {}, setProperty(key, value) { this.values[key] = value; }};
        this.classList = {add() {}, toggle() {}};
    }
    setAttribute(key, value) { this.attributes[key] = String(value); }
    append(...children) { this.children.push(...children); }
    appendChild(child) { this.children.push(child); return child; }
    replaceChildren(...children) { this.children = children; }
    addEventListener() {}
    remove() {}
}
globalThis.document = {
    createElement: tag => new Element(tag),
    createElementNS: (_, tag) => new Element(tag),
    createDocumentFragment: () => new Element('fragment'),
};
let resize;
globalThis.ResizeObserver = class {
    constructor(callback) { resize = callback; }
    observe() {}
    disconnect() {}
};
const {BarChart} = await import('../dist/src/renderer/components/bar-chart/bar-chart.js');
const {LineChart} = await import('../dist/src/renderer/components/line-chart/line-chart.js');
const {RangeBarChart} = await import('../dist/src/renderer/components/range-bar-chart/range-bar-chart.js');
const {DumbbellChart} = await import('../dist/src/renderer/components/dumbbell-chart/dumbbell-chart.js');
const {yTicks, dateTicks} = await import('../dist/src/renderer/components/chart/ticks.js');
const {nutritionSeries} = await import('../dist/src/renderer/features/biometrics/nutrition.js');
const {formatDate} = await import('../dist/src/shared/date.js');
const {sleepSeries, mergedSleepSeries, sleepSeriesForRange, formatSleepHour} =
    await import('../dist/src/renderer/features/biometrics/sleep.js');
const originalLog = console.log;
const timingLogs = [];
console.log = (...args) => timingLogs.push(args.join(' '));
try {
    const timed = new LineChart(new Element('container'), {timingLabel: 'test', onRender: () => {}});
    timed.setData([{x: 1000000, y: 987654321}]);
    resize([{contentRect: {width: 700, height: 300}}]);
    timed.setXDomain([1000000, 2000000]);
} finally {
    console.log = originalLog;
}
for (const operation of ['setData sort and legend', 'render (setData)', 'render (resize)',
    'render (setXDomain)', 'draw axes', 'draw series', 'render callback']) {
    assert.ok(timingLogs.some(message => message.includes(operation) && message.includes('1 points')),
        `missing chart timing for ${operation}`);
}
assert.ok(timingLogs.every(message => !message.includes('1000000') && !message.includes('987654321')),
    'timing logs must not include data values');
assert.deepEqual(yTicks(0, 10, 1), [0, 2, 4, 6, 8, 10]);
assert.ok(yTicks(13, 187, 5).length - 1 <= 8);
assert.equal(yTicks(0, 5000, 500, undefined, undefined, true).length - 1, 10);
const bar = new BarChart(new Element('container'));
bar.setData([
    {id: 'a', points: [{x: 1000000, y: 3}, {x: 2000000, y: -2}]},
    {id: 'b', points: [{x: 1000000, y: 4}, {x: 2000000, y: -5}]},
]);
resize([{contentRect: {width: 700, height: 300}}]);
const groups = bar.seriesLayer.children;
const positive1 = groups[0].children[0].attributes;
const positive2 = groups[1].children[0].attributes;
const negative1 = groups[0].children[1].attributes;
const negative2 = groups[1].children[1].attributes;
assert.equal(positive1.x, positive2.x);
assert.equal(positive1.width, positive2.width);
assert.equal(negative1.x, negative2.x);
assert.equal(negative1.width, negative2.width);
assert.equal(+positive2.y + +positive2.height, +positive1.y);
assert.equal(+negative1.y + +negative1.height, +negative2.y);
assert.ok(bar.scales.y(7) >= 0 && bar.scales.y(-7) <= 300);
bar.setData([
    {id: 'a', points: [{x: 1000000, y: 3}, {x: 1000000, y: 2}]},
    {id: 'b', points: [{x: 1000000, y: 4}]}
]);
assert.ok(bar.scales.y(9) >= 0);
const duplicateBars = bar.seriesLayer.children;
assert.equal(duplicateBars[0].children.length, 2);
assert.equal(+duplicateBars[0].children[1].attributes.y + +duplicateBars[0].children[1].attributes.height,
    +duplicateBars[0].children[0].attributes.y);
assert.equal(+duplicateBars[1].children[0].attributes.y + +duplicateBars[1].children[0].attributes.height,
    +duplicateBars[0].children[1].attributes.y);
bar.setData([]);
assert.deepEqual(bar.scales.y.domain, [0, 10]);
assert.equal(bar.scales.x.domain[1] - bar.scales.x.domain[0], 28 * 86400);
assert.equal(bar.seriesLayer.children.length, 0);
const line = new LineChart(new Element('container'));
line.setData([{x: 1000000, y: 3}, {x: 2000000, y: 4}]);
resize([{contentRect: {width: 700, height: 300}}]);
assert.equal(line.seriesLayer.children[0].children[0].tag, 'path');
const singleton = new LineChart(new Element('container'), {showPoints: false, tooltipUnit: 'bpm'});
singleton.setData([
    {id: 'awake', label: 'Awake', points: [{x: 1000000, y: 72}]},
    {id: 'asleep', label: 'Asleep', points: [{x: 1100000, y: 61}, {x: 1200000, y: 62}]}
]);
resize([{contentRect: {width: 700, height: 300}}]);
assert.deepEqual(singleton.seriesLayer.children[0].children.map(child => child.tag), ['path', 'circle']);
assert.deepEqual(singleton.seriesLayer.children[1].children.map(child => child.tag), ['path']);
singleton.plot.getBoundingClientRect = () => ({left: 0});
singleton.onPointerMove({clientX: singleton.scales.x(1000000)});
assert.equal(singleton.tooltip.hidden, false);
assert.ok(singleton.tooltip.children[0].children.some(row => row.children[0] === 'Awake: 72.0 bpm'));
singleton.setData([{id: 'awake', points: []}, {id: 'asleep', points: [{x: 1000000, y: 60}]}]);
assert.deepEqual(singleton.seriesLayer.children[0].children.map(child => child.tag), ['path', 'circle']);
singleton.setData([{id: 'awake', points: [{x: 1000000, y: 72}, {x: 1100000, y: 74}]}]);
assert.deepEqual(singleton.seriesLayer.children[0].children.map(child => child.tag), ['path']);
const threshold = new LineChart(new Element('container'), {showPoints: false, showPointsBelow: 14});
const pointList = count => Array.from({length: count}, (_, index) => ({x: 1000000 + index * 1000, y: index}));
threshold.setData(pointList(13));
resize([{contentRect: {width: 700, height: 300}}]);
assert.equal(threshold.seriesLayer.children[0].children.filter(child => child.tag === 'circle').length, 13);
threshold.setData(pointList(14));
assert.equal(threshold.seriesLayer.children[0].children.filter(child => child.tag === 'circle').length, 0);
threshold.setData([{id: 'a', points: pointList(7)}, {id: 'b', points: pointList(7)}]);
assert.ok(threshold.seriesLayer.children.every(group => group.children.filter(child => child.tag === 'circle').length === 0));
threshold.setData(pointList(1));
assert.equal(threshold.seriesLayer.children[0].children.filter(child => child.tag === 'circle').length, 1);
const always = new LineChart(new Element('container'), {showPoints: true, showPointsBelow: 14});
always.setData(pointList(15));
resize([{contentRect: {width: 700, height: 300}}]);
assert.equal(always.seriesLayer.children[0].children.filter(child => child.tag === 'circle').length, 15);
const annotation = new LineChart(new Element('container'), {showPoints: false, showPointsBelow: 14});
annotation.setData([
    {id: 'weight', points: pointList(13)},
    {id: 'trend', points: [{x: 1000000, y: 10}, {x: 1012000, y: 11}], interactive: false, showPoints: false}
]);
resize([{contentRect: {width: 700, height: 300}}]);
assert.equal(annotation.seriesLayer.children[0].children.filter(child => child.tag === 'circle').length, 13);
assert.equal(annotation.seriesLayer.children[1].children.filter(child => child.tag === 'circle').length, 0);
assert.equal(annotation.nearestPoint(1000000).series.id, 'weight');
const intervalStart = new Date(2026, 2, 1, 12).getTime() / 1000;
const intervalEnd = intervalStart + 15 * 86400;
const intervalBar = new BarChart(new Element('container'));
intervalBar.setXDomain([intervalStart, intervalEnd]);
const intervalData = nutritionSeries([
    {date: Date.UTC(2026, 2, 1) / 1000, protein: 1, fat: 1, carbs: 1},
    {date: Date.UTC(2026, 2, 15) / 1000, protein: 2, fat: 2, carbs: 2}
], intervalStart, intervalEnd);
intervalBar.setData(intervalData);
resize([{contentRect: {width: 700, height: 300}}]);
const intervalLabels = intervalBar.xAxis.children;
assert.deepEqual(intervalLabels.map(label => label.children[0]), dateTicks(intervalStart, intervalEnd).map(value => formatDate(value).slice(0, 5)));
const alignedLine = new LineChart(new Element('container'));
alignedLine.setXDomain([intervalStart, intervalEnd]);
resize([{contentRect: {width: 700, height: 300}}]);
assert.deepEqual(intervalLabels.map(label => label.style.values['--lc-pos']),
    alignedLine.xAxis.children.map(label => label.style.values['--lc-pos']));
const barRects = intervalBar.seriesLayer.children[0].children;
assert.equal(barRects.length, 2);
barRects.forEach((rect, index) => {
    const point = intervalData[0].points[index];
    const center = Number(rect.attributes.x) + Number(rect.attributes.width) / 2;
    const fullWidth = intervalBar.scales.x(point.intervalEnd) - intervalBar.scales.x(point.intervalStart);
    assert.ok(Math.abs(center - intervalBar.scales.x(point.x)) < 1e-6, 'bar not centered in its interval');
    assert.ok(Math.abs(Number(rect.attributes.width) - fullWidth * 0.8) < 1e-6, 'incorrect interval width or gap');
    assert.ok(Number(rect.attributes.x) > intervalBar.scales.x(point.intervalStart));
    assert.ok(Number(rect.attributes.x) + Number(rect.attributes.width) < intervalBar.scales.x(point.intervalEnd));
    for (const group of intervalBar.seriesLayer.children) {
        assert.equal(group.children[index].attributes.x, rect.attributes.x);
        assert.equal(group.children[index].attributes.width, rect.attributes.width);
    }
});
const defaultBar = new BarChart(new Element('container'));
assert.equal(defaultBar.getXTicks(intervalStart, intervalEnd)[0].position, intervalStart);
const effortStart = new Date(2026, 11, 14).getTime() / 1000;
const effortEnd = effortStart + 7 * 86400;
assert.deepEqual(dateTicks(effortStart, effortEnd).map(formatDate),
    ['14-12-26', '15-12-26', '16-12-26', '17-12-26', '18-12-26', '19-12-26', '20-12-26', '21-12-26']);
assert.deepEqual(intervalBar.getXTicks(effortStart, effortEnd).map(tick => formatDate(tick.value)),
    dateTicks(effortStart, effortEnd).map(formatDate));
assert.equal(dateTicks(effortStart, effortStart + 14 * 86400).length, 15);
assert.equal(dateTicks(effortStart, effortStart + 14 * 86400 + 1).length, 3);
for (const Type of [LineChart, BarChart, RangeBarChart, DumbbellChart]) {
    const sample = new Type(new Element('container'));
    sample.setData([{x: effortStart, y: 1, yEnd: 2}]);
    resize([{contentRect: {width: 700, height: 300}}]);
    sample.setXDomain([effortStart, effortStart + 181 * 86400]);
    assert.ok(sample.xAxis.children.every(label => /^\d{2}-\d{2}$/.test(label.children[0])));
    sample.setXDomain([effortStart, effortStart + 182 * 86400]);
    assert.ok(sample.xAxis.children.every(label => /^\d{2}-\d{2}-\d{2}$/.test(label.children[0])));
}
assert.equal(intervalBar.getXTicks(effortStart, effortStart + 84 * 86400).length <= 14, true);
const wideBar = new BarChart(new Element('container'));
wideBar.setXDomain([effortStart, effortEnd]);
wideBar.setData([{x: effortStart + 43200, y: 2, intervalStart: effortStart, intervalEnd: effortStart + 86400}]);
resize([{contentRect: {width: 3500, height: 300}}]);
assert.equal(Number(wideBar.seriesLayer.children[0].children[0].attributes.width), 420);
for (const Type of [LineChart, BarChart]) {
    let renders = 0;
    const empty = new Type(new Element('container'), {
        yMinimumDefault: 0, yMaximumDefault: 50, xDefaultRange: 14 * 86400,
        yMinimumRange: 20, yMaximumRange: 30, yAxisPadding: true,
        onRender: () => renders++
    });
    resize([{contentRect: {width: 700, height: 300}}]);
    assert.deepEqual(empty.scales.y.domain, [0, 50]);
    assert.equal(empty.scales.x.domain[1] - empty.scales.x.domain[0], 14 * 86400);
    assert.equal(Number(empty.yAxis.children[0].children[0]), 0);
    assert.equal(Number(empty.yAxis.children.at(-1).children[0]), 50);
    assert.ok(renders > 0);
    empty.setXDomain([1_000_000, 1_000_000 + 91 * 86400]);
    assert.deepEqual(empty.scales.x.domain, [1_000_000, 1_000_000 + 91 * 86400]);
    empty.setData([{x: 2_000_000, y: 25}]);
    assert.notDeepEqual(empty.scales.y.domain, [0, 50]);
    empty.setData([]);
    assert.deepEqual(empty.scales.y.domain, [0, 50]);
    empty.setXDomain(null);
    assert.equal(empty.scales.x.domain[1] - empty.scales.x.domain[0], 14 * 86400);
    const invalid = new Type(new Element('container'), {yMinimumDefault: 10, yMaximumDefault: 0, xDefaultRange: -1});
    resize([{contentRect: {width: 700, height: 300}}]);
    assert.deepEqual(invalid.scales.y.domain, [0, 10]);
    assert.equal(invalid.scales.x.domain[1] - invalid.scales.x.domain[0], 28 * 86400);
}
const guided = new LineChart(new Element('container'), {
    yTickInterval: 10, yAxisPadding: true,
    horizontalGuides: [{value: 60, color: 'green'}, {value: 70, color: 'yellow'},
        {value: 80, color: 'orange'}, {value: 100, color: 'red'}, {value: 75, color: 'blue'},
        {value: 75, color: 'blue'}, {value: 200, color: 'red'}]
});
guided.setData([{x: 1000000, y: 60}, {x: 2000000, y: 100}]);
resize([{contentRect: {width: 700, height: 300}}]);
const guideLines = guided.gridLayer.children.filter(node => node.attributes.class?.includes('lc-horizontal-guide'));
assert.deepEqual(guideLines.map(node => Number(node.attributes['data-value'])).sort((a, b) => a - b), [60, 70, 75, 80, 100]);
assert.deepEqual(guided.yAxis.children.map(label => Number(label.children[0])), [50, 60, 70, 80, 90, 100, 110]);
for (const value of [60, 70, 80, 100]) {
    assert.equal(guided.gridLayer.children.filter(node => +node.attributes.y1 === guided.scales.y(value) &&
        +node.attributes.y2 === guided.scales.y(value)).length, 1);
}
const renders = [];
const observed = new LineChart(new Element('container'), {onRender: chart => renders.push(chart)});
observed.setData([]);
assert.equal(renders.at(-1), observed);
observed.setData([{x: 2, y: 2}, {x: 1, y: 1}]);
resize([{contentRect: {width: 700, height: 300}}]);
assert.deepEqual(observed.series[0].points.map(point => point.x), [1, 2]);
assert.equal(renders.at(-1), observed);
observed.hideHover();
assert.equal(observed.tooltip.hidden, true);
const calories = new BarChart(new Element('container'), {
    yMinimumRange: 0, yTickInterval: 500, yAxisPadding: true
});
calories.setData([{x: 1000000, y: 5800}]);
resize([{contentRect: {width: 700, height: 300}}]);
const labels = calories.yAxis.children.map(label => Number(label.children[0]));
assert.deepEqual(labels, Array.from({length: 14}, (_, index) => index * 500));
assert.equal(calories.scales.y(0), 300);
assert.ok(calories.scales.y(6000) > 0);
const automaticBar = new BarChart(new Element('container'), {yMinimumUnitInterval: 5, yAxisPadding: true});
automaticBar.setData([{x: 1, y: 75}]);
resize([{contentRect: {width: 700, height: 300}}]);
assert.ok(automaticBar.yAxis.children.length - 1 <= 8);
const paddedLine = new LineChart(new Element('container'), {
    yMinimumRange: 0, yTickInterval: 500, yAxisPadding: true
});
paddedLine.setData([{x: 1000000, y: 500}]);
resize([{contentRect: {width: 700, height: 300}}]);
assert.deepEqual(paddedLine.yAxis.children.map(label => Number(label.children[0])), [-500, 0, 500, 1000, 1500]);
const wholeWeight = new LineChart(new Element('container'), {yMinimumUnitInterval: 1, yAxisPadding: true});
wholeWeight.setData([{x: 1, y: 75.1}, {x: 2, y: 75.8}]);
resize([{contentRect: {width: 700, height: 300}}]);
const weightTicks = wholeWeight.yAxis.children.map(label => Number(label.children[0]));
assert.ok(weightTicks.every(Number.isInteger));
assert.equal(weightTicks[1] - weightTicks[0], 1);
const pressure = new LineChart(new Element('container'), {yMinimumUnitInterval: 5, showLegend: true, tooltipUnit: 'mmHg'});
pressure.setData([
    {id: 'systolic', label: 'Systolic', points: [{x: 1000000, y: 250}, {x: 2000000, y: 150}]},
    {id: 'diastolic', label: 'Diastolic', points: [{x: 1000000, y: 70}, {x: 2000000, y: 80}]}
]);
resize([{contentRect: {width: 700, height: 300}}]);
const pressureTicks = pressure.yAxis.children.map(label => Number(label.children[0]));
assert.ok(pressureTicks.length >= 2);
assert.ok((pressureTicks[1] - pressureTicks[0]) % 5 === 0);
assert.equal(pressure.legend.children.length, 2);
const paddedPressure = new DumbbellChart(new Element('container'), {yMinimumUnitInterval: 5, yAxisPadding: true});
paddedPressure.setData([{id: 'p', points: [{x: 1, y: 140, yEnd: 60}]}]);
resize([{contentRect: {width: 700, height: 300}}]);
const paddedPressureTicks = paddedPressure.yAxis.children.map(label => Number(label.children[0]));
assert.ok(paddedPressureTicks.length - 1 <= 8);
assert.equal(paddedPressureTicks[1] - paddedPressureTicks[0], 15);
const flexibleHeart = new LineChart(new Element('container'), {
    yMinimumUnitInterval: 10, yAxisPadding: true,
    horizontalGuides: [{value: 60, color: 'green'}, {value: 80, color: 'yellow'}, {value: 100, color: 'red'}]
});
flexibleHeart.setData([{x: 1, y: 60}, {x: 2, y: 100}]);
resize([{contentRect: {width: 700, height: 300}}]);
let heartTicks = flexibleHeart.yAxis.children.map(label => Number(label.children[0]));
assert.equal(heartTicks[1] - heartTicks[0], 10);
flexibleHeart.setData([{x: 1, y: 50}, {x: 2, y: 150}]);
heartTicks = flexibleHeart.yAxis.children.map(label => Number(label.children[0]));
assert.ok(heartTicks.length - 1 <= 8);
assert.equal(heartTicks[1] - heartTicks[0], 20);
assert.deepEqual(flexibleHeart.gridLayer.children.filter(node => node.attributes.class?.includes('lc-horizontal-guide'))
    .map(node => Number(node.attributes['data-value'])).sort((a, b) => a - b), [60, 80, 100]);
pressure.plot.getBoundingClientRect = () => ({left: 0});
pressure.onPointerMove({clientX: pressure.scales.x(1000000)});
assert.ok(pressure.tooltip.children[0].children.slice(1).every(row => row.children[0].endsWith(' mmHg')));
const range = new RangeBarChart(new Element('container'), {
    yDomain: [0, 24], yMinimumRange: 0, yMaximumRange: 24,
    yTickInterval: 3, yAxisInverted: true, formatYTick: value => `hour ${value}`, showLegend: true
});
range.setRanges([
    {id: 'sleep', label: 'Sleep', points: [{x: 1000000, y: 10, yEnd: 20}]},
    {id: 'naps', label: 'Naps', points: [{x: 1000000, y: 2, yEnd: 3}, {x: 1000000, y: 21, yEnd: 22},
        {x: 1000000, y: 13, yEnd: 13}]}
]);
resize([{contentRect: {width: 700, height: 300}}]);
assert.equal(range.seriesLayer.children[0].children.length, 1);
assert.equal(range.seriesLayer.children[1].children.length, 3);
assert.equal(range.legend.children.length, 2);
assert.equal(+range.seriesLayer.children[1].children[2].attributes.height, 1);
assert.equal(range.yAxis.children[0].children[0], 'hour 0');
assert.equal(range.yAxis.children.at(-1).children[0], 'hour 24');
assert.equal(range.scales.y(0), 0);
assert.equal(range.scales.y(24), 300);
const emptySleep = new RangeBarChart(new Element('container'), {
    yDomain: [0, 24], yMinimumRange: 0, yMaximumRange: 24, yTickInterval: 3,
    yAxisInverted: true, formatYTick: formatSleepHour, showLegend: true, showLegendWhenEmpty: true
});
const shortStart = new Date(2026, 11, 14).getTime() / 1000;
const shortEnd = shortStart + 7 * 86400;
emptySleep.setXDomain([shortStart, shortEnd]);
emptySleep.setRanges(sleepSeries([]));
resize([{contentRect: {width: 700, height: 300}}]);
assert.deepEqual(emptySleep.scales.x.domain, [shortStart, shortEnd]);
assert.deepEqual(emptySleep.scales.y.domain, [0, 24]);
assert.deepEqual(emptySleep.yAxis.children.map(label => label.children[0]),
    ['12 PM', '3 PM', '6 PM', '9 PM', '12 AM', '3 AM', '6 AM', '9 AM', '12 PM']);
assert.deepEqual(emptySleep.xAxis.children.map(label => label.children[0]),
    ['14-12', '15-12', '16-12', '17-12', '18-12', '19-12', '20-12', '21-12']);
assert.equal(emptySleep.legend.hidden, false);
assert.deepEqual(emptySleep.legend.children.map(item => item.children[1]),
    ['Light', 'Deep', 'REM', 'Manual', 'Time in Bed']);
assert.equal(emptySleep.seriesLayer.children.length, 0);
emptySleep.setRanges([{id: 'light', label: 'Light', points: [{x: shortStart, y: 10, yEnd: 11}]}]);
assert.equal(emptySleep.seriesLayer.children.length, 1);
emptySleep.setRanges(sleepSeriesForRange(sleepSeries([]), mergedSleepSeries([]), shortStart, shortStart + 365 * 86400));
assert.deepEqual(emptySleep.legend.children.map(item => item.children[1]), ['Sleep']);
assert.deepEqual(emptySleep.scales.y.domain, [0, 24]);
const defaultRange = new RangeBarChart(new Element('container'), {yDomain: [0, 24], showLegend: true});
defaultRange.setRanges([{id: 'empty', label: 'Empty', points: []}]);
resize([{contentRect: {width: 700, height: 300}}]);
assert.equal(defaultRange.legend.hidden, true);
const noFixedRange = new RangeBarChart(new Element('container'));
noFixedRange.setRanges([]);
resize([{contentRect: {width: 700, height: 300}}]);
assert.equal(noFixedRange.scales, null);
const dumbbell = new DumbbellChart(new Element('container'), {
    yMinimumUnitInterval: 5, showLegend: true, tooltipUnit: 'mmHg',
    firstValueLabel: 'Systolic', secondValueLabel: 'Diastolic'
});
dumbbell.setData([
    {id: 'healthy', label: 'Healthy', points: [{x: 1000000, y: 110, yEnd: 70}, {x: 2000000, y: 115, yEnd: 75}]},
    {id: 'crisis', label: 'Crisis', points: [{x: 3000000, y: 190, yEnd: 125}]}
]);
resize([{contentRect: {width: 700, height: 300}}]);
const dumbbellGroup = dumbbell.seriesLayer.children[0];
assert.deepEqual(dumbbellGroup.children.map(child => child.tag), ['line', 'circle', 'circle', 'line', 'circle', 'circle']);
assert.equal(dumbbellGroup.children[0].attributes.x1, dumbbellGroup.children[0].attributes.x2);
assert.equal(dumbbell.legend.children.length, 2);
assert.ok(dumbbell.scales.y(70) <= 300 && dumbbell.scales.y(190) >= 0);
const dumbbellTicks = dumbbell.yAxis.children.map(label => Number(label.children[0]));
assert.equal((dumbbellTicks[1] - dumbbellTicks[0]) % 5, 0);
dumbbell.plot.getBoundingClientRect = () => ({left: 0});
dumbbell.onPointerMove({clientX: dumbbell.scales.x(1000000)});
const tooltipRows = dumbbell.tooltip.children[0].children.map(row => row.children[0]);
assert.deepEqual(tooltipRows.slice(1), ['Systolic: 110.0 mmHg', 'Diastolic: 70.0 mmHg', 'Healthy']);
dumbbell.hideHover();
assert.equal(dumbbell.tooltip.hidden, true);
const large = new LineChart(new Element('container'), {showPoints: false});
large.setData(Array.from({length: 150000}, (_, index) => ({x: index * 100, y: index % 10})));
resize([{contentRect: {width: 700, height: 300}}]);
assert.ok(large.scales);
console.log('Chart checks passed');
