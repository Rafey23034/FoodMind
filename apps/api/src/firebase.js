const { getApps, initializeApp, applicationDefault } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');

const PROJECT_ID = process.env.FIREBASE_PROJECT_ID || process.env.GCLOUD_PROJECT || 'foodmind-d01fc';

// Emulator hosts (FIREBASE_AUTH_EMULATOR_HOST / FIRESTORE_EMULATOR_HOST) are picked up by the Admin SDK automatically.
// Without them, Application Default Credentials (GOOGLE_APPLICATION_CREDENTIALS) are required; the key file is never committed.
function app() {
  if (getApps().length) return getApps()[0];
  const usingEmulator = process.env.FIREBASE_AUTH_EMULATOR_HOST || process.env.FIRESTORE_EMULATOR_HOST;
  return initializeApp(usingEmulator ? { projectId: PROJECT_ID } : { projectId: PROJECT_ID, credential: applicationDefault() });
}

const adminAuth = () => getAuth(app());
const adminDb = () => getFirestore(app());

module.exports = { PROJECT_ID, app, adminAuth, adminDb };
