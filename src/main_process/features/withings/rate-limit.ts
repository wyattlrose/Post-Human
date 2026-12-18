const INTERVAL_MS = 600;

/** Queue request starts across all Withings endpoints, without waiting for responses to finish. */
export function createWithingsRateLimitedFetch(
    fetcher: typeof fetch,
    now: () => number = () => performance.now(),
    wait: (milliseconds: number) => Promise<void> = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds))
): typeof fetch {
    let queue: Promise<void> = Promise.resolve();
    let lastStarted: number | null = null;

    return async (input, init) => {
        const scheduled = queue.then(async () => {
            while (lastStarted !== null) {
                const remaining = INTERVAL_MS - (now() - lastStarted);
                if (remaining <= 0) break;
                await wait(remaining);
            }
            lastStarted = now();
            return {response: fetcher(input, init)};
        });
        // A failed dispatch must not block later requests. Do not await the response in the queue.
        queue = scheduled.then(() => undefined, () => undefined);
        return (await scheduled).response;
    };
}

