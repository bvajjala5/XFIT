import { quietPrompts } from './firstRun';
import { isNewBest } from './recordComparison';
import { db } from '@/lib/firestore';
import { doc, runTransaction } from 'firebase/firestore/lite';

export async function savePR(uid, exercise, value, unit, notes = '') {
  const ref = doc(db, 'users', uid, 'personalRecords', 'records');
  const nextValue = Number(value);
  if (!Number.isFinite(nextValue) || nextValue <= 0) throw new Error('A PR must be a positive number');

  const improved = await runTransaction(db, async (transaction) => {
    const snap = await transaction.get(ref);
    const records = snap.exists() ? snap.data() : {};
    const existing = records[exercise] || [];
    const newRecord = {
      value: nextValue,
      unit,
      notes,
      date: new Date().toISOString(),
    };

    // Keep the latest 10 records for this exercise
    transaction.set(ref, {
      ...records,
      [exercise]: [newRecord, ...existing].slice(0, 10),
    });
    return isNewBest(exercise, existing, newRecord);
  });
  quietPrompts(uid);
  return improved;
}
