import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  deleteUser,
  onAuthStateChanged,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  collection,
} from 'firebase/firestore';
import { getFirebaseAuth, getFirebaseDb } from '../firebase/client';
import type { AppUser, AuthProvider } from '../types/user';
import {
  DEFAULT_DONATION_TRAVEL_DISTANCE_MI,
  normalizeDonationTravelDistanceMiles,
} from '../utils/donationPreferences';

interface UserDoc {
  provider: AuthProvider;
  name: string;
  username: string;
  email: string;
  score: number;
  donationTravelDistanceMiles?: number;
  createdAt: string;
  updatedAt: string;
}

const pendingPasswordProfiles = new Map<string, UserDoc>();

function nowIso(): string {
  return new Date().toISOString();
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function normalizeUsername(username: string): string {
  return username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
}

function fallbackUsername(email: string): string {
  return normalizeUsername(email.split('@')[0]) || 'user';
}

function toUser(uid: string, data: UserDoc): AppUser {
  return {
    uid,
    provider: data.provider,
    name: data.name,
    username: data.username,
    email: data.email,
    score: data.score ?? 0,
    donationTravelDistanceMiles: normalizeDonationTravelDistanceMiles(
      data.donationTravelDistanceMiles ?? DEFAULT_DONATION_TRAVEL_DISTANCE_MI
    ),
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  };
}

async function createProfileTransaction(uid: string, profile: UserDoc): Promise<AppUser> {
  const db = getFirebaseDb();
  const userRef = doc(db, 'users', uid);
  const usernameRef = doc(db, 'usernames', profile.username);

  await runTransaction(db, async (transaction) => {
    const usernameSnap = await transaction.get(usernameRef);
    if (usernameSnap.exists() && usernameSnap.data().uid !== uid) {
      throw new Error('Username already exists.');
    }

    transaction.set(userRef, profile, { merge: true });
    transaction.set(usernameRef, {
      uid,
      email: profile.email,
      updatedAt: profile.updatedAt,
    });
  });

  return toUser(uid, profile);
}

async function uniqueUsername(base: string, uid: string): Promise<string> {
  const db = getFirebaseDb();
  const cleanBase = normalizeUsername(base) || 'google_user';
  let username = cleanBase;
  let suffix = 2;

  while (true) {
    const snap = await getDoc(doc(db, 'usernames', username));
    if (!snap.exists() || snap.data().uid === uid) return username;
    username = `${cleanBase}${suffix}`;
    suffix += 1;
  }
}

export async function getAppUser(uid: string): Promise<AppUser | null> {
  const snap = await getDoc(doc(getFirebaseDb(), 'users', uid));
  return snap.exists() ? toUser(uid, snap.data() as UserDoc) : null;
}

export async function getCurrentUser(): Promise<AppUser | null> {
  const firebaseUser = getFirebaseAuth().currentUser;
  return firebaseUser ? getAppUser(firebaseUser.uid) : null;
}

export function subscribeCurrentUser(callback: (user: AppUser | null) => void): () => void {
  return onAuthStateChanged(getFirebaseAuth(), (firebaseUser) => {
    if (!firebaseUser) {
      callback(null);
      return;
    }

    void getAppUser(firebaseUser.uid).then(callback).catch((error) => {
      console.warn('Failed to load Firebase user profile', error);
      callback(null);
    });
  });
}

export async function signOutUser(): Promise<void> {
  await signOut(getFirebaseAuth());
}

export async function createPasswordUser(
  name: string,
  email: string,
  username: string,
  password: string
): Promise<AppUser> {
  const normalizedEmail = normalizeEmail(email);
  const normalizedUsername = normalizeUsername(username);
  if (!normalizedUsername) {
    throw new Error('Username must contain letters, numbers, or underscores.');
  }
  const credential = await createUserWithEmailAndPassword(getFirebaseAuth(), normalizedEmail, password);
  const timestamp = nowIso();
  const profile: UserDoc = {
    provider: 'password',
    name: name.trim(),
    username: normalizedUsername,
    email: normalizedEmail,
    score: 0,
    donationTravelDistanceMiles: DEFAULT_DONATION_TRAVEL_DISTANCE_MI,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  pendingPasswordProfiles.set(credential.user.uid, profile);
  try {
    await updateProfile(credential.user, { displayName: name.trim() });
    return await createProfileTransaction(credential.user.uid, profile);
  } catch (error) {
    await deleteUser(credential.user).catch(() => undefined);
    throw error;
  } finally {
    pendingPasswordProfiles.delete(credential.user.uid);
  }
}

async function emailForIdentifier(identifier: string): Promise<string> {
  const normalizedEmail = normalizeEmail(identifier);
  if (normalizedEmail.includes('@')) return normalizedEmail;

  const normalizedUsername = normalizeUsername(identifier);
  const snap = await getDocs(
    query(collection(getFirebaseDb(), 'users'), where('username', '==', normalizedUsername), limit(1))
  );
  const row = snap.docs[0]?.data() as UserDoc | undefined;
  return row?.email ?? normalizedEmail;
}

export async function signInWithPassword(identifier: string, password: string): Promise<AppUser | null> {
  const email = await emailForIdentifier(identifier);
  const credential = await signInWithEmailAndPassword(getFirebaseAuth(), email, password);
  return ensureUserProfile(credential.user, 'password');
}

export async function signInWithGoogleIdToken(idToken: string): Promise<AppUser> {
  const credential = GoogleAuthProvider.credential(idToken);
  const result = await signInWithCredential(getFirebaseAuth(), credential);
  return ensureUserProfile(result.user, 'google');
}

export async function signInWithGooglePopup(): Promise<AppUser> {
  const provider = new GoogleAuthProvider();
  provider.addScope('email');
  provider.addScope('profile');
  provider.setCustomParameters({ prompt: 'select_account' });
  const result = await signInWithPopup(getFirebaseAuth(), provider);
  return ensureUserProfile(result.user, 'google');
}

export async function ensureUserProfile(firebaseUser: User, providerOverride?: AuthProvider): Promise<AppUser> {
  const existing = await getAppUser(firebaseUser.uid);
  if (existing) return existing;

  const pendingPasswordProfile = pendingPasswordProfiles.get(firebaseUser.uid);
  if (pendingPasswordProfile) {
    return createProfileTransaction(firebaseUser.uid, pendingPasswordProfile);
  }

  const timestamp = nowIso();
  const email = normalizeEmail(firebaseUser.email ?? '');
  const provider = providerOverride ?? (firebaseUser.providerData[0]?.providerId === 'google.com' ? 'google' : 'password');
  const username = await uniqueUsername(fallbackUsername(email), firebaseUser.uid);
  return createProfileTransaction(firebaseUser.uid, {
    provider,
    name: firebaseUser.displayName?.trim() || email || 'Firebase user',
    username,
    email,
    score: 0,
    donationTravelDistanceMiles: DEFAULT_DONATION_TRAVEL_DISTANCE_MI,
    createdAt: timestamp,
    updatedAt: timestamp,
  });
}

export async function addUserScore(uid: string, amount: number): Promise<AppUser | null> {
  const userRef = doc(getFirebaseDb(), 'users', uid);
  await updateDoc(userRef, {
    score: increment(amount),
    updatedAt: nowIso(),
  });
  return getAppUser(uid);
}

export async function updateUserDonationTravelDistanceMiles(
  uid: string,
  miles: number
): Promise<AppUser | null> {
  const donationTravelDistanceMiles = normalizeDonationTravelDistanceMiles(miles);
  await updateDoc(doc(getFirebaseDb(), 'users', uid), {
    donationTravelDistanceMiles,
    updatedAt: nowIso(),
  });
  return getAppUser(uid);
}
