jest.mock('firebase/app', () => ({ getApps: jest.fn(() => []), getApp: jest.fn(), initializeApp: jest.fn(config => ({ name: '[DEFAULT]', options: config })) }));
jest.mock('firebase/auth', () => ({
  getAuth: jest.fn(app => ({ app })), initializeAuth: jest.fn(app => ({ app })), getReactNativePersistence: jest.fn(() => ({})),
  browserLocalPersistence: {}, setPersistence: jest.fn(() => Promise.resolve()), connectAuthEmulator: jest.fn(),
}));
jest.mock('firebase/firestore', () => ({
  collection: jest.fn((db, path) => ({ kind: 'collection', path })),
  collectionGroup: jest.fn((db, path) => ({ kind: 'group', path })),
  documentId: jest.fn(() => ({ kind: 'documentId' })),
  where: jest.fn((field, op, value) => ({ kind: 'where', field, op, value })),
  orderBy: jest.fn((field, direction) => ({ kind: 'orderBy', field, direction })),
  limit: jest.fn(count => ({ kind: 'limit', count })),
  query: jest.fn((base, ...constraints) => ({ kind: 'query', base, constraints })),
  onSnapshot: jest.fn(),
  initializeFirestore: jest.fn((app, settings) => ({ app, settings, kind: 'initialized' })),
  getFirestore: jest.fn(app => ({ app, kind: 'default' })),
  memoryLocalCache: jest.fn(() => ({ kind: 'memory' })),
  connectFirestoreEmulator: jest.fn(),
}));

let sdk;

beforeEach(() => {
  jest.resetModules();
  sdk = require('firebase/firestore');
  jest.clearAllMocks();
  delete process.env.EXPO_PUBLIC_FIRESTORE_EMULATOR;
  delete process.env.EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR;
  process.env.EXPO_PUBLIC_FIREBASE_API_KEY = 'test-key';
});

describe('query building', () => {
  test('translates a plain spec into SDK constraints (document id, ordering, limit)', () => {
    const { buildQuery } = require('@foodmind/ui/src/services/firestoreAdapter');
    const db = { name: 'db' };
    buildQuery(db, { path: 'orders', where: [{ field: 'customerId', op: '==', value: 'u1' }, { field: '__name__', op: '==', value: 'o1' }], orderBy: [{ field: 'createdAt', direction: 'desc' }], limit: 5 });
    expect(sdk.collection).toHaveBeenCalledWith(db, 'orders');
    expect(sdk.where).toHaveBeenNthCalledWith(1, 'customerId', '==', 'u1');
    expect(sdk.where).toHaveBeenNthCalledWith(2, { kind: 'documentId' }, '==', 'o1');
    expect(sdk.orderBy).toHaveBeenCalledWith('createdAt', 'desc');
    expect(sdk.limit).toHaveBeenCalledWith(5);
    expect(sdk.query).toHaveBeenCalledWith({ kind: 'collection', path: 'orders' }, expect.objectContaining({ kind: 'where' }), expect.objectContaining({ kind: 'where' }), expect.objectContaining({ kind: 'orderBy' }), expect.objectContaining({ kind: 'limit' }));
  });

  test('a spec without constraints reads the whole collection, and group specs use collectionGroup', () => {
    const { buildQuery } = require('@foodmind/ui/src/services/firestoreAdapter');
    expect(buildQuery({}, { path: 'restaurants' })).toEqual({ kind: 'collection', path: 'restaurants' });
    expect(buildQuery({}, { path: 'menuItems', group: true }).kind).toBe('group');
  });
});

