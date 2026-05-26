/** @jest-environment node */
import fs from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc } from 'firebase/firestore';

let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'demo-ourfreepantry-firestore',
    firestore: {
      rules: fs.readFileSync('firestore.rules', 'utf8'),
    },
  });
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

afterAll(async () => {
  await testEnv.cleanup();
});

function validPantry() {
  return {
    name: 'Test Pantry',
    address: '1 Main St',
    lat: 40,
    lng: -75,
    description: '',
    lastUpdated: '2026-05-23T00:00:00.000Z',
    fullnessPercent: 50,
    hoursType: 'always_open',
  };
}

function validModelScanLog(reporterUid: string | null = null) {
  return {
    schemaVersion: 1,
    createdAt: '2026-05-26T00:00:00.000Z',
    reporterUid,
    reporterType: reporterUid ? 'authenticated' : 'guest',
    mode: 'inventory',
    kind: 'upload',
    sourceScreen: 'pantry_detail',
    pantryId: 'pantry-1',
    pantryName: 'Test Pantry',
    modelProvider: 'firebase',
    modelName: 'gemma-test',
    platform: 'web',
    appVersion: '1.0.0',
    result: {
      rawCaption: 'A shelf with canned beans and rice.',
      fullnessPercent: 42,
      analyzedAt: '2026-05-26T00:00:00.000Z',
      categories: [
        {
          name: 'Canned Goods',
          items: ['Beans'],
          confidence: 0.93,
        },
      ],
    },
  };
}

describe('firestore production rules', () => {
  it('allows public pantry reads', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'pantries/pantry-1'), validPantry());
    });

    const db = testEnv.unauthenticatedContext().firestore();
    await assertSucceeds(getDoc(doc(db, 'pantries/pantry-1')));
  });

  it('denies unauthenticated shared pantry writes', async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(setDoc(doc(db, 'pantries/pantry-1'), validPantry()));
  });

  it('allows authenticated shared pantry writes', async () => {
    const db = testEnv.authenticatedContext('uid-1').firestore();
    await assertSucceeds(setDoc(doc(db, 'pantries/pantry-1'), validPantry()));
  });

  it('allows guest image and AI reports with valid reporter shape', async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertSucceeds(setDoc(doc(db, 'imageReports/report-1'), {
      pantryId: 'p1',
      pantryName: 'Pantry',
      pantryAddress: '1 Main St',
      photoId: 'photo-1',
      photoStoragePath: 'pantries/p1/uploads/a.jpg',
      photoDownloadUrl: 'https://example.test/a.jpg',
      photoCreatedAt: null,
      photoAnalysisMode: 'inventory',
      reporterUid: null,
      reporterType: 'guest',
      status: 'new',
      createdAt: '2026-05-23T00:00:00.000Z',
      sourceScreen: 'pantry_detail',
    }));

    await assertSucceeds(setDoc(doc(db, 'aiReports/report-1'), {
      messageId: 'm1',
      conversationExcerpt: 'assistant: response',
      reporterUid: null,
      reporterType: 'guest',
      status: 'new',
      createdAt: '2026-05-23T00:00:00.000Z',
      sourceScreen: 'chat',
    }));
  });

  it('limits user profile and favorites writes to the same uid', async () => {
    const ownDb = testEnv.authenticatedContext('uid-1').firestore();
    const otherDb = testEnv.authenticatedContext('uid-2').firestore();
    await assertSucceeds(setDoc(doc(ownDb, 'users/uid-1'), { name: 'A' }, { merge: true }));
    await assertSucceeds(setDoc(doc(ownDb, 'users/uid-1/favorites/pantry-1'), { savedAt: 'now' }));
    await assertFails(setDoc(doc(otherDb, 'users/uid-1'), { name: 'B' }, { merge: true }));
  });

  it('allows only same-user account deletion requests', async () => {
    const ownDb = testEnv.authenticatedContext('uid-1').firestore();
    const otherDb = testEnv.authenticatedContext('uid-2').firestore();
    const payload = {
      uid: 'uid-1',
      email: 'person@example.com',
      provider: 'password',
      requestedAt: '2026-05-23T00:00:00.000Z',
      status: 'new',
    };
    await assertSucceeds(setDoc(doc(ownDb, 'accountDeletionRequests/uid-1'), payload));
    await assertFails(setDoc(doc(otherDb, 'accountDeletionRequests/uid-1'), payload));
  });

  it('allows append-only model scan logs with matching reporter shape', async () => {
    const guestDb = testEnv.unauthenticatedContext().firestore();
    const ownDb = testEnv.authenticatedContext('uid-1').firestore();
    const otherDb = testEnv.authenticatedContext('uid-2').firestore();

    await assertSucceeds(setDoc(doc(guestDb, 'modelScanLogs/guest-log'), validModelScanLog()));
    await assertSucceeds(setDoc(doc(ownDb, 'modelScanLogs/auth-log'), validModelScanLog('uid-1')));
    await assertFails(setDoc(doc(otherDb, 'modelScanLogs/wrong-user-log'), validModelScanLog('uid-1')));
  });
});
