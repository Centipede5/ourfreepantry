import { getDb } from './client';
import { PANTRY_SEED_DATA } from './pantrySeedData';

export function seedDatabase(): void {
  const db = getDb();
  db.withTransactionSync(() => {
    const capturedAt = new Date().toISOString();

    for (const pantry of PANTRY_SEED_DATA) {
      const result = db.runSync(
        `INSERT INTO pantries (name, address, lat, lng, description, lastUpdated, fullnessPercent)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          pantry.name,
          pantry.address,
          pantry.lat,
          pantry.lng,
          pantry.description,
          new Date().toISOString(),
          pantry.fullnessPercent,
        ]
      );
      const pantryId = result.lastInsertRowId;

      for (const inv of pantry.inventory) {
        db.runSync(
          `INSERT INTO inventory (pantry_id, category, items, captured_at)
           VALUES (?, ?, ?, ?)`,
          [pantryId, inv.category, JSON.stringify(inv.items), capturedAt]
        );
      }
    }
  });
}
