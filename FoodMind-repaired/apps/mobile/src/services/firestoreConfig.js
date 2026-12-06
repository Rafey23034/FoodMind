import { connectFirestoreEmulator, getFirestore, initializeFirestore, memoryLocalCache } from 'firebase/firestore';

// Expo only inlines literal `process.env.EXPO_PUBLIC_*` references, so the variable is spelled out here.
const FIRESTORE_EMULATOR = process.env.EXPO_PUBLIC_FIRESTORE_EMULATOR;
const AUTH_EMULATOR = process.env.EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR;

export function firestoreEmulatorSetting(firestore = FIRESTORE_EMULATOR, auth = AUTH_EMULATOR) {
  if (auth && !['false', '0'].includes(auth)) {
    if (firestore && !['false', '0'].includes(firestore)) return firestore;
    const host = ['true', '1'].includes(auth) ? '127.0.0.1' : String(auth).replace(/^https?:\/\//, '').split(/[/:]/)[0];
    return `${host}:8080`;
  }
  return firestore;
}

// "true"/"1" use the default local emulator (127.0.0.1:8080); "host:port" or a URL point elsewhere
// (for example 10.0.2.2:8080 on an Android emulator or <LAN IP>:8080 on a phone).
export function firestoreEmulatorTarget(value = firestoreEmulatorSetting()) {
  if (!value || value === 'false' || value === '0') return null;
  if (value === 'true' || value === '1') return { host: '127.0.0.1', port: 8080 };
  const [host, port] = String(value).replace(/^https?:\/\//, '').replace(/\/.*$/, '').split(':');
  return host ? { host, port: Number(port) || 8080 } : null;
}

export function connectFirestoreEmulatorIfConfigured(db, value) {
  const target = firestoreEmulatorTarget(value);
  if (target) {
    try { connectFirestoreEmulator(db, target.host, target.port); }
    catch (error) { if (error?.code !== 'failed-precondition') throw error; } // already connected/started (fast refresh)
  }
  return db;
}

// Both platforms use the in-memory cache: persistentLocalCache is IndexedDB-backed, which React Native does not have,
// and a persistent browser cache would keep one account's orders on a shared device after sign-out.
export function openFirestore(app, settings = {}) {
  let db;
  try {
    db = initializeFirestore(app, { localCache: memoryLocalCache(), ...settings });
  } catch (error) {
    if (error?.code !== 'failed-precondition') throw error; // already initialised (fast refresh)
    db = getFirestore(app);
  }
  return connectFirestoreEmulatorIfConfigured(db);
}
