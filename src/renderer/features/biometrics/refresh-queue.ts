/** Coalesce notifications per data kind and discard queries superseded while in flight. */
export function createRefreshQueue<K extends string>(
    refresh: (kind: K, isCurrent: () => boolean) => Promise<void>
) {
    const dirty = new Set<K>();
    const running = new Set<K>();
    const waiters = new Map<K, Array<() => void>>();
    let started = false;
    let disposed = false;

    const drain = async (kind: K) => {
        if (!started || disposed || running.has(kind)) return;
        running.add(kind);
        try {
            while (!disposed && dirty.has(kind)) {
                dirty.delete(kind);
                try {
                    await refresh(kind, () => !disposed && !dirty.has(kind));
                } catch (error) {
                    console.error(`Failed to refresh biometric ${kind} data:`, error);
                }
            }
        } finally {
            running.delete(kind);
            const pending = waiters.get(kind) ?? [];
            waiters.delete(kind);
            pending.forEach(resolve => resolve());
        }
    };
    return {
        mark(kind: K): Promise<void> {
            if (disposed) return Promise.resolve();
            const done = new Promise<void>(resolve => {
                const pending = waiters.get(kind) ?? [];
                pending.push(resolve);
                waiters.set(kind, pending);
            });
            dirty.add(kind);
            void drain(kind);
            return done;
        },
        start() {
            if (disposed) return;
            started = true;
            for (const kind of dirty) void drain(kind);
        },
        dispose() {
            disposed = true;
            dirty.clear();
            for (const pending of waiters.values()) pending.forEach(resolve => resolve());
            waiters.clear();
        }
    };
}
