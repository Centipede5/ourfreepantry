export const CREATE_MIGRATIONS_TABLE = `
  CREATE TABLE IF NOT EXISTS _migrations (
    version INTEGER PRIMARY KEY
  );
`;

export const CREATE_PANTRIES_TABLE = `
  CREATE TABLE IF NOT EXISTS pantries (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT NOT NULL,
    address     TEXT NOT NULL DEFAULT '',
    lat         REAL NOT NULL DEFAULT 0,
    lng         REAL NOT NULL DEFAULT 0,
    description TEXT NOT NULL DEFAULT '',
    lastUpdated TEXT NOT NULL DEFAULT ''
  );
`;

export const CREATE_FAVORITES_TABLE = `
  CREATE TABLE IF NOT EXISTS favorites (
    pantry_id INTEGER PRIMARY KEY REFERENCES pantries(id)
  );
`;

export const CREATE_INVENTORY_TABLE = `
  CREATE TABLE IF NOT EXISTS inventory (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    pantry_id   INTEGER NOT NULL REFERENCES pantries(id),
    category    TEXT NOT NULL,
    items       TEXT NOT NULL,
    captured_at TEXT NOT NULL
  );
`;
