const {app, BrowserWindow} = require('electron');
const path = require('node:path');

app.whenReady().then(async () => {
    const win = new BrowserWindow({show: false, width: 1200, height: 800, webPreferences: {backgroundThrottling: false}});
    try {
        await win.loadFile(path.join(process.cwd(), 'src/renderer/index.html'));
        await win.webContents.executeJavaScript(`(async () => {
            const assert = (ok, message) => { if (!ok) throw new Error(message); };
            let saved = {showTitles: false, chartHeight: 400};
            let fail = false;
            window.api = {
                getSettings: async () => ({biometrics: {...saved}}),
                updateSetting: async (_section, key, value) => {
                    if (fail) return false;
                    saved[key] = value;
                    return true;
                },
                getBiometricWeight: async () => [{date: Math.floor(Date.now() / 1000) - 86400, weight: 75}], getBiometricNutrition: async () => [],
                getBiometricMeasurements: async () => [],
                getBiometricSleep: async () => [{
                    start: Math.floor(Date.now() / 1000) - 40 * 86400,
                    end: Math.floor(Date.now() / 1000) - 40 * 86400 + 3600, type: 1
                }], getBiometricBloodPressure: async () => [],
                getBiometricHeartRate: async () => [], getBiometricEfforts: async () => [
                    {effortId: 1, startDate: Math.floor(Date.now() / 1000) - 86400, typeKey: 1, description: 'Test effort'}
                ],
                getEffortTypes: async () => [{key: 1, text: 'Cut'}], onBiometricDataChanged: () => () => {}
            };
            const {loadBiometrics, cleanupBiometrics} = await import('../../dist/src/renderer/features/biometrics/biometrics.js');
            await loadBiometrics();
            const dashboard = document.querySelector('.biometrics-dashboard');
            const checkbox = dashboard.querySelector('.biometrics-show-titles');
            const slider = dashboard.querySelector('.biometrics-chart-height');
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            const effortLabel = dashboard.querySelector('.biometrics-effort-marker-label');
            assert(effortLabel && !dashboard.querySelector('.biometrics-effort-marker'), 'effort label missing or vertical marker remains');
            const pointer = getComputedStyle(effortLabel, '::after');
            assert(pointer.borderTopWidth === '6px' && pointer.borderLeftWidth === '5px' &&
                pointer.borderTopColor === getComputedStyle(effortLabel).borderBottomColor,
                'effort triangle is missing or has the wrong color');
            assert(effortLabel.style.getPropertyValue('--effort-pointer-x'), 'effort pointer position missing');
            const indicators = [...dashboard.querySelectorAll('.biometrics-effort-indicator')];
            assert(indicators.length === 5, 'effort indicators missing from other charts');
            assert(indicators.every(indicator => !indicator.textContent &&
                indicator.style.left === effortLabel.style.left &&
                indicator.style.getPropertyValue('--effort-pointer-x') === effortLabel.style.getPropertyValue('--effort-pointer-x') &&
                getComputedStyle(indicator, '::after').borderTopWidth === '6px'),
                'effort indicators do not match the label border and pointer');
            indicators[0].dispatchEvent(new MouseEvent('click', {button: 0, bubbles: true}));
            assert(dashboard.querySelector('.biometrics-effort-btn').textContent.includes('Test effort'),
                'effort indicator click did not select the effort');
            assert(!dashboard.querySelector('.biometrics-effort-indicator'), 'effort indicators remain in effort view');
            const ticks = selector => [...dashboard.querySelectorAll(selector + ' .lc-x-axis .lc-tick')].map(tick => ({
                label: tick.textContent, position: tick.style.getPropertyValue('--lc-pos')
            }));
            assert(JSON.stringify(ticks('.biometrics-chart')) === JSON.stringify(ticks('.biometrics-nutrition-chart')),
                'nutrition and weight date ticks are not aligned');
            const sleep = dashboard.querySelector('.biometrics-sleep-chart');
            const sleepY = [...sleep.querySelectorAll('.lc-y-axis .lc-tick')].map(tick => tick.textContent);
            assert(sleepY.length === 9 && sleepY[0] === '12 PM' && sleepY[8] === '12 PM',
                'empty sleep chart lost its fixed clock axis');
            assert(ticks('.biometrics-sleep-chart').length > 0 &&
                JSON.stringify(ticks('.biometrics-sleep-chart')) === JSON.stringify(ticks('.biometrics-chart')),
                'empty effort sleep chart lost its aligned date ticks');
            assert([...sleep.querySelectorAll('.lc-legend-item')].map(item => item.textContent).join(',') ===
                'Light,Deep,REM,Manual,Time in Bed', 'empty effort sleep chart lost its detailed legend');
            assert(!sleep.querySelector('.rbc-range'), 'empty effort sleep chart drew unexpected bars');
            assert(!checkbox.checked && slider.value === '400', 'saved controls not restored');
            assert(dashboard.classList.contains('hide-chart-titles'), 'saved title setting not applied');
            assert(dashboard.style.getPropertyValue('--biometrics-chart-height') === '400px', 'saved height not applied');
            checkbox.checked = true;
            checkbox.dispatchEvent(new Event('change'));
            await Promise.resolve(); await Promise.resolve();
            assert(saved.showTitles === true && !dashboard.classList.contains('hide-chart-titles'), 'title change not saved and applied');
            slider.value = '480';
            slider.dispatchEvent(new Event('input'));
            assert(dashboard.style.getPropertyValue('--biometrics-chart-height') === '400px', 'height changed before commit');
            slider.dispatchEvent(new Event('change'));
            await Promise.resolve(); await Promise.resolve();
            assert(saved.chartHeight === 480 && dashboard.style.getPropertyValue('--biometrics-chart-height') === '480px',
                'height change not saved and applied');
            fail = true;
            slider.value = '520';
            slider.dispatchEvent(new Event('change'));
            await Promise.resolve(); await Promise.resolve();
            assert(slider.value === '480' && dashboard.style.getPropertyValue('--biometrics-chart-height') === '480px',
                'failed save did not restore height');
            assert(dashboard.querySelector('.biometrics-display-status').textContent, 'failed save was not reported');
            cleanupBiometrics();
        })()`);
        console.log('Biometrics display renderer checks passed');
        app.exit(0);
    } catch (error) {
        console.error(error);
        app.exit(1);
    }
});
