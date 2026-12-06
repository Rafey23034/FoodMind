import { AuthError, createAuthService } from '@foodmind/core/src/services/firebaseAuth';
import { api, setTokenProvider } from './api';
import { isFirebaseConfigured } from './firebaseConfig';

let service = null;

// The Firebase SDK is loaded on first use, so screens and tests that never sign in do not initialise it.
export function getAuthService() {
  if (service) return service;
  if (!isFirebaseConfigured()) {
    throw new AuthError('service', 'Sign-in is not configured for this build. Set EXPO_PUBLIC_FIREBASE_API_KEY (see .env.example).');
  }
  const { getFirebaseAuth } = require('./firebase');
  const sdk = require('firebase/auth');
  service = createAuthService({
    auth: getFirebaseAuth(),
    fns: {
      createUserWithEmailAndPassword: sdk.createUserWithEmailAndPassword,
      signInWithEmailAndPassword: sdk.signInWithEmailAndPassword,
      signOut: sdk.signOut,
      onAuthStateChanged: sdk.onAuthStateChanged,
      onIdTokenChanged: sdk.onIdTokenChanged,
      getIdToken: sdk.getIdToken,
    },
    api,
  });
  return service;
}

// What the shared Redux thunks call (see coreConfig.js); each method creates the service on demand.
export const authService = {
  register: (...args) => getAuthService().register(...args),
  signIn: (...args) => getAuthService().signIn(...args),
  signOut: () => (service ? service.signOut() : Promise.resolve()),
  restore: () => getAuthService().restore(),
  onAuthChange: listener => getAuthService().onAuthChange(listener),
};

setTokenProvider({
  getIdToken: async force => (isFirebaseConfigured() ? getAuthService().getIdToken(force) : null),
  getCachedIdToken: () => (service ? service.currentToken() : null),
  hasUser: () => Boolean(service && service.hasUser()),
});
