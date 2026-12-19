## Technical Design Doc

### Behavior

#### Intraday Heart-Rate Import

When heart rate is selected for sync, request `getintradayactivity` with `data_fields=heart_rate`
for the sync range in windows of at most 24 hours. Import timestamp-keyed `heart_rate` values using
the reported string model and the same source-priority handling as other heart-rate readings.
Save each window before requesting the next; failures leave the shared cursor unchanged and rejected
tokens use the existing refresh and retry flow.

#### API Rate Limit

All Withings API requests, including token, measurement, and sleep requests, share one process-wide queue. Start requests at least 600 milliseconds apart, including when different imports or authentication operations run concurrently.

#### Token Refresh Logic

On the startup call for withings data, if the token is expired then it can be refreshed on startup.
If a measurement, sleep, sleep-heart-rate, ECG, or intraday request rejects an access token (HTTP 401 or a
Withings invalid-token response), refresh using the stored refresh token even when the locally
stored expiry is in the future, then retry the import once with the original time bounds and
selection. Do not retry other failures or loop on a second rejection. Apply this to automatic and
manual imports, including failures after earlier pages or sleep windows have committed. Preserve
already committed data and do not advance `lastUpdate` unless the full retry succeeds. Persist the
refreshed credentials before retrying; report a refresh or persistence failure without silently
retrying with the rejected token.
If Withings explicitly reports the refresh token as invalid, expired, or revoked, clear the stored
token and automatically start interactive Withings authorization, including on startup. After the
user approves access and the callback saves new credentials, retry the same import once. A denial,
callback error, timeout, or credential-save failure leaves the import unsuccessful and does not
advance `lastUpdate`. Do not clear credentials or open authorization for unrelated HTTP, network,
client-credential, or persistence errors. If a token was cleared and authorization was not
completed, the next manual import starts authorization again.

#### Data Refresh Logic

##### Auto Refresh

On startup, a check should be made to see if the withings settings `lastUpdate` value is a time that is earlier than the start of the current hour. If the
`lastUpdate` value is missing from the settings entirely, act as though it has a value of 0.

After the application window and renderer are ready, if the `lastUpdate` value is earlier than the current hour, a fresh call should be made to Withings for all measurements, including heart rate, using the current `lastUpdate` value.

IF the call for data successfully completes, the `lastUpdate` value should be updated to the time in which a call was *started* to withings for data.
If the call fails, make no change to the stored `lastUpdate` value.

FOR NOW: No surfacing any UI alerts if the call fails.

##### Button Trigger Refresh

The integrations page provides a start-date picker, checkboxes for weight, blood pressure, sleep, and heart rate, and an import button. All measurements are selected initially; at least one must be selected. Initialize the picker to seven days ago and allow that date or any earlier date, as with Cronometer. The selected date is local midnight.

On click, fetch only the selected measurements from the selected start date through the time the request starts, using Withings' `startdate` and `enddate` parameters rather than `lastupdate`. Authenticate interactively if necessary. A manual import must run with its requested range and selections even if another import is already in progress. When all measurements are selected, update `lastUpdate` on success as for auto refresh; a partial selection never advances the shared cursor, so the next automatic refresh cannot skip omitted measurements.

FOR NOW: No surfacing any UI alerts if the call fails.

##### Data Priority

Withings weight and blood pressure data should overwrite existing data. Heart-rate conflicts instead follow the strict source-priority rule in the Biometrics specification.

##### Weight and Blood Pressure Import

Request measure type 1 for weight and types 9 and 10 for blood pressure, including only selected measurement types in a manual import. Type 1 is weight; types 9 and 10 are diastolic and systolic blood pressure in mmHg. Import blood pressure only when both values occur in the same measurement group, applying each value's Withings unit exponent. Upsert readings by measurement timestamp.

Save each successfully fetched page of weight and blood pressure measurements before requesting the next page. Do not accumulate measurement pages in memory. If a later request or write fails, earlier pages remain saved and can be safely re-imported; leave `lastUpdate` unchanged.

##### Sleep Import

Import sleep states when selected using the same start and end timestamps as other selected measurements. Automatic refresh imports all measurements and uses `lastUpdate` as the sleep start timestamp; manual refresh uses the selected start date. Withings sleep `get` accepts at most 24 hours per request, so split longer ranges into consecutive requests. Store states 0–4 in `BIOMETRIC_SLEEP` and ignore states 5 and 15. Replace sleep intervals starting in the requested range and avoid duplicate intervals across request boundaries.

Save each successfully fetched sleep window in its own transaction before requesting the next window. If a later request fails, earlier sleep windows and measurement pages remain saved and can be safely re-imported; leave `lastUpdate` unchanged. Advance `lastUpdate` only after a full import of all measurements succeeds.

##### Heart Rate Planning

Import instantaneous heart-rate readings from the user's Withings sleep monitor and watch into the shared heart-rate table described in the Biometrics specification. Preserve each sample's actual timestamp in Unix seconds, value in beats per minute, and identified source. Never substitute session averages or other aggregated heart-rate values. Use brand `Withings` and the string `model` field from the sleep or measure endpoint. For sleep data, the series model text identifies the device responsible for every heart-rate sample in that series.

Sources are not predefined. Prompt the user for a priority when an unrecognized source is found; do not save its readings until a source and its priority are known. If source identification or priority assignment cannot be completed, do not report that portion of the import as successful or advance the shared `lastUpdate` past unimported heart-rate data. Previously committed data may remain, consistent with the existing incremental import behavior.

Handling of delayed samples remains to be verified. Heart v2 `get` retrieves ECG signals and Heart v2 `list` lists ECG records, so neither should be assumed to provide the desired general-purpose heart-rate time series. Do not infer the physical device from an endpoint alone if the endpoint can return data from multiple devices. Do not fabricate a model or source attribution when the response does not establish it.

For manual and automatic imports, request measure type 11 and sleep `get` with `data_fields=hr`, using 24-hour sleep windows and persisting each successfully processed page or window. On discovery of a model without a priority, prompt for an integer priority, save the source, and retry the import without advancing the cursor first. The automatic prompt is available regardless of the current page. Cancellation, closing the window, a missing model, or another failure leaves the shared cursor unchanged. Manual retries use the selected range; automatic retries use the unchanged `lastUpdate`. Import only heart rate from intraday activity.

When heart rate is selected, also request Heart v2 `list` over the selected measurement-date range,
following every `more`/`offset` page and saving each page before fetching the next. Import the
reported `heart_rate` at its `timestamp` when present. The ECG list reports a numeric model ID;
identify its source as `Withings`, `Model ID <id>` without guessing a device name. These sources
use the same priority prompt and conflict handling as other heart-rate sources. Missing or invalid
identity or readings fail the import without advancing the cursor. ECG list data is associated
with ECG recordings and is not a general watch heart-rate series. Automatic imports use the shared
cursor as the start date; manual imports use the selected start date.

### Settings

```json
withings: {
  "oauth": {
    client_id: '<id>',
    client_secret: '<secret>',
    api_endpoint: '<withings API endpoint>'
  },
  "token": {
    user_id: '<withings user ID>',
    access_token: '<access token>',
    refresh_token: '<refresh token>',
    expires_at: '<Unix timestamp in seconds>'
  },
  "lastUpdate": '<Unix timestamp in seconds>'
}
```

lastUpdate: Represents the most recent successful call for data made to Withings. Automatic refresh uses this value as
the `lastupdate` parameter; manual imports instead use the selected measurement-date range.
