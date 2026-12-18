import {mkdtempSync, rmSync, rmdirSync} from 'node:fs';
import {register} from 'node:module';
import path from 'node:path';

export async function openTestDatabaseModule() {
    const directory = mkdtempSync('/tmp/opencode/database-test-');
    process.env.TEST_DATABASE_DIRECTORY = directory;
    register(new URL('./electron-db-loader.mjs', import.meta.url), import.meta.url);
    const module = await import('../dist/src/main_process/features/database/db.js');
    return {
        ...module,
        cleanup() {
            module.db.close();
            rmSync(path.join(directory, 'database.db'), {force: true});
            rmSync(path.join(directory, 'progress_photos'), {recursive: true});
            rmdirSync(directory);
        }
    };
}
