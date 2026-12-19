import {createWithingsRateLimitedFetch} from './rate-limit.js';

// All endpoints share one queue, while response logging leaves the original body untouched.
const limitedFetch = createWithingsRateLimitedFetch((input, init) => fetch(input, init));

export const withingsFetch: typeof fetch = async (input, init) => {
    const response = await limitedFetch(input, init);
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    try {
        const text = await response.clone().text();
        let body: unknown = text;
        try {
            body = JSON.parse(text, (key, value) =>
                /^(access_token|refresh_token|client_secret|id_token)$/i.test(key) ? '[REDACTED]' : value);
        } catch {
            // An unparseable OAuth response could contain credentials in an unknown format.
            if (/\/v2\/oauth2\/?$/.test(url.pathname)) body = '[unparseable OAuth response redacted]';
        }
        const action = init?.body instanceof URLSearchParams ? init.body.get('action') : null;
        console.log(`[Withings] ${url.pathname}${action ? ` (${action})` : ''} HTTP ${response.status} response:`,
            JSON.stringify(body, null, action === 'getintradayactivity' ? 2 : undefined));
    } catch (error) {
        console.warn(`[Withings] ${url.pathname} HTTP ${response.status} response could not be logged:`, error);
    }
    return response;
};
