import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import path from 'node:path';
import {openTestDatabaseModule} from './database-test-support.mjs';

const database = await openTestDatabaseModule();
try {
    const {handlers} = await import('electron');
    const {registerProgressPhotoIpc} = await import('../dist/src/main_process/features/progress-photos/progress-photos.ipc.js');
    database.db.exec("INSERT INTO PROGRESS_ANGLE (ANGLE_ID, ANGLE) VALUES (1, 'Front'), (2, 'Side')");
    registerProgressPhotoIpc();
    const save = handlers.get('save-progress-photos');
    const photo = angleId => ({date: 123, poseId: 1, angleId, extension: 'jpg',
        yLandmark1: 1, yLandmark2: 2, xLandmark: 1, data: new Uint8Array([1, 2, 3])});
    const result = await save(null, [photo(1), photo(2)]);
    assert.equal(result.success, true);
    const ids = database.db.prepare('SELECT PHOTO_ID FROM PROGRESS_PHOTO ORDER BY PHOTO_ID').all().map(row => row.PHOTO_ID);
    assert.equal(ids.length, 2);
    assert.ok(ids.every(id => existsSync(path.join(database.photosDir, `${id}.jpg`))));
    const failed = await save(null, [{...photo(1), date: 456}, photo(1)]);
    assert.equal(failed.success, false);
    assert.equal(failed.photoIds, undefined);
    assert.equal(database.db.prepare('SELECT count(*) AS n FROM PROGRESS_PHOTO').get().n, 2);
} finally {
    database.cleanup();
}
console.log('Photo upload handoff database checks passed');
