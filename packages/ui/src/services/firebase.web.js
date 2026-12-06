import { browserLocalPersistence, getAuth, setPersistence } from 'firebase/auth';
import { connectAuthEmulatorIfConfigured, getFirebaseApp } from './firebaseConfig';

let auth = null;

// Browsers keep the signed-in user in local storage, so a refresh or new tab stays signed in.
export function getFirebaseAuth() {
  if (auth) return auth;
  auth = getAuth(getFirebaseApp());
  setPersistence(auth, browserLocalPersistence).catch(() => {});
  return connectAuthEmulatorIfConfigured(auth);
}
