import {loadProgressPhotos} from '../progress-photos/progress-photos.js';
import {loadPhotoEditor} from '../photo-editor/photo-editor.js';
import {loadPhotoUpload} from '../photo-upload/photo-upload.js';
import {cleanupBiometrics, loadBiometrics} from '../biometrics/biometrics.js';
import {cleanupIntegrations, loadIntegrations} from '../integrations/integrations.js';
import {cleanupSettings, loadSettings} from '../settings/settings.js';

document.addEventListener('DOMContentLoaded', () => {
    const sidebar = document.createElement('div');
    sidebar.id = 'sidebar';
    sidebar.className = 'sidebar';

    const dashboardIcons = [
        {name: 'Progress Photos', icon: 'features/sidebar/assets/camera.svg', id: 'dash-photos', isSvg: true},
        {name: 'Photo Editor', icon: 'features/sidebar/assets/photo-editor.svg', id: 'dash-photo-editor', isSvg: true},
        {name: 'Photo Upload', icon: 'features/sidebar/assets/photo-upload.svg', id: 'dash-photo-upload', isSvg: true},
        {name: 'Biometrics', icon: 'features/sidebar/assets/heart.svg', id: 'dash-biometrics', isSvg: true},
        {name: 'Measurements', icon: 'features/sidebar/assets/current-effort.svg', id: 'dash-measurements', isSvg: true}
    ];
    const settingsIcons = [
        {name: 'Integrations', icon: 'features/sidebar/assets/integrations.svg', id: 'dash-integrations', isSvg: true},
        {name: 'Settings', icon: 'features/sidebar/assets/settings.svg', id: 'dash-settings', isSvg: true}
    ];

    const createIcon = (item: typeof dashboardIcons[number] | typeof settingsIcons[number]) => {
        const iconContainer = document.createElement('div');
        iconContainer.className = 'sidebar-icon';
        iconContainer.title = item.name;
        if (item.isSvg) {
            iconContainer.innerHTML = `<img src="${item.icon}" style="width: 24px; height: 24px; filter: invert(100%);">`;
        } else {
            iconContainer.innerHTML = `<span>${item.icon}</span>`;
        }
        iconContainer.id = item.id;

        iconContainer.addEventListener('click', () => navigate(item.id));

        return iconContainer;
    };

    const dashboardGroup = document.createElement('div');
    dashboardGroup.className = 'sidebar-group sidebar-dashboard-group';
    dashboardIcons.forEach(item => dashboardGroup.appendChild(createIcon(item)));
    sidebar.appendChild(dashboardGroup);

    const settingsGroup = document.createElement('div');
    settingsGroup.className = 'sidebar-group sidebar-settings-group';
    settingsIcons.forEach(item => settingsGroup.appendChild(createIcon(item)));
    sidebar.appendChild(settingsGroup);

    // Auto-click the first icon to load the dashboard
    setTimeout(() => {
        const firstIcon = document.getElementById('dash-photos');
        if (firstIcon) firstIcon.click();
    }, 100);

    function navigate(id: string, photoSelection?: {poseId: number; date: number}) {
        document.querySelectorAll('.sidebar-icon').forEach(icon => icon.classList.toggle('active', icon.id === id));
        cleanupIntegrations();
        cleanupBiometrics();
        cleanupSettings();

        const welcomeScreen = document.getElementById('welcome-screen');
        const progressDashboard = document.getElementById('progress-photo-dashboard');

        // Hide all dashboard containers
        if (welcomeScreen) welcomeScreen.style.display = 'none';
        if (progressDashboard) progressDashboard.style.display = 'none';
        const photoEditorDashboard = document.getElementById('photo-editor-dashboard');
        if (photoEditorDashboard) photoEditorDashboard.style.display = 'none';
        const photoUploadDashboard = document.getElementById('photo-upload-dashboard');
        if (photoUploadDashboard) photoUploadDashboard.style.display = 'none';

        // Remove any dynamically added content from other dashboards
        const temps = document.querySelectorAll('.temp-dashboard');
        temps.forEach(t => t.remove());

        if (id === 'dash-photos') {
            loadProgressPhotos();
        } else if (id === 'dash-photo-editor') {
            void loadPhotoEditor(photoSelection);
        } else if (id === 'dash-biometrics') {
            loadBiometrics();
        } else if (id === 'dash-measurements') {
            loadBiometrics('measurements');
        } else if (id === 'dash-photo-upload') {
            loadPhotoUpload();
        } else if (id === 'dash-integrations') {
            loadIntegrations();
        } else if (id === 'dash-settings') {
            loadSettings();
        }
    }

    document.body.prepend(sidebar);
    document.addEventListener('photo-upload-saved', event => {
        const selection = (event as CustomEvent<{poseId: number; date: number}>).detail;
        navigate('dash-photo-editor', selection);
    });
    // Start after the renderer is ready so priority requests can be shown on any page.
    requestAnimationFrame(() => void syncWithingsOnStartup());
});

async function syncWithingsOnStartup(): Promise<void> {
    const dialog = document.querySelector<HTMLDialogElement>('#withings-startup-source-dialog');
    const label = document.querySelector<HTMLElement>('#withings-startup-source-label');
    const priority = document.querySelector<HTMLInputElement>('#withings-startup-source-priority');
    if (!dialog || !label || !priority) return;
    try {
        let result = await window.api.syncWithingsOnStartup();
        while (result.missingHeartRateModel) {
            const model = result.missingHeartRateModel;
            label.textContent = `Set a priority for Withings ${model}. Higher numbers take precedence.`;
            priority.value = '';
            dialog.returnValue = '';
            dialog.showModal();
            const action = await new Promise<string>(resolve => {
                dialog.addEventListener('close', () => resolve(dialog.returnValue), {once: true});
            });
            if (action !== 'save') return;
            const value = Number(priority.value);
            if (!Number.isSafeInteger(value) || !await window.api.createHeartRateSource('Withings', model, value)) {
                console.error('Could not save heart-rate source priority.');
                return;
            }
            result = await window.api.syncWithingsOnStartup();
        }
        if (!result.success) console.error('Withings startup import failed:', result.error);
    } catch (error) {
        console.error('Withings startup import failed:', error);
    }
}
