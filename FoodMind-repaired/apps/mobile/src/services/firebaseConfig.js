import { getApp, getApps, initializeApp } from 'firebase/app';
import { connectAuthEmulator } from 'firebase/auth';

// Public Firebase web configuration. Expo only inlines literal `process.env.EXPO_PUBLIC_*` references, so each one is spelled out.
// Only the apiKey is required from the environment (see .env.example); the rest are public identifiers of project foodmind-d01fc.
const AUTH_EMULATOR = process.env.EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR;

export const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY || (authEmulatorUrl(AUTH_EMULATOR) ? 'demo-foodmind-emulator-key' : ''),
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN || 'foodmind-d01fc.firebaseapp.com',
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID || 'foodmind-d01fc',
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID || '1:347353228551:web:20dcec2e48d64752af51a2',
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '347353228551',
  ...(process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET ? { storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET } : {}),
};

export const isFirebaseConfigured = () => Boolean(firebaseConfig.apiKey);

// "true"/"1" use the default local emulator; "host:port" or a full URL point elsewhere (e.g. http://10.0.2.2:9099 on an Android emulator).
export function authEmulatorUrl(value = AUTH_EMULATOR) {
  if (!value || value === 'false' || value === '0') return null;
  if (value === 'true' || value === '1') return 'http://127.0.0.1:9099';
  return /^https?:\/\//.test(value) ? value : `http://${value}`;
}

export const getFirebaseApp = () => (getApps().length ? getApp() : initializeApp(firebaseConfig));

export function connectAuthEmulatorIfConfigured(auth) {
  const url = authEmulatorUrl();
  if (url) {
    try { connectAuthEmulator(auth, url, { disableWarnings: true }); }
    catch (error) { if (error?.code !== 'auth/emulator-config-failed') throw error; } // already connected (fast refresh)
  }
  return auth;
}
