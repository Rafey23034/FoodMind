// Platform-neutral Firebase Authentication workflow. The app injects the Firebase `auth` instance, the
// modular SDK functions and the API client, so this file never imports Firebase and is unit-testable.
const AUTH_ERROR_KINDS = ['invalid-credentials', 'email-in-use', 'weak-password', 'network', 'service', 'unknown'];
const AUTH_MESSAGES = {
  'invalid-credentials': 'Email or password is incorrect.',
  'email-in-use': 'An account with this email already exists. Try signing in instead.',
  'weak-password': 'Choose a stronger password with at least 6 characters.',
  network: 'Cannot reach FoodMind. Check your internet connection and try again.',
  service: 'FoodMind sign-in is temporarily unavailable. Please try again in a moment.',
  unknown: 'Something went wrong. Please try again.',
  'profile-required': 'Your account setup was not finished. Create your account again with the same email and password to finish.',
};

class AuthError extends Error {
  constructor(kind, message = AUTH_MESSAGES[kind] || AUTH_MESSAGES.unknown, cause) {
    super(message);
    this.name = 'AuthError';
    this.kind = kind;
    this.cause = cause;
  }
}

const INVALID_CREDENTIAL_CODES = ['auth/invalid-credential', 'auth/invalid-login-credentials', 'auth/wrong-password', 'auth/user-not-found'];
const SERVICE_CODES = ['auth/too-many-requests', 'auth/user-disabled', 'auth/operation-not-allowed', 'auth/invalid-api-key', 'auth/app-not-authorized',
  'auth/internal-error', 'auth/configuration-not-found', 'auth/unauthorized-domain'];

// Turns a Firebase Auth error, an ApiError or anything else into an AuthError with one of the contract kinds.
function toAuthError(error) {
  if (error instanceof AuthError) return error;
  const code = error?.code;
  const status = error?.name === 'ApiError' ? error.status : undefined;
  if (code === 'auth/network-request-failed' || status === 0) return new AuthError('network', undefined, error);
  if (INVALID_CREDENTIAL_CODES.includes(code)) return new AuthError('invalid-credentials', undefined, error);
  if (code === 'auth/email-already-in-use') return new AuthError('email-in-use', undefined, error);
  if (code === 'auth/weak-password') return new AuthError('weak-password', undefined, error);
  if (code === 'auth/invalid-email') return new AuthError('unknown', 'Enter a valid email address.', error);
  if (SERVICE_CODES.includes(code) || status >= 500) return new AuthError('service', undefined, error);
  if (status === 401) return new AuthError('service', 'Your session could not be verified. Please sign in again.', error);
  if (status >= 400 && error.message) return new AuthError('unknown', error.message, error);
  return new AuthError('unknown', undefined, error);
}

const isProfileRequired = error => error?.name === 'ApiError' && error.status === 404 && error.code === 'PROFILE_REQUIRED';

function createAuthService({ auth, fns, api }) {
  let cachedToken = null;

  async function getIdToken(forceRefresh = false) {
    const user = auth.currentUser;
    if (!user) { cachedToken = null; return null; }
    cachedToken = await fns.getIdToken(user, forceRefresh);
    return cachedToken;
  }

  // Keeps the synchronous token (map images) current whenever the SDK refreshes or clears it.
  if (fns.onIdTokenChanged) {
    fns.onIdTokenChanged(auth, async user => {
      try { cachedToken = user ? await fns.getIdToken(user) : null; } catch { cachedToken = null; }
    });
  }

  const quietSignOut = () => Promise.resolve(fns.signOut(auth)).catch(() => {});

  async function createProfile({ name, phone, role }) {
    const { user } = await api.auth.createProfile({ name, ...(phone ? { phone } : {}), role });
    await getIdToken(true); // pick up the role custom claim
    return user;
  }

  // Finishes a registration whose Firebase user exists but whose profile was never created.
  async function resumeRegistration(error, { email, password, profile }) {
    if (error?.code !== 'auth/email-already-in-use') throw error;
    try { await fns.signInWithEmailAndPassword(auth, email, password); } catch { throw error; }
    try { await api.auth.me(); } catch (meError) {
      if (isProfileRequired(meError)) return createProfile(profile);
      throw meError;
    }
    await quietSignOut();
    throw error;
  }

  async function register({ name, email, password, phone, role }) {
    const profile = { name, phone, role };
    try {
      try { await fns.createUserWithEmailAndPassword(auth, email, password); }
      catch (error) { return await resumeRegistration(error, { email, password, profile }); }
      return await createProfile(profile);
    } catch (error) {
      if (auth.currentUser) await quietSignOut();
      throw toAuthError(error);
    }
  }

  async function signIn({ email, password }) {
    try {
      await fns.signInWithEmailAndPassword(auth, email, password);
      const { user } = await api.auth.me();
      return user;
    } catch (error) {
      if (auth.currentUser) await quietSignOut();
      throw isProfileRequired(error) ? new AuthError('profile-required', undefined, error) : toAuthError(error);
    }
  }

  async function signOut() {
    cachedToken = null;
    await fns.signOut(auth);
  }

  // Waits for the SDK to restore its persisted user, then loads the profile from the API.
  // Resolves { status: 'signed-out' | 'profile-required' | 'signed-in', user? }; throws an AuthError for network/service failures.
  async function restore() {
    const firebaseUser = await new Promise(resolve => {
      let unsubscribe;
      let settled = false;
      unsubscribe = fns.onAuthStateChanged(auth, value => {
        if (settled) return;
        settled = true;
        resolve(value);
        unsubscribe?.();
      });
      if (settled) unsubscribe?.();
    });
    if (!firebaseUser) return { status: 'signed-out' };
    try {
      const { user } = await api.auth.me();
      return { status: 'signed-in', user };
    } catch (error) {
      if (isProfileRequired(error)) { await quietSignOut(); return { status: 'profile-required' }; }
      if (error?.name === 'ApiError' && error.status === 401) { await quietSignOut(); return { status: 'signed-out' }; }
      throw toAuthError(error);
    }
  }

  const onAuthChange = listener => fns.onAuthStateChanged(auth, listener);
  const hasUser = () => Boolean(auth.currentUser);

  return { register, signIn, signOut, restore, getIdToken, currentToken: () => cachedToken, hasUser, onAuthChange };
}

module.exports = { AUTH_ERROR_KINDS, AUTH_MESSAGES, AuthError, toAuthError, createAuthService };
