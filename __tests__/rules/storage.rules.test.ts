/** @jest-environment node */
import fs from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { getBytes, ref, uploadString } from 'firebase/storage';

let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'demo-ourfreepantry-storage',
    storage: {
      rules: fs.readFileSync('storage.rules', 'utf8'),
    },
  });
});

beforeEach(async () => {
  await testEnv.clearStorage();
});

afterAll(async () => {
  await testEnv.cleanup();
});

describe('storage production rules', () => {
  it('allows public pantry image reads', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await uploadString(
        ref(context.storage(), 'pantries/p1/uploads/photo.jpg'),
        'seed',
        'raw',
        { contentType: 'image/jpeg' }
      );
    });

    const storage = testEnv.unauthenticatedContext().storage();
    await assertSucceeds(getBytes(ref(storage, 'pantries/p1/uploads/photo.jpg')));
  });

  it('denies unauthenticated uploads', async () => {
    const storage = testEnv.unauthenticatedContext().storage();
    await assertFails(uploadString(
      ref(storage, 'pantries/p1/uploads/photo.jpg'),
      'image',
      'raw',
      { contentType: 'image/jpeg' }
    ));
  });

  it('allows authenticated image uploads and rejects non-images', async () => {
    const storage = testEnv.authenticatedContext('uid-1').storage();
    await assertSucceeds(uploadString(
      ref(storage, 'pantries/p1/uploads/photo.jpg'),
      'image',
      'raw',
      { contentType: 'image/jpeg' }
    ));
    await assertFails(uploadString(
      ref(storage, 'pantries/p1/uploads/file.txt'),
      'not image',
      'raw',
      { contentType: 'text/plain' }
    ));
  });
});

