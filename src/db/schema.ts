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
    lastUpdated TEXT NOT NULL DEFAULT '',
    fullnessPercent INTEGER NOT NULL DEFAULT 50,
    hoursType TEXT NOT NULL DEFAULT 'location_dependant_hours'
      CHECK (hoursType IN ('always_open', 'location_dependant_hours'))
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

export const CREATE_USERS_TABLE = `
  CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    provider      TEXT NOT NULL DEFAULT 'password',
    name          TEXT NOT NULL DEFAULT '',
    username      TEXT NOT NULL DEFAULT '',
    email         TEXT NOT NULL DEFAULT '',
    password_hash TEXT NOT NULL DEFAULT '',
    score         INTEGER NOT NULL DEFAULT 0,
    created_at    TEXT NOT NULL DEFAULT '',
    updated_at    TEXT NOT NULL DEFAULT '',
    UNIQUE(provider, email),
    UNIQUE(username)
  );
`;

export const CREATE_AUTH_SESSION_TABLE = `
  CREATE TABLE IF NOT EXISTS auth_session (
    id      INTEGER PRIMARY KEY CHECK (id = 1),
    user_id INTEGER REFERENCES users(id)
  );
`;
