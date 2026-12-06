import { getFirebaseAuth } from './firebase.native';
import { getFirebaseApp } from './firebaseConfig';
import { createFirestoreAdapter } from './firestoreAdapter';
import { openFirestore } from './firestoreConfig';

let db = null;
let adapter = null;

// Firestore shares the Firebase app (and the signed-in user's ID token) with Auth. React Native has no IndexedDB, so the
// in-memory cache is used; long-polling auto-detection covers networks where the WebChannel stream is blocked.
export function getFirestoreDb() {
  if (!db) {
    getFirebaseAuth(); // registers Auth (AsyncStorage persistence) on the app before Firestore asks for tokens
    db = openFirestore(getFirebaseApp(), { experimentalAutoDetectLongPolling: true });
  }
  return db;
}

export function getFirestoreAdapter() {
  if (!adapter) adapter = createFirestoreAdapter(getFirestoreDb());
  return adapter;
}
