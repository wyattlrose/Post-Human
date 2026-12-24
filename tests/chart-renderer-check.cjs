const {app, BrowserWindow} = require('electron');
const path = require('node:path');

app.whenReady().then(async () => {
    const win = new BrowserWindow({
        show: false,
        width: 900,
        height: 800,
        webPreferences: {backgroundThrottling: false}
    });
    try {
        await win.loadFile(path.join(process.cwd(), 'src/renderer/index.html'));
        await win.webContents.executeJavaScript(`(async () => {
            const assert = (value, message) => { if (!value) throw new Error(message); };
            const {LineChart} = await import('../../dist/src/renderer/components/line-chart/line-chart.js');
            const {BarChart} = await import('../../dist/src/renderer/components/bar-chart/bar-chart.js');
            const {RangeBarChart} = await import('../../dist/src/renderer/components/range-bar-chart/range-bar-chart.js');
            const {DumbbellChart} = await import('../../dist/src/renderer/components/dumbbell-chart/dumbbell-chart.js');
            const legacyTicks = await import('../../dist/src/renderer/components/line-chart/ticks.js');
            const sharedTicks = await import('../../dist/src/renderer/components/chart/ticks.js');
            assert(legacyTicks.dateTicks === sharedTicks.dateTicks, 'legacy tick export changed');
            const create = (Type, options) => {
                const container = document.createElement('div');
                container.style.width = '640px';
                container.style.flex = '0 0 640px';
                document.body.appendChild(container);
                const chart = new Type(container, options);
                chart.element.style.setProperty('--lc-legend-width', '180px');
                return {container, chart};
            };
            const line = create(LineChart, {horizontalGuides: [{value: 10, color: 'rgb(17, 237, 127)'}]});
            const {formatSleepHour} = await import('../../dist/src/renderer/features/biometrics/sleep.js');
            const bar = create(BarChart, {showLegend: true, yAxisWidth: 56});
            const range = create(RangeBarChart, {yDomain: [0, 24], yTickInterval: 3, yAxisWidth: 56, formatYTick: formatSleepHour, showLegend: true});
            const weight = create(LineChart, {showLegend: true, yAxisWidth: 56, showPoints: false});
            const heart = create(LineChart, {showLegend: true, showPoints: false, tooltipUnit: 'bpm'});
            weight.container.className = 'biometrics-chart';
            const effortLabels = document.createElement('div');
            effortLabels.className = 'biometrics-effort-labels';
            weight.chart.element.appendChild(effortLabels);
            const dumbbell = create(DumbbellChart, {showLegend: true, yAxisWidth: 56, tooltipUnit: 'mmHg',
                firstValueLabel: 'Systolic', secondValueLabel: 'Diastolic'});
            const dashboard = document.querySelector('#tpl-biometrics-dashboard').content.firstElementChild.cloneNode(true);
            dashboard.style.flex = '0 0 640px';
            document.body.appendChild(dashboard);
            const dashboardCharts = [
                new LineChart(dashboard.querySelector('.biometrics-chart')),
                new BarChart(dashboard.querySelector('.biometrics-nutrition-chart')),
                new RangeBarChart(dashboard.querySelector('.biometrics-sleep-chart')),
                new DumbbellChart(dashboard.querySelector('.biometrics-blood-pressure-chart')),
                new LineChart(dashboard.querySelector('.biometrics-awake-heart-rate-chart')),
                new LineChart(dashboard.querySelector('.biometrics-asleep-heart-rate-chart'))
            ];
            try {
                line.chart.setData([{x: 1000000, y: 10}, {x: 2000000, y: 20}]);
                weight.chart.setData([{id: 'weight', label: 'Weight', points: [{x: 1000000, y: 75}]}]);
                heart.chart.setData([
                    {id: 'awake', label: 'Awake', className: 'biometrics-heart-rate-awake', points: [{x: 1000000, y: 72}]},
                    {id: 'asleep', label: 'Asleep', className: 'biometrics-heart-rate-asleep', points: []}
                ]);
                bar.chart.setData([{id: 'a', label: 'A', points: [{x: 1000000, y: 3}]},
                    {id: 'b', label: 'B', points: [{x: 1000000, y: 4}]}]);
                range.chart.setRanges([{id: 'range', label: 'Range', points: [{x: 1000000, y: 2, yEnd: 5}]}]);
                dumbbell.chart.setData([
                    {id: 'hypotension', label: 'Hypotension', className: 'biometrics-pressure-hypotension',
                        points: [{x: 1000000, y: 85, yEnd: 55}]},
                    {id: 'healthy', label: 'Healthy', className: 'biometrics-pressure-healthy',
                        points: [{x: 2000000, y: 110, yEnd: 70}]},
                    {id: 'crisis', label: 'Hypertension Crisis', className: 'biometrics-pressure-crisis',
                        points: [{x: 3000000, y: 190, yEnd: 125}]}
                ]);
                await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
                for (const {chart} of [line, bar, range, weight, dumbbell]) {
                    assert(chart.scales, chart.constructor.name + ' did not render: ' + JSON.stringify({
                        plot: chart.element.querySelector('.lc-plot').getBoundingClientRect().toJSON(),
                        root: chart.element.getBoundingClientRect().toJSON(), columns: getComputedStyle(chart.element).gridTemplateColumns
                    }));
                    assert(chart.element.classList.contains('line-chart') && chart.element.classList.contains('chart'), 'chart hooks changed');
                    assert(getComputedStyle(chart.element).display === 'grid', 'shared frame styles missing');
                    const plot = chart.element.querySelector('.lc-plot');
                    const frame = getComputedStyle(plot, '::after');
                    assert(frame.borderTopWidth === '2px' && frame.borderBottomWidth === '2px' &&
                        frame.borderLeftWidth === '0px' && frame.borderRightWidth === '0px',
                        'plot frame is not horizontal-only');
                    assert(parseFloat(frame.borderTopLeftRadius) === 0, 'inner plot frame is rounded');
                    const svgStyle = getComputedStyle(chart.element.querySelector('.lc-svg'));
                    assert(svgStyle.backgroundColor === 'rgba(0, 0, 0, 0)' && parseFloat(svgStyle.borderTopLeftRadius) === 0,
                        'inner SVG should be transparent and square');
                    assert(chart.element.querySelectorAll('.lc-grid-line').length > 0, 'grid lines missing');
                    assert([...chart.element.querySelectorAll('.lc-grid-line')].every(node =>
                        node.getAttribute('y1') === node.getAttribute('y2')), 'vertical grid line remains');
                    const grid = chart.element.querySelector('.lc-grid-line:not(.lc-horizontal-guide)');
                    assert(grid && getComputedStyle(grid).stroke === frame.borderTopColor &&
                        getComputedStyle(grid).strokeWidth === '2px', 'grid and frame do not match');
                    const tickStyle = getComputedStyle(chart.element.querySelector('.lc-y-axis .lc-tick'));
                    assert(Number(tickStyle.fontWeight) >= 600 && tickStyle.color === 'rgb(224, 232, 241)',
                        'axis labels are not bright and bold');
                }
                assert(getComputedStyle(line.chart.element.querySelector('.lc-line')).strokeWidth === '2px', 'line styles missing');
                const lonePoint = weight.chart.element.querySelector('.lc-point');
                assert(lonePoint && getComputedStyle(lonePoint).fill !== 'none',
                    'a single line-chart point must be visible');
                const loneHeart = heart.chart.element.querySelector('.biometrics-heart-rate-awake .lc-point');
                assert(loneHeart && getComputedStyle(loneHeart).fill === 'rgb(64, 213, 228)',
                    'single heart-rate reading must be visible in its series color');
                heart.chart.setData([{id: 'gaps', maxGap: 100, points: [
                    {x: 1000000, y: 70}, {x: 1000100, y: 72}, {x: 1000201, y: 74},
                    {x: 1000402, y: 76}
                ]}]);
                const gapPath = heart.chart.element.querySelector('.lc-line').getAttribute('d');
                assert((gapPath.match(/M/g) || []).length === 3 && (gapPath.match(/L/g) || []).length === 1,
                    'line gaps must break only when greater than maxGap');
                assert(heart.chart.element.querySelectorAll('.lc-point').length === 2,
                    'isolated gap segments must have visible points');
                const guide = line.chart.element.querySelector('.lc-horizontal-guide');
                assert(guide && getComputedStyle(guide).stroke === 'rgb(17, 237, 127)', 'horizontal guide color missing');
                assert(Number(getComputedStyle(guide).opacity) > 0 && Number(getComputedStyle(guide).opacity) < 1,
                    'horizontal guide is not semi-transparent');
                assert(getComputedStyle(bar.chart.element.querySelector('.bc-bar')).fill !== 'rgb(0, 0, 0)', 'bar styles missing');
                const stackedBars = [...bar.chart.element.querySelectorAll('.bc-bar')];
                assert(stackedBars.every(rect => getComputedStyle(rect).shapeRendering === 'crispedges' &&
                    getComputedStyle(rect).stroke === 'none'), 'stacked bars must use crisp, unstroked edges');
                assert(stackedBars[0].getAttribute('x') === stackedBars[1].getAttribute('x') &&
                    stackedBars[0].getAttribute('width') === stackedBars[1].getAttribute('width'),
                    'stacked bars are not horizontally aligned');
                assert(getComputedStyle(range.chart.element.querySelector('.rbc-range')).fill !== 'rgb(0, 0, 0)', 'range styles missing');
                assert(bar.chart.element.querySelectorAll('.lc-legend-item').length === 2, 'legend changed');
                const swatch = item => getComputedStyle(item.chart.element.querySelector('.lc-legend-swatch'));
                assert(parseFloat(swatch(bar).height) > parseFloat(swatch(weight).height),
                    'bar legend swatch does not match its marks');
                assert(parseFloat(swatch(range).height) > parseFloat(swatch(range).width), 'range legend is not vertical');
                assert(parseFloat(swatch(dumbbell).height) > parseFloat(swatch(dumbbell).width), 'dumbbell legend is not vertical');
                for (const {chart} of [bar, weight, dumbbell]) {
                    const legend = chart.element.querySelector('.lc-legend');
                    const plotRect = chart.element.querySelector('.lc-plot').getBoundingClientRect();
                    const legendRect = legend.getBoundingClientRect();
                    assert(legendRect.left >= plotRect.right, 'legend is not right of the plot');
                    assert(getComputedStyle(legend).fontSize === '14px' && getComputedStyle(legend).rowGap === '8px',
                        'legend size or key spacing is incorrect');
                    assert(getComputedStyle(legend).flexDirection === 'column', 'legend is not vertical');
                    const items = [...legend.querySelectorAll('.lc-legend-item')];
                    const legendStyle = getComputedStyle(items[0]);
                    const tickStyle = getComputedStyle(chart.element.querySelector('.lc-y-axis .lc-tick'));
                    assert(legendStyle.color === tickStyle.color && Number(legendStyle.fontWeight) >= Number(tickStyle.fontWeight),
                        'legend labels are not as bright and bold as axis labels');
                    if (items.length > 1) assert(items[1].getBoundingClientRect().top > items[0].getBoundingClientRect().top,
                        'legend entries are not vertically ordered');
                }
                const bounds = [bar, range, weight, dumbbell].map(({chart}) => {
                    const root = chart.element.getBoundingClientRect();
                    const plot = chart.element.querySelector('.lc-plot').getBoundingClientRect();
                    return [plot.left - root.left, plot.right - root.left];
                });
                assert(bounds.every(pair => pair.every((value, i) => Math.abs(value - bounds[0][i]) < 0.1)),
                    'chart plot boundaries do not align: ' + JSON.stringify(bounds));
                assert(Math.abs(bounds[0][0] - 56) < 0.1, 'configured y-axis width not applied');
                assert(effortLabels.getBoundingClientRect().bottom <= weight.chart.element.querySelector('.lc-plot').getBoundingClientRect().top,
                    'weight effort labels are not above the plot');
                const title = dashboard.querySelector('h1');
                const header = dashboard.querySelector('.biometrics-header');
                const weightTitle = dashboard.querySelector('.biometrics-chart-title');
                const cards = [...dashboard.querySelectorAll('.biometrics-chart-card')];
                assert(cards.length === 6, 'chart cards missing');
                const cardRects = cards.map(card => card.getBoundingClientRect());
                assert(cardRects[0].left === cardRects[1].left && cardRects[1].left === cardRects[2].left &&
                    cardRects[3].left === cardRects[4].left && cardRects[4].left === cardRects[5].left &&
                    cardRects[3].left > cardRects[0].left &&
                    [0, 1, 2].every(i => cardRects[i].top === cardRects[i + 3].top),
                    'biometrics charts are not arranged in two columns of three rows');
                dashboard.classList.add('measurements-dashboard');
                assert(getComputedStyle(dashboard.querySelector('.biometrics-charts-grid')).display === 'none',
                    'biometrics charts must remain hidden on the measurements page');
                dashboard.classList.remove('measurements-dashboard');
                const settingsTemplate = document.querySelector('#tpl-settings-dashboard').content;
                const heightSlider = header.querySelector('.biometrics-chart-height');
                assert(header.querySelector('.biometrics-show-titles').type === 'checkbox', 'title checkbox missing');
                assert(!settingsTemplate.querySelector('[data-setting="showTitles"], [data-setting="chartHeight"]'),
                    'chart controls remain on Settings page');
                assert(getComputedStyle(header.querySelector('.biometrics-display-controls')).marginLeft !== '0px',
                    'chart controls are not right aligned');
                assert(heightSlider.type === 'range' && heightSlider.min === '160' && heightSlider.max === '640' &&
                    heightSlider.step === '40', 'chart height slider is not discretely configured');
                dashboard.style.setProperty('--biometrics-chart-height', '200px');
                assert(dashboardCharts.every(chart => chart.element.getBoundingClientRect().height === 200),
                    'chart heights are not shared');
                const titleHeight = weightTitle.getBoundingClientRect().height;
                const cardHeight = cards[0].getBoundingClientRect().height;
                dashboardCharts[1].setData([{id: 'a', points: [{x: 1000000, y: 500}]}]);
                const visibleTicks = [...dashboardCharts[1].element.querySelectorAll('.lc-y-axis .lc-tick')];
                const visibleTickTop = Math.min(...visibleTicks.map(tick => tick.getBoundingClientRect().top));
                assert(visibleTicks.length > 0 && visibleTickTop > cards[1].querySelector('.biometrics-chart-title').getBoundingClientRect().bottom,
                    'top y-axis tick overlaps the chart title');
                dashboard.classList.add('hide-chart-titles');
                assert(getComputedStyle(weightTitle).display === 'none', 'chart title is not hidden');
                assert(cards[0].getBoundingClientRect().height < cardHeight - titleHeight + 8, 'hidden title leaves excessive vertical space');
                assert(dashboardCharts.every(chart => chart.element.getBoundingClientRect().height === 200),
                    'hidden titles changed chart heights: ' + dashboardCharts.map(chart => chart.element.getBoundingClientRect().height));
                const nutritionCard = cards[1].getBoundingClientRect();
                const nutritionChart = dashboardCharts[1].element.getBoundingClientRect();
                const ticks = [...dashboardCharts[1].element.querySelectorAll('.lc-y-axis .lc-tick')];
                const topTick = Math.min(...ticks.map(tick => tick.getBoundingClientRect().top));
                assert(ticks.length > 0 && Math.abs((topTick - nutritionCard.top) - (nutritionCard.bottom - nutritionChart.bottom)) < 1,
                    'top y-axis label clearance does not match bottom chart clearance');
                dashboard.classList.remove('hide-chart-titles');
                for (const card of cards) {
                    const style = getComputedStyle(card);
                    assert(parseFloat(style.borderTopLeftRadius) > 0 && style.borderTopWidth === '0px' && style.boxShadow !== 'none',
                        'card shadow or rounded corners missing');
                    assert(style.backgroundColor !== 'rgba(0, 0, 0, 0)', 'card background missing');
                    assert(card.querySelector('.biometrics-chart-title') && card.children.length === 2,
                        'card must contain one title and one chart');
                }
                assert(parseFloat(getComputedStyle(dashboard).paddingTop) === 2.5, 'page top padding was not halved');
                assert(Math.abs(parseFloat(getComputedStyle(title).marginTop) - 2.68) < 0.1, 'page title top margin was not halved');
                assert(Math.abs(parseFloat(getComputedStyle(title).marginBottom) - 10.72) < 0.1, 'page title bottom spacing was not reduced');
                assert(parseFloat(getComputedStyle(weightTitle).fontSize) < 24, 'chart title was not reduced');
                assert(parseFloat(getComputedStyle(weightTitle).marginLeft) === 0, 'chart title is not at the card left edge');
                assert([...dashboard.querySelectorAll('.biometrics-chart-title')].every(title => !title.textContent.includes('(')),
                    'chart title contains a unit hint');
                assert(parseFloat(getComputedStyle(weightTitle).marginBottom) === 16, 'chart title spacing is incorrect');
                assert(!!(header.compareDocumentPosition(weightTitle) & Node.DOCUMENT_POSITION_FOLLOWING),
                    'shared controls do not precede the weight title');
                assert(!dashboard.querySelector('.biometrics-nutrition-description'), 'nutrition description remains');
                assert(dumbbell.chart.element.querySelectorAll('.dbc-line').length === 3, 'dumbbell lines missing');
                assert(dumbbell.chart.element.querySelectorAll('.dbc-point').length === 6, 'dumbbell circles missing');
                const colors = [...dumbbell.chart.element.querySelectorAll('.dbc-line')].map(node => getComputedStyle(node).stroke);
                assert(new Set(colors).size === 3 && colors[0] === 'rgb(78, 182, 247)', 'status colors are missing or incorrect');
                const plot = line.chart.element.querySelector('.lc-plot');
                const rect = plot.getBoundingClientRect();
                plot.dispatchEvent(new PointerEvent('pointermove', {
                    clientX: rect.left + line.chart.scales.x(1000000), clientY: rect.top + 20
                }));
                assert(line.chart.element.querySelector('.lc-crosshair'), 'line hover missing');
                assert(!line.chart.element.querySelector('.lc-tooltip').hidden, 'line tooltip missing');
                const pressurePlot = dumbbell.chart.element.querySelector('.lc-plot');
                pressurePlot.dispatchEvent(new PointerEvent('pointermove', {
                    clientX: pressurePlot.getBoundingClientRect().left + dumbbell.chart.scales.x(1000000)
                }));
                assert(dumbbell.chart.element.querySelector('.lc-tooltip').textContent.includes('85.0 mmHg'), 'dumbbell tooltip missing');
            } finally {
                dashboardCharts.forEach(chart => chart.destroy());
                dashboard.remove();
                for (const {container, chart} of [line, bar, range, weight, heart, dumbbell]) {
                    chart.destroy();
                    container.remove();
                }
            }
        })()`);
        console.log('Chart renderer checks passed');
        app.exit(0);
    } catch (error) {
        console.error(error);
        app.exit(1);
    }
});
