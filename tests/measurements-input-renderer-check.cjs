const {app, BrowserWindow} = require('electron');
const path = require('node:path');

app.whenReady().then(async () => {
    const win = new BrowserWindow({show: false, width: 1200, height: 800});
    try {
        await win.loadFile(path.join(process.cwd(), 'src/renderer/index.html'));
        await win.webContents.executeJavaScript(`(async () => {
            const assert = (value, message) => { if (!value) throw new Error(message); };
            const today = new Date(); today.setHours(0, 0, 0, 0);
            let rows = [], fail = false, listener = () => {};
            window.api = {
                getSettings: async () => ({}), getBiometricWeight: async () => [],
                getBiometricNutrition: async () => [], getBiometricSleep: async () => [],
                getBiometricBloodPressure: async () => [], getBiometricHeartRate: async () => [],
                getBiometricEfforts: async () => [], getEffortTypes: async () => [],
                getBiometricMeasurements: async () => rows,
                onBiometricDataChanged: callback => { listener = callback; return () => {}; },
                saveBiometricMeasurement: async row => {
                    if (fail) return false;
                    rows = [row]; listener('measurements'); return true;
                }
            };
            const {loadBiometrics, cleanupBiometrics} = await import('../../dist/src/renderer/features/biometrics/biometrics.js');
            await loadBiometrics('measurements');
            const dashboard = document.querySelector('.measurements-dashboard');
            const button = dashboard.querySelector('.measurements-input-button');
            assert(button && !button.disabled, 'input button not available');
            button.click();
            const dialog = dashboard.querySelector('dialog.modal');
            const form = dialog.querySelector('form');
            assert(dialog.open && form.querySelectorAll('input[type=number]').length === 14, 'measurement modal not open');
            const waist = form.querySelector('[name=WAIST]');
            assert(waist.closest('.text-input-with-suffix').querySelector('.text-input-suffix').textContent === 'cm',
                'measurement suffix missing from input');
            assert(!waist.closest('label').querySelector('span').textContent.includes('(cm)'), 'unit remains in label');
            form.querySelector('[name=WAIST]').value = '80.25';
            form.requestSubmit();
            await new Promise(resolve => setTimeout(resolve, 30));
            assert(!dialog.open && rows[0].WAIST === 80.25 && rows[0].HIP === null, 'save failed or lost blank fields');
            assert(rows[0].DATE === today.getTime() / 1000, 'wrong date');
            button.click();
            assert(form.querySelector('[name=WAIST]').value === '80.25', 'saved values not loaded');
            fail = true;
            form.querySelector('[name=WAIST]').value = '82';
            form.requestSubmit();
            await new Promise(resolve => setTimeout(resolve, 30));
            assert(dialog.open && dialog.querySelector('[role=alert]').textContent, 'failed save not reported');
            cleanupBiometrics();
            assert(!dialog.isConnected, 'modal not cleaned up');
        })()`);
        console.log('Measurement input renderer checks passed');
        app.exit(0);
    } catch (error) {
        console.error(error);
        app.exit(1);
    }
});
