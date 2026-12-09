import {
  doc,
  getDoc,
  serverTimestamp,
  Timestamp,
  writeBatch,
} from 'firebase/firestore';
import {
  DEFAULT_CATEGORIES,
  DEMO_PERSONAS,
  SEEDED_STAFF_DIRECTORY,
} from '../shared/constants.ts';
import { db } from './firebase.ts';

/**
 * Seeds categories, staff directory, demo personas, and sample grievances once when an Admin
 * initializes the portal in demo/development mode. Bounded to <= 10 primary documents.
 */
export async function ensureDemoPortalSeeded(adminUid: string): Promise<boolean> {
  try {
    const catCheck = await getDoc(doc(db, 'grievance_categories', DEFAULT_CATEGORIES[0].id));
    if (catCheck.exists()) {
      return false;
    }

    const batch = writeBatch(db);

    for (const cat of DEFAULT_CATEGORIES) {
      batch.set(doc(db, 'grievance_categories', cat.id), cat);
    }

    for (const staff of SEEDED_STAFF_DIRECTORY) {
      batch.set(doc(db, 'staff_directory', staff.uid), staff);
    }

    for (const persona of DEMO_PERSONAS) {
      const uid = persona.role === 'ADMIN' ? adminUid : persona.uid;
      batch.set(
        doc(db, 'users', uid),
        {
          uid,
          universityId: persona.universityId,
          fullName: persona.fullName,
          email: persona.email,
          role: persona.role,
          department: persona.department,
          preferredLanguage: 'en',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }

    batch.set(doc(db, 'system_counters', 'grievance_sequence'), {
      nextNumber: 0,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    return true;
  } catch (err) {
    console.warn('Demo seeding skipped:', err);
    return false;
  }
}
