const {app, BrowserWindow} = require('electron');
const path = require('node:path');

app.whenReady().then(async () => {
    const win = new BrowserWindow({show: false, width: 1200, height: 800, webPreferences: {backgroundThrottling: false}});
    try {
        await win.loadFile(path.join(process.cwd(), 'src/renderer/index.html'));
        await win.webContents.executeJavaScript(`(async () => {
            await new Promise(resolve => setTimeout(resolve, 200));
            const assert = (value, message) => { if (!value) throw new Error(message); };
            const tick = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            const waitFor = async predicate => {
                for (let i = 0; i < 100; i++) { if (predicate()) return; await tick(); }
                throw new Error('Timed out waiting for photo handoff');
            };
            const oldDate = new Date(2024, 0, 1).getTime() / 1000;
            const newerDate = new Date(2025, 0, 1).getTime() / 1000;
            const poses = [{poseId: 1, poseName: 'Pose', aspectRatio: 1, croppingPercent: 50,
                angles: [{angleId: 1, angle: 'Front', order: 1}, {angleId: 2, angle: 'Side', order: 2},
                    {angleId: 3, angle: 'Back', order: 3}]}];
            const makePhoto = (photoId, date, angleId) => ({photoId, date, poseId: 1, angleId,
                angle: poses[0].angles[angleId - 1].angle, extension: 'png', yLandmark1: 1, yLandmark2: 2, xLandmark: 1});
            let photos = [makePhoto(10, oldDate, 1), makePhoto(11, newerDate, 1)];
            let fail = true;
            window.api = {
                getProgressPhotos: async () => photos, getProgressPoses: async () => poses,
                saveProgressPhotos: async batch => {
                    if (fail) return {success: false, error: 'test failure'};
                    photos = [...photos, ...batch.map((photo, i) => makePhoto(20 + i, photo.date, photo.angleId))];
                    return {success: true};
                },
                updatePhotoLandmark: async () => true, updatePhotoAngle: async () => true,
                updatePose: async () => true
            };
            document.getElementById('dash-photo-upload').click();
            await waitFor(() => document.querySelector('#upload-date.date-input-text'));
            const date = document.getElementById('upload-date');
            date.value = '01-01-2024';
            date.dispatchEvent(new Event('change', {bubbles: true}));
            const bytes = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='), c => c.charCodeAt(0));
            const transfer = new DataTransfer();
            transfer.items.add(new File([bytes], 'one.png', {type: 'image/png'}));
            transfer.items.add(new File([bytes], 'two.png', {type: 'image/png'}));
            document.querySelector('.drop-zone').dispatchEvent(new DragEvent('drop', {dataTransfer: transfer, bubbles: true}));
            const selects = [...document.querySelectorAll('#upload-thumbnail-strip select')];
            assert(selects.length === 2, 'upload files were not shown');
            [0, 1].forEach(index => {
                const select = document.querySelectorAll('#upload-thumbnail-strip select')[index];
                select.value = String(index + 2);
                select.dispatchEvent(new Event('change', {bubbles: true}));
            });
            document.getElementById('upload-save').click();
            await waitFor(() => document.getElementById('upload-status').textContent.includes('Save failed'));
            assert(document.getElementById('photo-upload-dashboard').style.display !== 'none', 'failed save navigated away');
            fail = false;
            document.getElementById('upload-save').click();
            await waitFor(() => document.getElementById('photo-editor-dashboard').style.display === 'flex' &&
                document.querySelector('#editor-thumbnail-strip .photo-strip-item'));
            const items = () => [...document.querySelectorAll('#editor-thumbnail-strip .photo-strip-item')];
            assert(document.getElementById('dash-photo-editor').classList.contains('active'), 'sidebar selection not updated');
            assert(items().map(item => item.dataset.key).join(',') === '10,20,21',
                'editor did not show all photos for the upload pose and date');
            assert(items()[0].classList.contains('selected'), 'first photo was not selected');
            assert(document.getElementById('editor-date-select-btn').textContent.includes('01-01-24'), 'saved date not selected');
            document.getElementById('dash-photo-upload').click();
            document.getElementById('dash-photo-editor').click();
            await waitFor(() => document.getElementById('editor-date-select-btn').textContent.includes('01-01-25'));
        })()`);
        console.log('Photo upload handoff renderer checks passed');
        app.exit(0);
    } catch (error) {
        console.error(error);
        app.exit(1);
    }
});
