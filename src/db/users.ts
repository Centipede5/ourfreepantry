import { getDb } from './client';
import type { AppUser, AuthProvider } from '../types/user';

interface RawUser {
  id: number;
  provider: AuthProvider;
  name: string;
  username: string;
  email: string;
  password_hash: string;
  score: number;
  created_at: string;
  updated_at: string;
}

function toUser(row: RawUser): AppUser {
  return {
    id: row.id,
    provider: row.provider,
    name: row.name,
    username: row.username,
    email: row.email,
    score: row.score,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function hashPassword(password: string): string {
  let hash = 2166136261;
  for (let i = 0; i < password.length; i += 1) {
    hash ^= password.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function normalizeUsername(username: string): string {
  return username.trim().toLowerCase();
}

function setCurrentUserId(userId: number | null): void {
  const db = getDb();
  if (userId === null) {
    db.runSync('DELETE FROM auth_session WHERE id = 1');
    return;
  }
  db.runSync(
    `INSERT OR REPLACE INTO auth_session (id, user_id)
     VALUES (1, ?)`,
    [userId]
  );
}

export function getCurrentUser(): AppUser | null {
  const db = getDb();
  const row = db.getFirstSync<RawUser>(
    `SELECT u.*
     FROM users u
     JOIN auth_session s ON s.user_id = u.id
     WHERE s.id = 1`
  );
  return row ? toUser(row) : null;
}

export function signOutUser(): void {
  setCurrentUserId(null);
}

export function createPasswordUser(
  name: string,
  email: string,
  username: string,
  password: string
): AppUser {
  const db = getDb();
  const now = new Date().toISOString();
  const result = db.runSync(
    `INSERT INTO users (provider, name, username, email, password_hash, score, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 0, ?, ?)`,
    [
      'password',
      name.trim(),
      normalizeUsername(username),
      normalizeEmail(email),
      hashPassword(password),
      now,
      now,
    ]
  );
  setCurrentUserId(result.lastInsertRowId);
  return getCurrentUser()!;
}

export function signInWithPassword(identifier: string, password: string): AppUser | null {
  const db = getDb();
  const normalized = normalizeEmail(identifier);
  const username = normalizeUsername(identifier);
  const row = db.getFirstSync<RawUser>(
    `SELECT *
     FROM users
     WHERE provider = 'password'
       AND (email = ? OR username = ?)
       AND password_hash = ?`,
    [normalized, username, hashPassword(password)]
  );
  if (!row) return null;
  setCurrentUserId(row.id);
  return toUser(row);
}

export function signInWithGoogleProfile(name: string, email: string): AppUser {
  const db = getDb();
  const normalizedEmail = normalizeEmail(email);
  const existing = db.getFirstSync<RawUser>(
    `SELECT * FROM users WHERE provider = 'google' AND email = ?`,
    [normalizedEmail]
  );
  if (existing) {
    setCurrentUserId(existing.id);
    return toUser(existing);
  }

  const now = new Date().toISOString();
  const baseUsername = normalizedEmail.split('@')[0].replace(/[^a-z0-9_]/g, '') || 'google_user';
  let username = baseUsername;
  let suffix = 2;
  while (db.getFirstSync<RawUser>('SELECT * FROM users WHERE username = ?', [username])) {
    username = `${baseUsername}${suffix}`;
    suffix += 1;
  }

  const result = db.runSync(
    `INSERT INTO users (provider, name, username, email, password_hash, score, created_at, updated_at)
     VALUES (?, ?, ?, ?, '', 0, ?, ?)`,
    ['google', name.trim() || 'Google user', username, normalizedEmail, now, now]
  );
  setCurrentUserId(result.lastInsertRowId);
  return getCurrentUser()!;
}

export function addUserScore(userId: number, amount: number): AppUser | null {
  const db = getDb();
  db.runSync(
    `UPDATE users
     SET score = score + ?, updated_at = ?
     WHERE id = ?`,
    [amount, new Date().toISOString(), userId]
  );
  const row = db.getFirstSync<RawUser>('SELECT * FROM users WHERE id = ?', [userId]);
  return row ? toUser(row) : null;
}
