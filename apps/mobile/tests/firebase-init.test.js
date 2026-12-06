jest.mock('firebase/app', () => ({ getApps: jest.fn(() => []), getApp: jest.fn(), initializeApp: jest.fn(config => ({ name: '[DEFAULT]', options: config })) }));
jest.mock('firebase/auth', () => ({
  getAuth: jest.fn(app => ({ app, kind: 'default' })),
  initializeAuth: jest.fn((app, deps) => ({ app, kind: 'initialized', deps })),
  getReactNativePersistence: jest.fn(storage => ({ type: 'rn-persistence', storage })),
  browserLocalPersistence: { type: 'LOCAL' },
  setPersistence: jest.fn(() => Promise.resolve()),
  connectAuthEmulator: jest.fn(),
}));

let authSdk;
let appSdk;

beforeEach(() => {
  jest.resetModules();
  authSdk = require('firebase/auth');
  appSdk = require('firebase/app');
  delete process.env.EXPO_PUBLIC_FIREBASE_API_KEY;
  delete process.env.EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR;
});

describe('public config', () => {
  test('targets project foodmind-d01fc and needs only the API key from the environment', () => {
    process.env.EXPO_PUBLIC_FIREBASE_API_KEY = 'test-key';
    const { firebaseConfig, isFirebaseConfigured } = require('@foodmind/ui/src/services/firebaseConfig');
    expect(firebaseConfig).toMatchObject({
      apiKey: 'test-key', projectId: 'foodmind-d01fc', authDomain: 'foodmind-d01fc.firebaseapp.com',
      appId: '1:347353228551:web:20dcec2e48d64752af51a2', messagingSenderId: '347353228551',
    });
    expect(isFirebaseConfigured()).toBe(true);
  });

  test('without an API key (and no emulator) sign-in is reported as not configured', () => {
    const { isFirebaseConfigured } = require('@foodmind/ui/src/services/firebaseConfig');
    expect(isFirebaseConfigured()).toBe(false);
  });

  test('the emulator needs no real key, and its URL accepts true, host:port or a full URL', () => {
    process.env.EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR = 'true';
    const { authEmulatorUrl, isFirebaseConfigured } = require('@foodmind/ui/src/services/firebaseConfig');
    expect(isFirebaseConfigured()).toBe(true);
    expect(authEmulatorUrl('true')).toBe('http://127.0.0.1:9099');
    expect(authEmulatorUrl('10.0.2.2:9099')).toBe('http://10.0.2.2:9099');
    expect(authEmulatorUrl('https://auth.example.test')).toBe('https://auth.example.test');
    expect(authEmulatorUrl('false')).toBeNull();
    expect(authEmulatorUrl('')).toBeNull();
  });
});

describe('platform initialisation', () => {
  test('React Native keeps the session in AsyncStorage and creates the app and auth once', () => {
    process.env.EXPO_PUBLIC_FIREBASE_API_KEY = 'test-key';
    const { getFirebaseAuth } = require('@foodmind/ui/src/services/firebase.native');
    const first = getFirebaseAuth();
    expect(getFirebaseAuth()).toBe(first);
    expect(appSdk.initializeApp).toHaveBeenCalledTimes(1);
    expect(authSdk.initializeAuth).toHaveBeenCalledTimes(1);
    expect(authSdk.getReactNativePersistence).toHaveBeenCalledWith(expect.objectContaining({ getItem: expect.any(Function), setItem: expect.any(Function) }));
    expect(authSdk.connectAuthEmulator).not.toHaveBeenCalled();
  });

  test('React Native reuses an auth instance that was already initialised (fast refresh)', () => {
    process.env.EXPO_PUBLIC_FIREBASE_API_KEY = 'test-key';
    authSdk.initializeAuth.mockImplementationOnce(() => { throw Object.assign(new Error('x'), { code: 'auth/already-initialized' }); });
    const { getFirebaseAuth } = require('@foodmind/ui/src/services/firebase.native');
    expect(getFirebaseAuth().kind).toBe('default');
  });

  test('the browser uses local persistence', () => {
    process.env.EXPO_PUBLIC_FIREBASE_API_KEY = 'test-key';
    const { getFirebaseAuth } = require('@foodmind/ui/src/services/firebase.web');
    getFirebaseAuth();
    expect(authSdk.getAuth).toHaveBeenCalledTimes(1);
    expect(authSdk.setPersistence).toHaveBeenCalledWith(expect.anything(), authSdk.browserLocalPersistence);
  });

  test('the emulator is connected when configured', () => {
    process.env.EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR = 'true';
    const { getFirebaseAuth } = require('@foodmind/ui/src/services/firebase.web');
    const auth = getFirebaseAuth();
    expect(authSdk.connectAuthEmulator).toHaveBeenCalledWith(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  });
});

describe('mobile auth service wiring', () => {
  test('sign-in reports a service error when Firebase is not configured, without loading the SDK', async () => {
    const { authService } = require('@foodmind/ui/src/services/auth');
    await expect(Promise.resolve().then(() => authService.signIn({ email: 'a@example.com', password: 'secret1' })))
      .rejects.toMatchObject({ kind: 'service' });
    expect(authSdk.initializeAuth).not.toHaveBeenCalled();
    const { hasApiSession, getCachedIdToken } = require('@foodmind/ui/src/services/api');
    expect(hasApiSession()).toBe(false);
    expect(getCachedIdToken()).toBeNull();
  });
});
