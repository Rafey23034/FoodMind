import { createSubscriptionManager } from '@foodmind/core/src/services/realtime/manager';
import { attachRealtimeToStore, createRealtimeBinding } from '@foodmind/core/src/services/realtime/binding';
import { isFirebaseConfigured } from './firebaseConfig';

// App-level wiring of the platform-neutral realtime layer: one manager for the whole app (so two screens asking for
// the same query share one Firestore listener), one binding that mirrors the signed-in account's data into Redux.
// The Firestore SDK is loaded on the first subscription, so signed-out screens and tests never initialise it.
const adapter = {
  subscribe: (spec, handlers) => require('./firestore').getFirestoreAdapter().subscribe(spec, handlers),
};

// A permission error right after sign-up usually means the `role` custom claim is not in the token yet.
const refreshTokenOnPermissionError = error => (error?.permissionDenied ? require('./auth').getAuthService().getIdToken(true) : null);

let manager = null;
let binding = null;
let boundStore = null;
let detach = null;
const sinks = {};

export const isRealtimeAvailable = () => isFirebaseConfigured();

export function getRealtimeManager() {
  if (!manager) manager = createSubscriptionManager({ adapter, prepareRetry: refreshTokenOnPermissionError, graceMs: 1500 });
  return manager;
}

// Optional role sinks (see core realtime/binding.js): riderOrders, riderActive, riderOffers, orders.
export function configureRealtimeSinks(partial) {
  Object.assign(sinks, partial);
}

function bindingFor(store) {
  if (!binding || boundStore !== store) {
    binding?.stop();
    boundStore = store;
    binding = createRealtimeBinding({ manager: getRealtimeManager(), store, sinks });
  }
  return binding;
}

// Starts the role-scoped listeners for a signed-in profile ({ id, role, email }). Switching accounts stops the previous ones first.
export function startRealtimeForUser(user, store) {
  if (!isRealtimeAvailable()) return false;
  return bindingFor(store).start(user);
}

// Sign-out: detaches every user-scoped listener and forgets their state. Safe to call when nothing is running.
export function stopRealtime() {
  binding?.stop();
}

// Recommended: call once with the app's store after it is created. Starts/stops listeners whenever state.auth.user changes.
export function attachRealtime(store) {
  detach?.();
  if (!isRealtimeAvailable()) { detach = null; return () => {}; }
  const stop = attachRealtimeToStore(store, bindingFor(store));
  detach = stop;
  return () => { if (detach === stop) { stop(); detach = null; } };
}

// Keeps one order (and its delivery location) live in Redux for a screen; returns a release function.
export function trackOrderRealtime(orderId) {
  return binding ? binding.trackOrder(orderId) : () => {};
}

// Retry failed listeners now (app returned to the foreground, connection came back).
export function retryRealtime() {
  return manager ? manager.retryFailed() : 0;
}
