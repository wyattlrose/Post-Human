# Project Guidelines for Database Interaction

This project uses a custom script to interact with its SQLite database, as standard `node:sqlite` is only available in the Electron environment and the `sqlite3` CLI might not be installed.

## Specifications
The details for how a feature should behave and be implemented are contained in a per-package `_spec.md` file. The constraints defined in these files should be respected when implementing requests.
A check should be made for this file before making changes in a respective package.

### Spec File Structure

```
## User Experience Design
What, fundamentally, is the goal of this page. What benefit does it provide the user?

## Layout Design
Describe the UI layout and UX experience at a high level.

### Components
Describe how the different components should be displayed.

#### Interaction
Sub-section within components that defines what happens on user interaction with component (mouse over, on click, etc)

## Technical Design
Describe how the logic will be implemented.

### Components
Complementing the layout design components, this section outlines how component logic will be implemented if unique logic is needed.

## Persistence Design
Defines the database/cache layers that support this page.

## Settings Design
This section defines the settings json this page relies on, and describes the data type and context of each setting.
```

## Database Location
The database is located at: `~/.config/health/database.db`

## How to interact with the Database

### Recommended Method: NPM
You can run SQL queries directly using the `db` script in `package.json`:

```bash
npm run db -- "SELECT * FROM PROGRESS_POSE"
```

### Technical Note: Underlying Mechanism
The `db` script executes `agent-scripts/db-shell.js` using Electron in Node.js mode. 
If you ever need to run it manually without `npm`, you **must** set `ELECTRON_RUN_AS_NODE=1` to prevent Electron from opening a GUI window, which will hang in this environment:

```bash
ELECTRON_RUN_AS_NODE=1 ./node_modules/.bin/electron agent-scripts/db-shell.js "YOUR SQL QUERY"
```

## Important Notes
- The `db-shell.js` script outputs results in JSON format.
- For `SELECT` queries, it returns an array of objects.
- For other queries (INSERT, UPDATE, DELETE), it returns the result object from `node:sqlite`.
- Always use these methods instead of trying to find `sqlite3` on the system path.

