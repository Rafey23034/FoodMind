import { configureStore } from '@reduxjs/toolkit';
import { reducer as auth, selectHasApiSession } from '@foodmind/core/src/redux/authSlice';
import { reducer as cart, addItem } from '@foodmind/core/src/redux/cartSlice';
import { reducer as orders, mergeOrders } from '@foodmind/core/src/redux/ordersSlice';
import { reducer as addresses } from '@foodmind/core/src/redux/addressesSlice';
import { reducer as menu } from '@foodmind/core/src/redux/menuSlice';
import { reducer as customer } from '@foodmind/core/src/redux/customerSlice';
import { reducer as partner } from '@foodmind/core/src/redux/partnerSlice';
import { reducer as rider } from '@foodmind/core/src/redux/riderSlice';
import { configureCoreRedux } from '@foodmind/core/src/redux/deps';
import { registerWithPassword, restoreSession, signInWithPassword, signOut, startSession, watchAuthState } from '@foodmind/core/src/redux/session';
import { dishes, makeCartItem } from '@foodmind/ui/src/data/catalog';

const makeStore = () => configureStore({ reducer: { auth, cart, orders, addresses, menu, customer, partner, rider } });

const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};
const customerProfile = { id: 'uid-1', name: 'Ayesha', email: 'ayesha@example.com', role: 'customer', phone: '0300', avatarUrl: null, approvalStatus: 'approved' };
const riderProfile = { id: 'uid-2', name: 'Rida', email: 'rida@example.com', role: 'rider', approvalStatus: 'pending' };
const order = (id, email) => ({ id, customerEmail: email, restaurant: 'Urban Bites', status: 'Confirmed', items: [makeCartItem(dishes[0])], createdAt: '2026-11-01T00:00:00.000Z' });

let service;
let signedIn;
beforeEach(() => {
  signedIn = false;
  let authListener = null;
  service = {
    signIn: jest.fn(async () => customerProfile),
    register: jest.fn(async ({ role }) => (role === 'rider' ? riderProfile : customerProfile)),
    signOut: jest.fn(async () => {}),
    restore: jest.fn(async () => ({ status: 'signed-out' })),
    onAuthChange: jest.fn(listener => { authListener = listener; return () => {}; }),
    emitAuth: value => authListener?.(value),
  };
  configureCoreRedux({ authService: service, hasApiSession: () => signedIn, api: {}, ApiError: Error });
});

const failing = (kind, message) => Object.assign(new Error(message), { kind });

describe('signInWithPassword', () => {
  test('a successful sign-in stores only the serializable profile (no token or password)', async () => {
    const store = makeStore();
    const result = await store.dispatch(signInWithPassword('  Ayesha@Example.com ', 'secret1'));

    expect(service.signIn).toHaveBeenCalledWith({ email: 'ayesha@example.com', password: 'secret1' });
    expect(result).toMatchObject({ success: true });
    expect(store.getState().auth.user).toEqual({ id: 'uid-1', name: 'Ayesha', email: 'ayesha@example.com', role: 'customer', phone: '0300', approvalStatus: 'approved' });
    expect(selectHasApiSession(store.getState())).toBe(true);
    expect(JSON.stringify(store.getState())).not.toMatch(/secret1|accessToken|refreshToken/);
  });

  test.each([
    ['invalid-credentials', 'Email or password is incorrect.'],
    ['network', 'Cannot reach FoodMind.'],
    ['service', 'FoodMind sign-in is temporarily unavailable.'],
  ])('a %s failure resolves with its own kind and message and leaves nobody signed in', async (kind, message) => {
    service.signIn.mockRejectedValueOnce(failing(kind, message));
    const store = makeStore();
    await expect(store.dispatch(signInWithPassword('a@example.com', 'secret1'))).resolves.toEqual({ success: false, kind, message });
    expect(store.getState().auth.user).toBeNull();
  });

  test('an unexpected error becomes an unknown failure instead of throwing', async () => {
    service.signIn.mockRejectedValueOnce(new Error('boom'));
    const result = await makeStore().dispatch(signInWithPassword('a@example.com', 'secret1'));
    expect(result).toMatchObject({ success: false, kind: 'unknown' });
  });

  test('a sign-in that finishes after sign-out is ignored and Firebase is signed out again', async () => {
    const pending = deferred();
    service.signIn.mockReturnValueOnce(pending.promise);
    const store = makeStore();
    const attempt = store.dispatch(signInWithPassword('a@example.com', 'secret1'));
    await store.dispatch(signOut());
    service.signOut.mockClear();
    pending.resolve(customerProfile);

    await expect(attempt).resolves.toMatchObject({ success: false, kind: 'cancelled' });
    expect(store.getState().auth.user).toBeNull();
    expect(service.signOut).toHaveBeenCalledTimes(1);
  });
});

