import {BrowserWindow} from 'electron';
import type {BiometricDataKind} from '../../../shared/types/index.js';

/** Notify open renderers only after an import transaction has committed. */
export function notifyBiometricDataChanged(kind: BiometricDataKind): void {
    for (const window of BrowserWindow.getAllWindows()) {
        if (window.isDestroyed() || window.webContents.isDestroyed()) continue;
        try {
            window.webContents.send('biometric-data-changed', kind);
        } catch (error) {
            console.error('Could not notify a renderer of biometric data changes:', error);
        }
    }
}
