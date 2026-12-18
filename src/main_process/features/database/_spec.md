# Database

## Technical Design

`db.ts` is the source of truth for all application database table structures and declarations. All `CREATE TABLE` statements belong there, rather than in individual features. Initialize the schema when opening the application database, before features use it.

Seed the default effort types without overwriting existing values.

## Persistence Design

Use the SQLite database in Electron's user-data directory, with foreign keys enabled. Feature-specific specs may describe the meaning of their data, but table declarations in `db.ts` are authoritative.
