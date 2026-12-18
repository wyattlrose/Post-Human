## User Experience Design

Lets the user connect their *Cronometer* account and then pull their daily nutrition *Cronometer* data into the app.

## Technical Design
*Cronometer* has no public API. This feature uses *Cronometer*'s private **web (GWT) API**.

### Files

* `cronometer.server.ts`: stateless HTTP client. Knows nothing about settings.
* `cronometer.ipc.ts`: session/credential storage, re-authentication and IPC handlers.

### Authentication

`authenticateCronometer(username, password)` mirrors the cronometer.com login page:
1. `GET https://cronometer.com/login/`: read the `anticsrf` hidden input and the initial cookies
2. `POST https://cronometer.com/login` (form: `anticsrf`, `username`, `password`): sets the `sesnonce` cookie.
3. GWT `CronometerService.authenticate` on `https://cronometer.com/cronometer/app`: the response `//OK[<userId>,...` yields the user ID.

Imports authenticate automatically using the saved credentials when no session is available, and re-authenticate if the stored session is rejected. Saving credentials does not initiate a connection.
On the integrations page, display the username and password as unobscured text inputs and save changes to either field automatically. Partial or cleared credentials can be saved.

### Cronometer Data Import
Automated imports should happen at most once per day.
If the user wants to trigger imports more frequently, the integrations page will allow for a manual import.
On successful automated and manual import completion, `import_time` should be updated in `settings.json` to reflect when the import was triggered.

#### Automated Import

On startup, compare the current time to the stored *Cronometer* setting `import_time`. If the current time is not at least 24 hours greater
than `import_time`, do not trigger an import. Otherwise, import data for the longer of the last 7 days or the period from `import_time` to the current time.
If no import time is available, import the last 7 days.
For compatibility with existing settings, use the legacy `export_time` when `import_time` is absent. New successful imports write `import_time`.

#### Manual Import

If the user wants more frequent imports, the *Cronometer* section on the integrations page will have an import button and a `start date` date picker.
The `start date` date picker should be initialized with a date that is 7 days in the past and should allow that date or any earlier date.
When the user presses the import button, import data from the `start date` date picker's value to the current time.

## Persistence Design
See the biometric feature spec for the nutrition tables design.

## Settings Design

```json
cronometer: {
  "credentials": {
    username: '<cronometer account email>',
    password: '<cronometer account password>'
  },
  "session": {
    user_id: '<cronometer user ID>',
    cookies: '<Cookie header for cronometer.com, including sesnonce>',
    authenticated_at: '<UTC Unix timestamp in seconds>'
  },
  "import_time": "<UTC Unix timestamp in seconds>"
}
```

credentials: Stored so an expired session can be renewed without prompting.
session: The most recent web session. Cleared when Cronometer rejects it.
import_time: The trigger time of the most recent successful data import.
