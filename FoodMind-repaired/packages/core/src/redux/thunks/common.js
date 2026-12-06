const { coreDep } = require('../deps');
const { userKey } = require('../userKey');

// True while a Firebase user is signed in, so API calls carry a real ID token.
const hasApiSession = () => coreDep('hasApiSession')();
const api = () => coreDep('api');
const newApiError = (message, status) => new (coreDep('ApiError'))(message, status);

// A result is dropped if the account signed out or changed while the request was in flight.
const sameAccount = (getState, user) => Boolean(user?.id && getState().auth.user?.id === user.id && getState().auth.user?.email === user.email);
const currentUser = getState => getState().auth.user;
const currentKey = getState => userKey(getState().auth.user);

// Failures that reach a screen: the API's own message, never a made-up success.
const failure = (error, fallback) => ({ ok: false, error: error?.message || fallback, code: error?.code, status: error?.status });
const NOT_SIGNED_IN = { ok: false, error: 'Sign in to continue.', code: 'UNAUTHENTICATED', status: 401 };

function apiAddressToLocal(address) {
  const location = address.location || (address.lat != null && address.lng != null ? { lat: Number(address.lat), lng: Number(address.lng) } : null);
  return {
    id: String(address.id),
    apiId: String(address.id),
    label: address.label,
    street: address.street || address.address || '',
    area: address.area || '',
    city: address.city || '',
    instructions: address.instructions || '',
    isDefault: Boolean(address.isDefault),
    location,
  };
}

// Runs the calls (functions) at once; a failed or missing read never blocks the others.
const settle = calls => Promise.allSettled(calls.map(call => Promise.resolve().then(call)));
const valueOf = result => (result.status === 'fulfilled' ? result.value : null);

module.exports = { hasApiSession, api, newApiError, sameAccount, currentUser, currentKey, failure, NOT_SIGNED_IN, apiAddressToLocal, settle, valueOf };
