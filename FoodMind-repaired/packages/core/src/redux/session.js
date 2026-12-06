const { login, logout, resetUserData } = require('./authSlice');
const { syncCustomerData, syncPartnerData, syncRiderData } = require('./apiThunks');
const { userKey } = require('./userKey');
const { coreDep } = require('./deps');

// Only these profile fields ever reach Redux, so a token or password can never be stored by accident.
const PROFILE_FIELDS = ['id', 'name', 'email', 'role', 'phone', 'avatarUrl', 'approvalStatus'];
const profileFrom = user => Object.fromEntries(PROFILE_FIELDS.filter(field => user[field] != null).map(field => [field, user[field]]));

// Every auth operation takes a ticket; a result whose ticket is no longer current was superseded
// (sign-out, another sign-in, a newer restore) and must not touch state.
let sequence = 0;
let latestOperation = 'idle';
let interactiveTicket = null;
const begin = operation => { latestOperation = operation; return ++sequence; };
const isStale = ticket => ticket !== sequence;
const failure = error => ({ success: false, kind: error?.kind || 'unknown', message: error?.message || 'Something went wrong. Please try again.' });
const swallow = promise => Promise.resolve(promise).catch(() => {});

// Starts a session for a signed-in profile, merging saved customer details and preparing role data.
function startSession(user) {
  return (dispatch, getState) => {
    if (!user?.email || !user?.role) return;
    const profile = profileFrom(user);
    const previous = getState().auth.user;
    // Every per-user cache is cleared when a different account signs in, so one account never inherits another's rows.
    if (previous && (previous.id !== profile.id || userKey(previous) !== userKey(profile))) dispatch(resetUserData());

    const saved = getState().customer?.byUser?.[userKey(profile)]?.profile || {};
    // Name and phone come from the server profile; only the device-local photo and saved location are merged in.
    const { location, photo } = saved;
    const details = profile.role === 'customer' ? Object.fromEntries(Object.entries({ location, photo }).filter(([, value]) => value)) : {};
    dispatch(login({ ...profile, ...details }));
    if (!coreDep('hasApiSession')()) return;
    if (profile.role === 'customer') dispatch(syncCustomerData());
    if (profile.role === 'partner') dispatch(syncPartnerData());
    if (profile.role === 'rider') dispatch(syncRiderData());
  };
}

let watchedService = null;
// Signs the app out if Firebase ends the session itself (revoked, disabled, signed out in another tab). Watches each service once.
function watchAuthState() {
  return (dispatch, getState) => {
    const service = coreDep('authService');
    if (watchedService === service || !service.onAuthChange) return;
    watchedService = service;
    service.onAuthChange(firebaseUser => {
      const current = getState().auth.user;
      if (!current || (interactiveTicket !== null && interactiveTicket === sequence)) return;
      if (firebaseUser && (firebaseUser.uid || firebaseUser.id) === current.id) return;
      if (firebaseUser) { dispatch(logout()); dispatch(resetUserData()); dispatch(restoreSession()); return; }
      begin('signOut');
      dispatch(logout());
      dispatch(resetUserData());
    });
  };
}

// Resolves { success: true, user } or { success: false, kind, message } (kind is an AUTH_ERROR_KINDS value or 'cancelled').
function signInWithPassword(email, password) {
  return async dispatch => {
    const ticket = begin('signIn');
    interactiveTicket = ticket;
    try {
      const user = await coreDep('authService').signIn({ email: String(email).trim().toLowerCase(), password });
      if (isStale(ticket)) {
        if (latestOperation === 'signOut') await swallow(coreDep('authService').signOut());
        return { success: false, kind: 'cancelled', message: 'Sign-in was cancelled.' };
      }
      dispatch(startSession(user));
      dispatch(watchAuthState());
      return { success: true, user: profileFrom(user) };
    } catch (error) {
      return failure(error);
    } finally {
      if (interactiveTicket === ticket) interactiveTicket = null;
    }
  };
}

// Creates the Firebase account and profile, then signs the new user in. Resolves like signInWithPassword plus { email, signedIn }.
function registerWithPassword(account, role) {
  return async dispatch => {
    const ticket = begin('register');
    interactiveTicket = ticket;
    try {
      const user = await coreDep('authService').register({
        name: account.name, email: String(account.email).trim().toLowerCase(), password: account.password, phone: account.phone, role,
      });
      if (isStale(ticket)) {
        if (latestOperation === 'signOut') await swallow(coreDep('authService').signOut());
        return { success: false, kind: 'cancelled', message: 'Registration was cancelled.' };
      }
      dispatch(startSession(user));
      dispatch(watchAuthState());
      return { success: true, signedIn: true, email: user.email, user: profileFrom(user) };
    } catch (error) {
      return failure(error);
    } finally {
      if (interactiveTicket === ticket) interactiveTicket = null;
    }
  };
}

// Clears the Redux session and per-user shared caches immediately, then ends the Firebase session.
function signOut() {
  return async dispatch => {
    begin('signOut');
    dispatch(logout());
    dispatch(resetUserData());
    await swallow(coreDep('authService').signOut());
  };
}

// Restores the persisted Firebase session and its API profile at startup.
// Resolves { status: 'signed-in' | 'signed-out' | 'profile-required' | 'stale' | 'error', user?, error? }.
function restoreSession() {
  return async dispatch => {
    const ticket = begin('restore');
    let result;
    try {
      result = await coreDep('authService').restore();
    } catch (error) {
      if (!isStale(ticket)) { dispatch(logout()); dispatch(resetUserData()); }
      return { status: 'error', error: failure(error) };
    }
    if (isStale(ticket)) return { status: 'stale' };
    if (result.status === 'signed-in') dispatch(startSession(result.user));
    else { dispatch(logout()); dispatch(resetUserData()); } // nobody is signed in, so no account's cached data may stay in memory
    dispatch(watchAuthState());
    return result;
  };
}

module.exports = {
  startSession,
  signInWithPassword,
  registerWithPassword,
  signOut,
  restoreSession,
  watchAuthState,
};
