const {app, BrowserWindow} = require('electron');
const path = require('node:path');

app.whenReady().then(async () => {
    const win = new BrowserWindow({show: false, width: 1200, height: 800, webPreferences: {backgroundThrottling: false}});
    try {
        await win.loadFile(path.join(process.cwd(), 'src/renderer/index.html'));
        await win.webContents.executeJavaScript(`(async () => {
            // Let the sidebar's startup navigation finish before mounting the test dashboard.
            await new Promise(resolve => setTimeout(resolve, 150));
            const assert = (value, message) => { if (!value) throw new Error(message); };
            const requests = {};
            const defer = kind => new Promise((resolve, reject) => (requests[kind] ??= []).push({resolve, reject}));
            const tick = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            let notify = () => {}, unsubscribed = false;
            window.api = {
                getBiometricWeight: () => defer('weight'),
                getBiometricNutrition: () => defer('nutrition'),
                getBiometricSleep: () => defer('sleep'),
                getBiometricBloodPressure: () => defer('bloodPressure'),
                getBiometricHeartRate: () => defer('heartRate'),
                getBiometricMeasurements: () => defer('measurements'),
                getBiometricEfforts: async () => [], getEffortTypes: async () => [],
                getSettings: async () => ({biometrics: {height: 180}}),
                onBiometricDataChanged: callback => { notify = callback; return () => { unsubscribed = true; }; }
            };
            const {loadBiometrics, cleanupBiometrics} = await import('../../dist/src/renderer/features/biometrics/biometrics.js');
            const loaded = loadBiometrics();
            const dashboard = document.querySelector('.biometrics-dashboard');
            const status = name => dashboard.querySelector('.biometrics-' + name + ' .biometrics-chart-status');
            const weightStatus = () => dashboard.querySelector('.biometrics-chart > .biometrics-chart-status');
            assert(Object.keys(requests).length === 6, 'initial requests not started independently');
            const now = Math.floor(Date.now() / 1000), date = now - 86400;
            requests.weight[0].resolve([{date, weight: 75}]);
            requests.heartRate[0].resolve([{date, rate: 70, source: 1}]);
            await tick();
            assert(weightStatus().hidden, 'weight did not finish independently');
            assert(!status('sleep-chart').hidden && !status('awake-heart-rate-chart').hidden &&
                !status('asleep-heart-rate-chart').hidden,
                'sleep or heart rate finished before sleep classification data');
            assert(dashboard.querySelector('.biometrics-tdee-value').textContent === 'Loading…',
                'computed value finished before nutrition loaded');
            assert(dashboard.querySelector('.biometrics-weight-change-value').textContent === 'Insufficient data',
                'weight change should not wait for nutrition');
            assert(dashboard.querySelector('.biometrics-bmi-value').textContent === '23.1',
                'BMI should use the latest weight and saved height without waiting for nutrition');
            assert(dashboard.querySelector('.biometrics-chart .lc-line'), 'weight did not render while sleep was pending');
            notify('weight');
            notify('weight');
            assert(requests.weight.length === 2, 'weight refresh did not start or coalesce');
            notify('weight');
            requests.weight[1].resolve([{date, weight: 80}]);
            await tick();
            assert(requests.weight.length === 3, 'superseded query was not retried');
            requests.weight[2].resolve([{date, weight: 85}]);
            requests.sleep[0].resolve([{start: date - 60, end: date + 60, type: 1}]);
            requests.nutrition[0].reject(new Error('test failure'));
            requests.bloodPressure[0].resolve([]);
            requests.measurements[0].resolve([]);
            await loaded;
            await tick();
            assert(status('nutrition-chart').textContent.includes('Could not load'), 'query failure was not reported');
            assert(dashboard.querySelector('.biometrics-tdee-value').textContent === 'Could not load data.',
                'computed value did not report an input failure');
            assert(status('awake-heart-rate-chart').hidden && status('asleep-heart-rate-chart').hidden,
                'heart rate did not finish after sleep loaded');
            assert(dashboard.isConnected, 'dashboard removed during the test');
            assert(dashboard.querySelector('.biometrics-asleep-heart-rate-chart .biometrics-heart-rate-asleep .lc-line'),
                'heart rate was not classified using sleep');
            assert(dashboard.querySelector('.biometrics-asleep-heart-rate-chart .biometrics-heart-rate-asleep .lc-point'),
                'a single asleep heart-rate reading is not visible');
            notify('sleep');
            requests.sleep[1].resolve([]);
            await tick();
            assert(dashboard.querySelector('.biometrics-awake-heart-rate-chart .biometrics-heart-rate-awake .lc-line'),
                'sleep import did not reclassify heart rate');
            assert(dashboard.querySelector('.biometrics-awake-heart-rate-chart .biometrics-heart-rate-awake .lc-point'),
                'a single awake heart-rate reading is not visible');
            notify('heartRate');
            requests.heartRate[1].resolve([{date, rate: 90, source: 1}]);
            await tick();
            assert(requests.heartRate.length === 2, 'heart-rate import did not refresh');
            notify('nutrition');
            requests.nutrition[1].resolve([]);
            await tick();
            assert(status('nutrition-chart').hidden, 'successful retry did not clear error');
            assert(dashboard.querySelector('.biometrics-tdee-value').textContent === 'Insufficient data',
                'computed value did not recover after nutrition retry');
            notify('nutrition');
            const yesterday = new Date();
            yesterday.setDate(yesterday.getDate() - 1);
            requests.nutrition[2].resolve([{date: Date.UTC(yesterday.getFullYear(), yesterday.getMonth(), yesterday.getDate()) / 1000,
                energy: 2200, protein: null, fat: null, carbs: null}]);
            notify('weight');
            requests.weight[3].resolve([{date, weight: 80}, {date: now - 60, weight: 80}]);
            await tick();
            assert(dashboard.querySelector('.biometrics-tdee-value').textContent === '2200 kcal/day',
                'computed value did not update from weight and recorded energy');
            assert(dashboard.querySelector('.biometrics-weight-change-value').textContent === '0.00 kg/week',
                'weekly weight trend was not displayed');
            assert(dashboard.querySelector('.biometrics-bmi-value').textContent === '24.7',
                'BMI was not updated with the latest weight');
            assert(dashboard.querySelector('.biometrics-bmi-detail').textContent.includes('180 cm'),
                'BMI did not show the height used');
            assert(dashboard.querySelector('.biometrics-chart .biometrics-weight-trend .lc-line'),
                'weight regression line was not displayed');
            assert(dashboard.querySelector('.biometrics-tdee-detail').textContent.includes('1/28 intake days'),
                'computed value did not show intake coverage');
            cleanupBiometrics();
            assert(unsubscribed, 'notifications not unsubscribed');
        })()`);
        console.log('Independent biometric loading renderer checks passed');
        app.exit(0);
    } catch (error) {
        console.error(error);
        app.exit(1);
    }
});