describe('adapter subscription', () => {
  test('hands the manager plain documents, cache metadata and errors, and returns the SDK unsubscribe', () => {
    const { createFirestoreAdapter } = require('@foodmind/ui/src/services/firestoreAdapter');
    const unsubscribe = jest.fn();
    sdk.onSnapshot.mockImplementation((target, options, next, error) => { sdk.onSnapshot.handlers = { next, error }; return unsubscribe; });

    const onNext = jest.fn();
    const onError = jest.fn();
    const stop = createFirestoreAdapter({}).subscribe({ path: 'orders' }, { onNext, onError });
    expect(sdk.onSnapshot).toHaveBeenCalledWith(expect.anything(), { includeMetadataChanges: true }, expect.any(Function), expect.any(Function));
    expect(stop).toBe(unsubscribe);

    const data = jest.fn(() => ({ status: 'placed' }));
    sdk.onSnapshot.handlers.next({ docs: [{ id: 'o1', data }], metadata: { fromCache: true, hasPendingWrites: false } });
    expect(data).toHaveBeenCalledWith({ serverTimestamps: 'estimate' });
    expect(onNext).toHaveBeenCalledWith([{ id: 'o1', data: { status: 'placed' } }], { fromCache: true, hasPendingWrites: false });

    sdk.onSnapshot.handlers.error(Object.assign(new Error('denied'), { code: 'permission-denied', stack: 'secret' }));
    expect(onError).toHaveBeenCalledWith({ code: 'permission-denied', message: 'denied' });
  });
});

describe('platform initialisation', () => {
  test('React Native uses the in-memory cache with long-polling detection and shares the auth app', () => {
    const { getFirestoreAdapter, getFirestoreDb } = require('@foodmind/ui/src/services/firestore.native');
    const db = getFirestoreDb();
    expect(getFirestoreDb()).toBe(db);
    expect(getFirestoreAdapter()).toBe(getFirestoreAdapter());
    expect(sdk.initializeFirestore).toHaveBeenCalledTimes(1);
    expect(sdk.initializeFirestore).toHaveBeenCalledWith(expect.objectContaining({ name: '[DEFAULT]' }), { localCache: { kind: 'memory' }, experimentalAutoDetectLongPolling: true });
    expect(require('firebase/auth').initializeAuth).toHaveBeenCalledTimes(1);
    expect(sdk.connectFirestoreEmulator).not.toHaveBeenCalled();
  });

  test('the browser uses the in-memory cache too (no IndexedDB left behind on shared devices)', () => {
    const { getFirestoreDb } = require('@foodmind/ui/src/services/firestore.web');
    getFirestoreDb();
    expect(sdk.initializeFirestore).toHaveBeenCalledWith(expect.anything(), { localCache: { kind: 'memory' } });
    expect(require('firebase/auth').getAuth).toHaveBeenCalledTimes(1);
  });

  test('the fallback entry initialises like the browser', () => {
    const { getFirestoreDb } = require('@foodmind/ui/src/services/firestore');
    expect(getFirestoreDb().kind).toBe('initialized');
  });

  test('fast refresh: an already initialised Firestore is reused', () => {
    sdk.initializeFirestore.mockImplementationOnce(() => { throw Object.assign(new Error('already'), { code: 'failed-precondition' }); });
    const { getFirestoreDb } = require('@foodmind/ui/src/services/firestore.web');
    expect(getFirestoreDb().kind).toBe('default');
  });

  test('other initialisation errors are not swallowed', () => {
    sdk.initializeFirestore.mockImplementationOnce(() => { throw Object.assign(new Error('boom'), { code: 'internal' }); });
    const { getFirestoreDb } = require('@foodmind/ui/src/services/firestore.web');
    expect(() => getFirestoreDb()).toThrow('boom');
  });

  test('the emulator is connected when configured, accepting true, host:port and URLs', () => {
    process.env.EXPO_PUBLIC_FIRESTORE_EMULATOR = '10.0.2.2:8085';
    const { getFirestoreDb } = require('@foodmind/ui/src/services/firestore.web');
    const db = getFirestoreDb();
    expect(sdk.connectFirestoreEmulator).toHaveBeenCalledWith(db, '10.0.2.2', 8085);

    const { firestoreEmulatorTarget } = require('@foodmind/ui/src/services/firestoreConfig');
    expect(firestoreEmulatorTarget('true')).toEqual({ host: '127.0.0.1', port: 8080 });
    expect(firestoreEmulatorTarget('http://192.168.1.20:8081/')).toEqual({ host: '192.168.1.20', port: 8081 });
    expect(firestoreEmulatorTarget('localhost')).toEqual({ host: 'localhost', port: 8080 });
    expect(firestoreEmulatorTarget('false')).toBeNull();
    expect(firestoreEmulatorTarget('')).toBeNull();
  });
});
