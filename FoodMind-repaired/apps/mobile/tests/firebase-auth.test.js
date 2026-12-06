const { createAuthService, toAuthError, AuthError, AUTH_ERROR_KINDS, AUTH_MESSAGES } = require('@foodmind/core/src/services/firebaseAuth');
const { ApiError } = require('@foodmind/core');

const firebaseError = code => Object.assign(new Error(code), { code });
const apiError = (status, code, message = 'api said no') => new ApiError(message, status, undefined, code);

// A tiny in-memory stand-in for Firebase Auth: an `auth` object plus the modular functions the service is given.
function fakeFirebase({ accounts = {}, signedInAs = null } = {}) {
  const auth = { currentUser: signedInAs ? { uid: `uid-${signedInAs}`, email: signedInAs } : null };
  const listeners = new Set();
  const emit = () => listeners.forEach(listener => listener(auth.currentUser));
  const signInAs = email => { auth.currentUser = { uid: `uid-${email}`, email }; emit(); };
  const fns = {
    createUserWithEmailAndPassword: jest.fn(async (_auth, email, password) => {
      if (accounts[email]) throw firebaseError('auth/email-already-in-use');
      if (password.length < 6) throw firebaseError('auth/weak-password');
      accounts[email] = { password };
      signInAs(email);
    }),
    signInWithEmailAndPassword: jest.fn(async (_auth, email, password) => {
      if (accounts[email]?.password !== password) throw firebaseError('auth/invalid-credential');
      signInAs(email);
    }),
    signOut: jest.fn(async () => { auth.currentUser = null; emit(); }),
    onAuthStateChanged: jest.fn((_auth, listener) => {
      listeners.add(listener);
      Promise.resolve().then(() => listeners.has(listener) && listener(auth.currentUser));
      return () => listeners.delete(listener);
    }),
    onIdTokenChanged: jest.fn(),
    getIdToken: jest.fn(async (user, force) => `${user.uid}:${force ? 'fresh' : 'cached'}`),
  };
  return { auth, fns, accounts, signInAs };
}

function fakeApi(profiles = {}) {
  const state = { api: null, firebase: null };
  state.api = {
    auth: {
      createProfile: jest.fn(async body => {
        const email = state.firebase.auth.currentUser.email;
        profiles[email] = { id: state.firebase.auth.currentUser.uid, email, ...body, approvalStatus: body.role === 'customer' ? 'approved' : 'pending' };
        return { user: profiles[email] };
      }),
      me: jest.fn(async () => {
        const profile = profiles[state.firebase.auth.currentUser?.email];
        if (!profile) throw apiError(404, 'PROFILE_REQUIRED');
        return { user: profile };
      }),
    },
  };
  return state;
}

function setup({ accounts, signedInAs, profiles } = {}) {
  const firebase = fakeFirebase({ accounts, signedInAs });
  const holder = fakeApi(profiles);
  holder.firebase = firebase;
  const service = createAuthService({ auth: firebase.auth, fns: firebase.fns, api: holder.api });
  return { service, ...firebase, api: holder.api };
}

const newAccount = { name: 'Ayesha', email: 'ayesha@example.com', password: 'secret1', phone: '03001234567', role: 'customer' };