describe('registerWithPassword', () => {
  test('registers, signs the new account in and prepares the role data', async () => {
    const store = makeStore();
    const result = await store.dispatch(registerWithPassword({ name: 'Rida', email: 'Rida@Example.com', password: 'secret1', phone: '0301' }, 'rider'));

    expect(service.register).toHaveBeenCalledWith({ name: 'Rida', email: 'rida@example.com', password: 'secret1', phone: '0301', role: 'rider' });
    expect(result).toMatchObject({ success: true, signedIn: true, email: 'rida@example.com' });
    expect(store.getState().auth.user).toMatchObject({ role: 'rider', approvalStatus: 'pending' });
    // No rider data is invented at sign-in: the account fills in from the API (see rewire-data-layer tests).
    expect(store.getState().rider.byUser['rida@example.com']).toBeUndefined();
  });

  test('email-in-use and weak-password failures keep their kinds', async () => {
    const store = makeStore();
    service.register.mockRejectedValueOnce(failing('email-in-use', 'exists'));
    await expect(store.dispatch(registerWithPassword({ name: 'A', email: 'a@example.com', password: 'secret1' }, 'customer'))).resolves.toEqual({ success: false, kind: 'email-in-use', message: 'exists' });
    service.register.mockRejectedValueOnce(failing('weak-password', 'weak'));
    await expect(store.dispatch(registerWithPassword({ name: 'A', email: 'a@example.com', password: '123' }, 'customer'))).resolves.toMatchObject({ success: false, kind: 'weak-password' });
    expect(store.getState().auth.user).toBeNull();
  });
});

