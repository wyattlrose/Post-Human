import type { WithingsOAuthSettingKey, WithingsOAuthSettings } from '../../../shared/types/index.js';
import {DateInput} from '../../components/date-input/date-input.js';
import {timestampToInputDate} from '../../utils/date.js';

const oauthFields: { key: WithingsOAuthSettingKey; label: string }[] = [
    {key: 'client_id', label: 'Client ID'},
    {key: 'client_secret', label: 'Client Secret'},
    {key: 'api_endpoint', label: 'API Endpoint'}
];

let activeCleanup: (() => void) | null = null;

export async function loadIntegrations(): Promise<void> {
    activeCleanup?.();

    const mainContent = document.getElementById('main-content');
    if (!mainContent) return;

    const template = document.getElementById('tpl-integrations-dashboard') as HTMLTemplateElement | null;
    const dashboard = template?.content.firstElementChild?.cloneNode(true);
    if (!(dashboard instanceof HTMLElement)) {
        console.error('Could not find the Integrations page template.');
        return;
    }

    const controller = new AbortController();
    let disposed = false;
    const cleanup = () => {
        if (disposed) return;
        disposed = true;
        controller.abort();
        dashboard.remove();
        if (activeCleanup === cleanup) activeCleanup = null;
    };
    activeCleanup = cleanup;

    const status = dashboard.querySelector<HTMLElement>('#integrations-status');
    if (!status) {
        cleanup();
        console.error('The Integrations page template is missing its status element.');
        return;
    }

    const inputs = oauthFields.map(field => ({
        field,
        input: dashboard.querySelector<HTMLInputElement>(`#withings-${field.key}`)
    }));
    if (inputs.some(({input}) => !input)) {
        cleanup();
        console.error('The Integrations page template is missing an OAuth field.');
        return;
    }

    const withingsStartInput = dashboard.querySelector<HTMLInputElement>('#withings-start');
    const withingsImportButton = dashboard.querySelector<HTMLButtonElement>('#withings-import');
    const withingsImportStatus = dashboard.querySelector<HTMLElement>('#withings-import-status');
    const withingsWeight = dashboard.querySelector<HTMLInputElement>('#withings-weight');
    const withingsBloodPressure = dashboard.querySelector<HTMLInputElement>('#withings-blood-pressure');
    const withingsSleep = dashboard.querySelector<HTMLInputElement>('#withings-sleep');
    const withingsHeartRate = dashboard.querySelector<HTMLInputElement>('#withings-heart-rate');
    const sourceDialog = dashboard.querySelector<HTMLDialogElement>('#withings-source-dialog');
    const sourceLabel = dashboard.querySelector<HTMLElement>('#withings-source-label');
    const sourcePriority = dashboard.querySelector<HTMLInputElement>('#withings-source-priority');
    if (!withingsStartInput || !withingsImportButton || !withingsImportStatus || !withingsWeight || !withingsBloodPressure || !withingsSleep ||
        !withingsHeartRate || !sourceDialog || !sourceLabel || !sourcePriority) {
        cleanup();
        console.error('The Integrations page template is missing Withings import fields.');
        return;
    }
    const withingsStart = new DateInput(withingsStartInput);
    const withingsLatest = new Date();
    withingsLatest.setHours(0, 0, 0, 0);
    withingsLatest.setDate(withingsLatest.getDate() - 7);
    withingsStart.max = withingsStart.value = Math.floor(withingsLatest.getTime() / 1000);
    let pendingWithingsSave: Promise<void> = Promise.resolve();
    const withingsSelections = [withingsWeight, withingsBloodPressure, withingsSleep, withingsHeartRate];
    const updateWithingsImportButton = () => {
        withingsImportButton.disabled = !withingsSelections.some(input => input.checked);
    };
    withingsSelections.forEach(input => input.addEventListener('change', updateWithingsImportButton, {signal: controller.signal}));
    withingsImportButton.addEventListener('click', async () => {
        const selection = {weight: withingsWeight.checked, bloodPressure: withingsBloodPressure.checked, sleep: withingsSleep.checked, heartRate: withingsHeartRate.checked};
        if (!selection.weight && !selection.bloodPressure && !selection.sleep && !selection.heartRate) return;
        withingsImportButton.disabled = true;
        withingsStart.disabled = true;
        withingsSelections.forEach(input => { input.disabled = true; });
        withingsImportStatus.textContent = 'Importing Withings data…';
        try {
            await pendingWithingsSave;
            if (disposed) return;
            if (withingsStart.value === null) throw new Error('Choose a start date.');
            let result = await window.api.fetchWithingsWeight(withingsStart.value, selection);
            while (!disposed && result.missingHeartRateModel) {
                const model = result.missingHeartRateModel;
                sourceLabel.textContent = `Set a priority for Withings ${model}. Higher numbers take precedence.`;
                sourcePriority.value = '';
                sourceDialog.returnValue = '';
                sourceDialog.showModal();
                const action = await new Promise<string>(resolve => {
                    sourceDialog.addEventListener('close', () => resolve(sourceDialog.returnValue), {once: true});
                    controller.signal.addEventListener('abort', () => {
                        if (sourceDialog.open) sourceDialog.close();
                        resolve('cancel');
                    }, {once: true});
                });
                if (disposed || action !== 'save') throw new Error('Heart-rate import cancelled; source priority was not set.');
                const priority = Number(sourcePriority.value);
                if (!Number.isSafeInteger(priority) || !await window.api.createHeartRateSource('Withings', model, priority)) {
                    throw new Error('Could not save source priority.');
                }
                result = await window.api.fetchWithingsWeight(withingsStart.value, selection);
            }
            if (disposed) return;
            if (!result.success) throw new Error(result.error || 'Could not import Withings data.');
            const counts = [
                ...(selection.weight ? [`${result.saved ?? 0} weight measurements`] : []),
                ...(selection.bloodPressure ? [`${result.bloodPressureSaved ?? 0} blood pressure readings`] : []),
                ...(selection.sleep ? [`${result.sleepSaved ?? 0} sleep stages`] : []),
                ...(selection.heartRate ? [`${result.heartRateSaved ?? 0} heart-rate readings`] : [])
            ];
            withingsImportStatus.textContent = `Import complete. Saved ${counts.join(', ')}.`;
        } catch (error) {
            console.error('Withings import failed:', error);
            if (!disposed) withingsImportStatus.textContent = error instanceof Error ? error.message : 'Could not import Withings data.';
        } finally {
            if (!disposed) {
                withingsStart.disabled = false;
                withingsSelections.forEach(input => { input.disabled = false; });
                updateWithingsImportButton();
            }
        }
    }, {signal: controller.signal});

    const username = dashboard.querySelector<HTMLInputElement>('#cronometer-username');
    const password = dashboard.querySelector<HTMLInputElement>('#cronometer-password');
    const startInput = dashboard.querySelector<HTMLInputElement>('#cronometer-start');
    const importButton = dashboard.querySelector<HTMLButtonElement>('#cronometer-import');
    const cronometerStatus = dashboard.querySelector<HTMLElement>('#cronometer-status');
    if (!username || !password || !startInput || !importButton || !cronometerStatus) {
        cleanup();
        console.error('The Integrations page template is missing Cronometer fields.');
        return;
    }
    const start = new DateInput(startInput);
    const latest = new Date();
    latest.setHours(0, 0, 0, 0);
    latest.setDate(latest.getDate() - 7);
    start.max = start.value = Math.floor(latest.getTime() / 1000);
    let savedUsername = '', savedPassword = '';
    let pendingSave: Promise<void> = Promise.resolve();
    const setBusy = (busy: boolean) => {
        username.disabled = password.disabled = busy;
        importButton.disabled = busy;
        start.disabled = busy;
    };
    const showCronometerStatus = (message: string, error = false) => {
        cronometerStatus.textContent = message;
        cronometerStatus.classList.toggle('is-error', error);
    };
    const runCronometer = async (operation: () => Promise<void>) => {
        setBusy(true);
        try {
            await operation();
        } catch (error) {
            if (!disposed) showCronometerStatus(error instanceof Error ? error.message : 'Cronometer operation failed.', true);
        } finally {
            if (!disposed) setBusy(false);
        }
    };
    const saveCredentials = () => {
        const nextUsername = username.value.trim(), nextPassword = password.value;
        showCronometerStatus('Saving…');
        pendingSave = pendingSave.then(async () => {
            const result = await window.api.saveCronometerCredentials(nextUsername, nextPassword);
            if (!result.success) throw new Error(result.error || 'Could not save credentials.');
            savedUsername = nextUsername;
            savedPassword = nextPassword;
            if (!disposed && username.value.trim() === nextUsername && password.value === nextPassword) {
                username.value = nextUsername;
                showCronometerStatus('Credentials saved.');
            }
        }).catch(error => {
            if (!disposed) showCronometerStatus(error instanceof Error ? error.message : 'Could not save credentials.', true);
        });
    };
    username.addEventListener('change', saveCredentials, {signal: controller.signal});
    password.addEventListener('change', saveCredentials, {signal: controller.signal});
    importButton.addEventListener('click', () => void runCronometer(async () => {
        await pendingSave;
        if (disposed) return;
        if (!savedUsername || !savedPassword || username.value.trim() !== savedUsername || password.value !== savedPassword) {
            throw new Error('Save your credentials before importing.');
        }
        if (start.value === null) throw new Error('Choose a start date.');
        const iso = timestampToInputDate(start.value);
        showCronometerStatus('Importing Cronometer data…');
        const result = await window.api.importCronometerNutrition(iso);
        if (disposed) return;
        if (!result.success) throw new Error(result.error || 'Could not import Cronometer data.');
        showCronometerStatus(`Import complete. Saved ${result.saved ?? 0} days.`);
    }), {signal: controller.signal});

    mainContent.appendChild(dashboard);

    let oauth: WithingsOAuthSettings = {};
    for (const {field, input} of inputs) {
        if (!input) continue;
        input.addEventListener('change', () => {
            const value = input.value.trim();
            status.textContent = 'Saving…';
            status.classList.remove('is-error');
            pendingWithingsSave = pendingWithingsSave.then(async () => {
                const updatedOAuth = { ...oauth, [field.key]: value };
                const saved = await window.api.updateSetting('withings', 'oauth', updatedOAuth);
                if (disposed) return;
                if (saved) {
                    oauth = updatedOAuth;
                    input.value = value;
                }
                status.textContent = saved ? 'Saved.' : 'Could not save this setting.';
                status.classList.toggle('is-error', !saved);
            }).catch(error => {
                console.error('Failed to save Withings OAuth setting:', error);
                if (disposed) return;
                status.textContent = 'Could not save this setting.';
                status.classList.add('is-error');
            });
        }, { signal: controller.signal });
    }

    try {
        const settings = await window.api.getSettings();
        if (disposed) return;
        oauth = { ...settings.withings?.oauth };
        savedUsername = settings.cronometer?.credentials?.username ?? '';
        savedPassword = settings.cronometer?.credentials?.password ?? '';
        username.value = savedUsername;
        password.value = savedPassword;
        withingsStart.disabled = false;
        withingsSelections.forEach(input => { input.disabled = false; });
        updateWithingsImportButton();
        setBusy(false);
        showCronometerStatus('');
        for (const {field, input} of inputs) {
            if (!input) continue;
            input.value = oauth[field.key] || '';
            input.disabled = false;
        }
        status.textContent = '';
    } catch (error) {
        console.error('Failed to load integration settings:', error);
        if (disposed) return;
        status.textContent = 'Could not load integration settings.';
        status.classList.add('is-error');
        showCronometerStatus('Could not load integration settings.', true);
    }
}

export function cleanupIntegrations(): void {
    activeCleanup?.();
}