describe('register', () => {
  test('creates the Firebase user, then the profile, then force-refreshes the token for the role claim', async () => {
    const { service, fns, api } = setup();
    const user = await service.register(newAccount);

    expect(fns.createUserWithEmailAndPassword).toHaveBeenCalledWith(expect.anything(), 'ayesha@example.com', 'secret1');
    expect(api.auth.createProfile).toHaveBeenCalledWith({ name: 'Ayesha', phone: '03001234567', role: 'customer' });
    expect(user).toMatchObject({ id: 'uid-ayesha@example.com', role: 'customer', approvalStatus: 'approved' });
    expect(fns.getIdToken).toHaveBeenLastCalledWith(expect.objectContaining({ email: 'ayesha@example.com' }), true);
    expect(service.currentToken()).toBe('uid-ayesha@example.com:fresh');
    const order = [fns.createUserWithEmailAndPassword, api.auth.createProfile].map(mock => mock.mock.invocationCallOrder[0]);
    expect(order[0]).toBeLessThan(order[1]);
  });

  test('partners start as pending approval and the phone is optional', async () => {
    const { service, api } = setup();
    const user = await service.register({ name: 'Owner', email: 'owner@example.com', password: 'secret1', role: 'partner' });
    expect(api.auth.createProfile).toHaveBeenCalledWith({ name: 'Owner', role: 'partner' });
    expect(user.approvalStatus).toBe('pending');
  });

  test('an email that already has a profile is reported as email-in-use and is not left signed in', async () => {
    const { service, auth, api } = setup({ accounts: { 'ayesha@example.com': { password: 'secret1' } }, profiles: { 'ayesha@example.com': { id: 'u', role: 'customer' } } });
    await expect(service.register(newAccount)).rejects.toMatchObject({ kind: 'email-in-use', message: AUTH_MESSAGES['email-in-use'] });
    expect(api.auth.createProfile).not.toHaveBeenCalled();
    expect(auth.currentUser).toBeNull();
  });

  test('an email owned by someone else (different password) is email-in-use without any API call', async () => {
    const { service, api } = setup({ accounts: { 'ayesha@example.com': { password: 'another-password' } } });
    await expect(service.register(newAccount)).rejects.toMatchObject({ kind: 'email-in-use' });
    expect(api.auth.createProfile).not.toHaveBeenCalled();
    expect(api.auth.me).not.toHaveBeenCalled();
  });

  test('a registration that stopped before the profile existed is finished by registering again', async () => {
    const { service, api } = setup({ accounts: { 'ayesha@example.com': { password: 'secret1' } } });
    const user = await service.register(newAccount);
    expect(api.auth.createProfile).toHaveBeenCalledTimes(1);
    expect(user).toMatchObject({ email: 'ayesha@example.com', role: 'customer' });
  });

  test('a weak password is reported as weak-password', async () => {
    const { service } = setup();
    await expect(service.register({ ...newAccount, password: '123' })).rejects.toMatchObject({ kind: 'weak-password' });
  });

  test('a network failure is reported as network', async () => {
    const { service, fns } = setup();
    fns.createUserWithEmailAndPassword.mockRejectedValueOnce(firebaseError('auth/network-request-failed'));
    await expect(service.register(newAccount)).rejects.toMatchObject({ kind: 'network', message: AUTH_MESSAGES.network });
  });

  test('if the profile cannot be created the half-made session is signed out and the cause is reported', async () => {
    const { service, auth, api } = setup();
    api.auth.createProfile.mockRejectedValueOnce(apiError(0, undefined, 'Cannot reach FoodMind.'));
    await expect(service.register(newAccount)).rejects.toMatchObject({ kind: 'network' });
    expect(auth.currentUser).toBeNull();
  });

  test('a profile conflict (role already set) keeps the server message', async () => {
    const { service, api } = setup();
    api.auth.createProfile.mockRejectedValueOnce(apiError(409, 'ROLE_ALREADY_SET', 'Role is already set.'));
    await expect(service.register(newAccount)).rejects.toMatchObject({ kind: 'unknown', message: 'Role is already set.' });
  });
});

describe('signIn', () => {
  const accounts = { 'ayesha@example.com': { password: 'secret1' } };
  const profiles = { 'ayesha@example.com': { id: 'uid-ayesha@example.com', email: 'ayesha@example.com', role: 'customer', approvalStatus: 'approved' } };

  test('signs in with Firebase and loads the profile from /auth/me', async () => {
    const { service, api } = setup({ accounts, profiles });
    await expect(service.signIn({ email: 'ayesha@example.com', password: 'secret1' })).resolves.toMatchObject({ role: 'customer' });
    expect(api.auth.me).toHaveBeenCalledTimes(1);
  });

  test('wrong credentials are invalid-credentials and never reach the API', async () => {
    const { service, api } = setup({ accounts, profiles });
    await expect(service.signIn({ email: 'ayesha@example.com', password: 'wrong!!' })).rejects.toMatchObject({ kind: 'invalid-credentials', message: 'Email or password is incorrect.' });
    expect(api.auth.me).not.toHaveBeenCalled();
  });

  test('no connection is network, not invalid-credentials', async () => {
    const { service, fns } = setup({ accounts, profiles });
    fns.signInWithEmailAndPassword.mockRejectedValueOnce(firebaseError('auth/network-request-failed'));
    await expect(service.signIn({ email: 'ayesha@example.com', password: 'secret1' })).rejects.toMatchObject({ kind: 'network' });
  });

  test('an unreachable API after a good Firebase sign-in is network and signs the user out again', async () => {
    const { service, auth, api } = setup({ accounts, profiles });
    api.auth.me.mockRejectedValueOnce(apiError(0, undefined, 'Cannot reach FoodMind.'));
    await expect(service.signIn({ email: 'ayesha@example.com', password: 'secret1' })).rejects.toMatchObject({ kind: 'network' });
    expect(auth.currentUser).toBeNull();
  });

  test('server errors and throttling are service failures', async () => {
    const { service, api, fns } = setup({ accounts, profiles });
    api.auth.me.mockRejectedValueOnce(apiError(503, undefined, 'down'));
    await expect(service.signIn({ email: 'ayesha@example.com', password: 'secret1' })).rejects.toMatchObject({ kind: 'service' });
    fns.signInWithEmailAndPassword.mockRejectedValueOnce(firebaseError('auth/too-many-requests'));
    await expect(service.signIn({ email: 'ayesha@example.com', password: 'secret1' })).rejects.toMatchObject({ kind: 'service' });
  });

  test('a valid account without a profile asks the user to finish registration', async () => {
    const { service, auth } = setup({ accounts, profiles: {} });
    await expect(service.signIn({ email: 'ayesha@example.com', password: 'secret1' })).rejects.toMatchObject({ kind: 'profile-required', message: AUTH_MESSAGES['profile-required'] });
    expect(auth.currentUser).toBeNull();
  });
});

