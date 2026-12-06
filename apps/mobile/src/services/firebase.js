// Fallback entry for tools without a platform extension. Metro picks firebase.native.js (iOS/Android)
// or firebase.web.js (browser) first; all three export getFirebaseAuth().
import { getAuth } from 'firebase/auth';
import { connectAuthEmulatorIfConfigured, getFirebaseApp } from './firebaseConfig';

let auth = null;

export function getFirebaseAuth() {
  if (!auth) auth = connectAuthEmulatorIfConfigured(getAuth(getFirebaseApp()));
  return auth;
}
