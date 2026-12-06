// Fallback entry for tools without a platform extension. Metro picks firestore.native.js (iOS/Android) or
// firestore.web.js (browser) first; all three export getFirestoreDb() and getFirestoreAdapter().
import { getFirebaseAuth } from './firebase';
import { getFirebaseApp } from './firebaseConfig';
import { createFirestoreAdapter } from './firestoreAdapter';
import { openFirestore } from './firestoreConfig';

let db = null;
let adapter = null;

export function getFirestoreDb() {
  if (!db) {
    getFirebaseAuth();
    db = openFirestore(getFirebaseApp());
  }
  return db;
}

export function getFirestoreAdapter() {
  if (!adapter) adapter = createFirestoreAdapter(getFirestoreDb());
  return adapter;
}
