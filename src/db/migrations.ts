import { isFirebaseConfigured } from '../firebase/client';
import { seedDatabase } from './seed';

function shouldSeedOnStart(): boolean {
  return ['1', 'true', 'yes', 'on', 'enabled'].includes(
    (process.env.EXPO_PUBLIC_SEED_FIREBASE_ON_START ?? '').trim().toLowerCase()
  );
}

export async function initDatabase(): Promise<void> {
  if (!isFirebaseConfigured()) return;
  if (shouldSeedOnStart()) {
    await seedDatabase();
  }
}