describe('signOut and account switching', () => {
  test('sign-out clears the profile and the shared orders cache, keeps each account\'s cart apart, and ends the Firebase session', async () => {
    const store = makeStore();
    await store.dispatch(signInWithPassword('ayesha@example.com', 'secret1'));
    store.dispatch(addItem(makeCartItem(dishes[0], 2)));
    store.dispatch(mergeOrders([order('o1', 'ayesha@example.com')]));

    await store.dispatch(signOut());

    expect(service.signOut).toHaveBeenCalledTimes(1);
    expect(store.getState().auth.user).toBeNull();
    expect(store.getState().orders.items).toEqual([]);
    expect(store.getState().cart.items).toEqual([]);
    expect(store.getState().cart.byUser['ayesha@example.com']).toHaveLength(1);
  });

  test('sign-out still clears the app if Firebase fails to sign out', async () => {
    const store = makeStore();
    store.dispatch(startSession(customerProfile));
    service.signOut.mockRejectedValueOnce(new Error('network'));
    await expect(store.dispatch(signOut())).resolves.toBeUndefined();
    expect(store.getState().auth.user).toBeNull();
  });

  test('switching to a different account drops the previous account\'s orders', () => {
    const store = makeStore();
    store.dispatch(startSession(customerProfile));
    store.dispatch(mergeOrders([order('o1', 'ayesha@example.com')]));
    store.dispatch(startSession({ ...customerProfile, id: 'uid-9', email: 'bilal@example.com', name: 'Bilal' }));
    expect(store.getState().orders.items).toEqual([]);
    expect(store.getState().auth.user.email).toBe('bilal@example.com');
  });

  test('startSession keeps only profile fields, even if a caller passes tokens or passwords', () => {
    const store = makeStore();
    store.dispatch(startSession({ ...customerProfile, accessToken: 'a', refreshToken: 'r', password: 'p', idToken: 'i' }));
    expect(Object.keys(store.getState().auth.user).sort()).toEqual(['approvalStatus', 'email', 'id', 'name', 'phone', 'role']);
  });

  test('a customer data sync that finishes after sign-out does not repopulate the caches', async () => {
    const pendingOrders = deferred();
    signedIn = true;
    configureCoreRedux({ api: {
      addresses: { list: jest.fn(async () => ({ addresses: [] })) },
      orders: { list: jest.fn(() => pendingOrders.promise) },
    } });
    const store = makeStore();
    store.dispatch(startSession(customerProfile));
    await store.dispatch(signOut());
    pendingOrders.resolve({ orders: [{ id: '5', customerEmail: 'ayesha@example.com', restaurant: 'Urban Bites', status: 'Confirmed', items: [] }] });
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(store.getState().orders.items).toEqual([]);
  });

  test('if Firebase ends the session itself (revoked, signed out elsewhere) the app signs out too', async () => {
    const store = makeStore();
    await store.dispatch(signInWithPassword('ayesha@example.com', 'secret1'));
    store.dispatch(mergeOrders([order('o1', 'ayesha@example.com')]));
    store.dispatch(watchAuthState());

    service.emitAuth(customerProfile); // still signed in: nothing happens
    expect(store.getState().auth.user).not.toBeNull();
    service.emitAuth(null);
    expect(store.getState().auth.user).toBeNull();
    expect(store.getState().orders.items).toEqual([]);
  });
});

describe('restoreSession', () => {
  test('a restored Firebase session becomes the signed-in profile', async () => {
    service.restore.mockResolvedValueOnce({ status: 'signed-in', user: customerProfile });
    const store = makeStore();
    await expect(store.dispatch(restoreSession())).resolves.toMatchObject({ status: 'signed-in' });
    expect(store.getState().auth.user).toMatchObject({ id: 'uid-1', role: 'customer' });
  });

  test.each(['signed-out', 'profile-required'])('%s leaves the app signed out with no orders in memory', async status => {
    service.restore.mockResolvedValueOnce({ status });
    const store = makeStore();
    store.dispatch(mergeOrders([order('o1', 'ayesha@example.com')]));
    await expect(store.dispatch(restoreSession())).resolves.toMatchObject({ status });
    expect(store.getState().auth.user).toBeNull();
    expect(store.getState().orders.items).toEqual([]);
  });

  test('a network or service failure while restoring resolves with an error and does not throw', async () => {
    service.restore.mockRejectedValueOnce(failing('network', 'offline'));
    const result = await makeStore().dispatch(restoreSession());
    expect(result).toEqual({ status: 'error', error: { success: false, kind: 'network', message: 'offline' } });
  });

  test('a restore result that arrives after sign-out is ignored (stale)', async () => {
    const pending = deferred();
    service.restore.mockReturnValueOnce(pending.promise);
    const store = makeStore();
    const restoring = store.dispatch(restoreSession());
    await store.dispatch(signOut());
    pending.resolve({ status: 'signed-in', user: customerProfile });

    await expect(restoring).resolves.toEqual({ status: 'stale' });
    expect(store.getState().auth.user).toBeNull();
  });

  test('a restore result that arrives after a newer sign-in is ignored (stale)', async () => {
    const pending = deferred();
    service.restore.mockReturnValueOnce(pending.promise);
    const store = makeStore();
    const restoring = store.dispatch(restoreSession());
    await store.dispatch(signInWithPassword('rida@example.com', 'secret1'));
    service.signIn.mockClear();
    pending.resolve({ status: 'signed-in', user: riderProfile });

    await expect(restoring).resolves.toEqual({ status: 'stale' });
    expect(store.getState().auth.user.email).toBe('ayesha@example.com');
  });
});