describe('restore', () => {
  const profiles = { 'ayesha@example.com': { id: 'uid-ayesha@example.com', email: 'ayesha@example.com', role: 'customer' } };

  test('nobody persisted: signed-out, and the API is not called', async () => {
    const { service, api } = setup();
    await expect(service.restore()).resolves.toEqual({ status: 'signed-out' });
    expect(api.auth.me).not.toHaveBeenCalled();
  });

  test('a persisted user with a profile is signed-in', async () => {
    const { service, fns } = setup({ signedInAs: 'ayesha@example.com', profiles });
    await expect(service.restore()).resolves.toEqual({ status: 'signed-in', user: profiles['ayesha@example.com'] });
    expect(fns.signOut).not.toHaveBeenCalled();
  });

  test('a persisted user without a profile (PROFILE_REQUIRED) is signed out of Firebase', async () => {
    const { service, auth } = setup({ signedInAs: 'ayesha@example.com', profiles: {} });
    await expect(service.restore()).resolves.toEqual({ status: 'profile-required' });
    expect(auth.currentUser).toBeNull();
  });

  test('a rejected token (401 after refresh) is signed-out', async () => {
    const { service, api, auth } = setup({ signedInAs: 'ayesha@example.com', profiles });
    api.auth.me.mockRejectedValueOnce(apiError(401, 'UNAUTHENTICATED'));
    await expect(service.restore()).resolves.toEqual({ status: 'signed-out' });
    expect(auth.currentUser).toBeNull();
  });

  test('an offline restore throws a network AuthError and keeps the Firebase session for a retry', async () => {
    const { service, api, auth } = setup({ signedInAs: 'ayesha@example.com', profiles });
    api.auth.me.mockRejectedValueOnce(apiError(0, undefined, 'offline'));
    await expect(service.restore()).rejects.toBeInstanceOf(AuthError);
    expect(auth.currentUser).not.toBeNull();
  });

  test('the restore listener detaches after the first state', async () => {
    const { service, fns } = setup();
    await service.restore();
    expect(fns.onAuthStateChanged).toHaveBeenCalledTimes(1);
  });
});

describe('tokens', () => {
  test('getIdToken follows the current user and can force a refresh', async () => {
    const { service, signInAs, fns } = setup();
    await expect(service.getIdToken()).resolves.toBeNull();
    signInAs('a@example.com');
    await expect(service.getIdToken()).resolves.toBe('uid-a@example.com:cached');
    await expect(service.getIdToken(true)).resolves.toBe('uid-a@example.com:fresh');
    expect(fns.getIdToken).toHaveBeenLastCalledWith(expect.objectContaining({ uid: 'uid-a@example.com' }), true);
  });

  test('signing out clears the cached token', async () => {
    const { service, signInAs } = setup();
    signInAs('a@example.com');
    await service.getIdToken();
    expect(service.currentToken()).toBeTruthy();
    await service.signOut();
    expect(service.currentToken()).toBeNull();
    expect(service.hasUser()).toBe(false);
  });

  test('SDK token changes keep the synchronous token current', async () => {
    const { service, fns } = setup();
    const listener = fns.onIdTokenChanged.mock.calls[0][1];
    await listener({ uid: 'uid-z' });
    expect(service.currentToken()).toBe('uid-z:cached');
    await listener(null);
    expect(service.currentToken()).toBeNull();
  });
});

describe('error mapping', () => {
  test.each([
    ['auth/invalid-credential', 'invalid-credentials'],
    ['auth/wrong-password', 'invalid-credentials'],
    ['auth/user-not-found', 'invalid-credentials'],
    ['auth/email-already-in-use', 'email-in-use'],
    ['auth/weak-password', 'weak-password'],
    ['auth/network-request-failed', 'network'],
    ['auth/too-many-requests', 'service'],
    ['auth/user-disabled', 'service'],
    ['auth/something-new', 'unknown'],
  ])('%s becomes %s with a user-facing message', (code, kind) => {
    const error = toAuthError(firebaseError(code));
    expect(error).toBeInstanceOf(AuthError);
    expect(error.kind).toBe(kind);
    expect(AUTH_ERROR_KINDS).toContain(error.kind);
    expect(error.message.length).toBeGreaterThan(10);
  });

  test('API failures map by status and plain errors are unknown', () => {
    expect(toAuthError(apiError(0)).kind).toBe('network');
    expect(toAuthError(apiError(500)).kind).toBe('service');
    expect(toAuthError(apiError(401)).kind).toBe('service');
    expect(toAuthError(apiError(400, undefined, 'Name is required')).message).toBe('Name is required');
    expect(toAuthError(new Error('boom')).kind).toBe('unknown');
    expect(toAuthError(undefined).kind).toBe('unknown');
  });

  test('each of the three failure families has a different message', () => {
    const messages = new Set(['invalid-credentials', 'network', 'service'].map(kind => AUTH_MESSAGES[kind]));
    expect(messages.size).toBe(3);
  });
});
