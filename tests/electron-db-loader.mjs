export async function resolve(specifier, context, nextResolve) {
    if (specifier === 'electron') {
        return {url: 'test:electron', shortCircuit: true};
    }
    return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
    if (url === 'test:electron') {
        return {
            format: 'module',
            shortCircuit: true,
            source: `
                export const app = {getPath: () => process.env.TEST_DATABASE_DIRECTORY};
                export const handlers = new Map();
                export const ipcMain = {handle: (name, handler) => handlers.set(name, handler)};
                export const shell = {openExternal: async () => {}};
                export const protocol = {handle() {}};
                export const net = {fetch: async () => {}};
                export const windows = [];
                export const BrowserWindow = {getAllWindows: () => windows};
            `
        };
    }
    return nextLoad(url, context);
}
