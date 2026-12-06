import AsyncStorage from '@react-native-async-storage/async-storage';
import { getAuth, getReactNativePersistence, initializeAuth } from 'firebase/auth';
import { connectAuthEmulatorIfConfigured, getFirebaseApp } from './firebaseConfig';

let auth = null;

// React Native keeps the signed-in user in AsyncStorage so the session survives app restarts.
export function getFirebaseAuth() {
  if (auth) return auth;
  const app = getFirebaseApp();
  try {
    auth = initializeAuth(app, { persistence: getReactNativePersistence(AsyncStorage) });
  } catch (error) {
    if (error?.code !== 'auth/already-initialized') throw error;
    auth = getAuth(app);
  }
  return connectAuthEmulatorIfConfigured(auth);
}
