import { getFirebaseAuth } from './firebase.web';
import { getFirebaseApp } from './firebaseConfig';
import { createFirestoreAdapter } from './firestoreAdapter';
import { openFirestore } from './firestoreConfig';

let db = null;
let adapter = null;

// Browser: shares the Firebase app and the user's ID token with Auth. Memory cache (see firestoreConfig.js).
export function getFirestoreDb() {
  if (!db) {
    getFirebaseAuth(); // registers Auth (browser persistence) on the app before Firestore asks for tokens
    db = openFirestore(getFirebaseApp());
  }
  return db;
}

export function getFirestoreAdapter() {
  if (!adapter) adapter = createFirestoreAdapter(getFirestoreDb());
  return adapter;
}
