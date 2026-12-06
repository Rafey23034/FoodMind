// Platform-neutral subscription manager for Firestore-style realtime queries. The app injects an `adapter`
// (apps/mobile/src/services/firestore*.js), so this file never imports a Firebase SDK and is unit-testable
// with a fake adapter.
//
// adapter.subscribe(spec, { onNext(docs, meta), onError(error) }) -> unsubscribe()
//   spec   plain query description (see queries.js); docs are [{ id, data }]; meta is { fromCache }.
// descriptor: { key, spec, map(docs) -> plain data, throttleMs? } (see queries.js).
//
// Nothing the manager hands out is an SDK object or a function: states are plain, serialisable values.
const PERMISSION_CODES = ['permission-denied', 'unauthenticated'];

const INITIAL_STATE = Object.freeze({
  status: 'loading', loading: true, empty: false, error: null, data: null,
  lastUpdate: null, fromCache: false, stale: false, retrying: false, attempt: 0,
});
const IDLE_STATE = Object.freeze({ ...INITIAL_STATE, status: 'idle', loading: false });

const isEmptyData = data => (Array.isArray(data) ? data.length === 0 : data == null);
const sameJson = (a, b) => {
  try { return JSON.stringify(a) === JSON.stringify(b); } catch { return false; }
};

function normalizeError(error) {
  const code = typeof error?.code === 'string' ? error.code.replace(/^firestore\//, '') : 'unknown';
  return {
    code,
    message: error?.message || 'The live connection failed.',
    permissionDenied: PERMISSION_CODES.includes(code),
  };
}

const defaultTimers = {
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: handle => clearTimeout(handle),
};

/**
 * options
 *   adapter                 required, see above
 *   retry                   { baseMs = 1000, maxMs = 30000, jitter = 0.2, maxPermissionRetries = 3 }
 *                           Delay = min(maxMs, baseMs * 2^attempt), reduced by up to `jitter` (fraction) at random.
 *                           Permission errors stop retrying after maxPermissionRetries (custom claims can lag a
 *                           sign-up by a moment); call retry(key) or retryFailed() to try again.
 *   prepareRetry(error)     optional async hook run before each resubscribe (e.g. force an ID token refresh)
 *   throttleMs              coalesce bursts of snapshots per subscription (first one is never delayed)
 *   graceMs                 keep a listener attached this long after its last release (screen transitions)
 *   now, timers, random     injectable for tests
 */
function createSubscriptionManager({ adapter, retry = {}, prepareRetry, throttleMs = 0, graceMs = 0, now = () => Date.now(), timers = defaultTimers, random = Math.random } = {}) {
  if (!adapter || typeof adapter.subscribe !== 'function') throw new TypeError('createSubscriptionManager needs an adapter with subscribe(spec, handlers).');
  const { baseMs = 1000, maxMs = 30000, jitter = 0.2, maxPermissionRetries = 3 } = retry;
  const entries = new Map();

  const current = entry => entries.get(entry.key) === entry;
  const clear = (entry, name) => {
    if (entry[name] != null) { timers.clearTimeout(entry[name]); entry[name] = null; }
  };

  function emit(entry, state) {
    entry.state = state;
    for (const listener of [...entry.listeners]) {
      try { listener(state); } catch { /* one broken listener must not starve the others */ }
    }
  }

  function detach(entry) {
    entry.generation += 1;
    clear(entry, 'retryTimer');
    clear(entry, 'throttleTimer');
    entry.pending = null;
    const stop = entry.unsubscribe;
    entry.unsubscribe = null;
    if (stop) { try { stop(); } catch { /* the SDK listener is already gone */ } }
  }

  function publishData(entry, state) {
    const wait = entry.throttleMs > 0 && entry.lastEmitAt != null ? entry.throttleMs - (now() - entry.lastEmitAt) : 0;
    if (wait <= 0) {
      clear(entry, 'throttleTimer');
      entry.pending = null;
      entry.lastEmitAt = now();
      emit(entry, state);
      return;
    }
    entry.pending = state;
    if (entry.throttleTimer == null) {
      entry.throttleTimer = timers.setTimeout(() => {
        entry.throttleTimer = null;
        const latest = entry.pending;
        entry.pending = null;
        if (!current(entry) || !latest) return;
        entry.lastEmitAt = now();
        emit(entry, latest);
      }, wait);
    }
  }

  function handleNext(entry, generation, docs, meta) {
    if (!current(entry) || generation !== entry.generation) return;
    let mapped;
    try {
      mapped = entry.descriptor.map(Array.isArray(docs) ? docs : []);
    } catch (error) {
      handleFailure(entry, generation, { code: 'mapping-failed', message: error?.message || 'Live data could not be read.' }, { retryable: false });
      return;
    }
    const fromCache = Boolean(meta?.fromCache);
    if (!fromCache) entry.hasServerData = true;
    // Keep the previous reference when nothing changed, so React and Redux consumers do no work for metadata-only snapshots.
    const previous = entry.pending || entry.state;
    const data = previous.data !== null && sameJson(previous.data, mapped) ? previous.data : mapped;
    const empty = isEmptyData(data);
    // A cache-only empty result before any server answer says nothing yet: keep reporting "loading".
    const awaitingServer = fromCache && empty && !entry.hasServerData;
    entry.attempt = 0;
    publishData(entry, {
      status: awaitingServer ? 'loading' : (empty ? 'empty' : 'ready'),
      loading: awaitingServer,
      empty: !awaitingServer && empty,
      error: null,
      data,
      lastUpdate: now(),
      fromCache,
      stale: fromCache,
      retrying: false,
      attempt: 0,
    });
  }

  function handleError(entry, generation, error) {
    if (!current(entry) || generation !== entry.generation) return;
    handleFailure(entry, generation, normalizeError(error), { retryable: true });
  }

  function handleFailure(entry, generation, error, { retryable }) {
    const normalized = error.permissionDenied === undefined ? normalizeError(error) : error;
    const stop = entry.unsubscribe;
    entry.unsubscribe = null;
    if (stop) { try { stop(); } catch { /* already terminated by the SDK */ } }
    clear(entry, 'throttleTimer');
    entry.pending = null;

    const attempt = entry.attempt;
    const giveUp = !retryable || (normalized.permissionDenied && attempt >= maxPermissionRetries);
    entry.attempt = attempt + 1;
    entry.lastEmitAt = now();
    emit(entry, {
      status: 'error',
      loading: false,
      empty: false,
      error: normalized,
      data: entry.state.data, // last known data stays available so a screen can show it as stale
      lastUpdate: entry.state.lastUpdate,
      fromCache: entry.state.fromCache,
      stale: true,
      retrying: !giveUp,
      attempt: entry.attempt,
    });
    if (!giveUp) scheduleRetry(entry, generation, normalized, attempt);
  }

  function scheduleRetry(entry, generation, error, attempt) {
    clear(entry, 'retryTimer');
    const delay = Math.max(0, Math.min(maxMs, baseMs * 2 ** attempt) * (1 - jitter * random()));
    entry.retryTimer = timers.setTimeout(() => {
      entry.retryTimer = null;
      if (!current(entry) || generation !== entry.generation) return;
      Promise.resolve(prepareRetry ? prepareRetry(error) : null)
        .catch(() => {})
        .then(() => {
          if (current(entry) && generation === entry.generation && entry.unsubscribe === null) start(entry);
        });
    }, delay);
  }

  function start(entry) {
    const generation = entry.generation;
    let returned = false;
    let failedWhileSubscribing = false;
    let stop = null;
    try {
      stop = adapter.subscribe(entry.descriptor.spec, {
        onNext: (docs, meta) => handleNext(entry, generation, docs, meta),
        onError: error => {
          if (!returned) failedWhileSubscribing = true;
          handleError(entry, generation, error);
        },
      });
    } catch (error) {
      returned = true;
      handleError(entry, generation, error);
      return;
    }
    returned = true;
    // The attempt already failed (or was superseded) before subscribe returned: its listener is dead, so drop the handle.
    if (!current(entry) || generation !== entry.generation || failedWhileSubscribing) {
      if (typeof stop === 'function') { try { stop(); } catch { /* ignore */ } }
      return;
    }
    entry.unsubscribe = typeof stop === 'function' ? stop : null;
  }

  function teardown(entry) {
    clear(entry, 'graceTimer');
    detach(entry);
    entries.delete(entry.key);
  }

  function subscribe(descriptor, listener) {
    if (!descriptor?.key || !descriptor.spec || typeof descriptor.map !== 'function') throw new TypeError('subscribe needs a descriptor with key, spec and map.');
    let entry = entries.get(descriptor.key);
    if (!entry) {
      entry = {
        key: descriptor.key, descriptor, listeners: new Set(), refs: 0, generation: 0, unsubscribe: null,
        retryTimer: null, throttleTimer: null, graceTimer: null, pending: null, lastEmitAt: null,
        attempt: 0, hasServerData: false, state: INITIAL_STATE,
        throttleMs: descriptor.throttleMs ?? throttleMs,
      };
      entries.set(entry.key, entry);
      start(entry);
    }
    clear(entry, 'graceTimer');
    entry.refs += 1;
    const own = typeof listener === 'function' ? state => listener(state) : null; // unique per subscriber, even for a shared function
    if (own) entry.listeners.add(own);

    let released = false;
    return function release() {
      if (released) return;
      released = true;
      if (!current(entry)) return; // reset() already tore this subscription down
      if (own) entry.listeners.delete(own);
      entry.refs -= 1;
      if (entry.refs > 0) return;
      if (graceMs > 0) {
        entry.graceTimer = timers.setTimeout(() => { entry.graceTimer = null; if (current(entry) && entry.refs === 0) teardown(entry); }, graceMs);
      } else {
        teardown(entry);
      }
    };
  }

  const keyOf = target => (typeof target === 'string' ? target : target?.key);

  return {
    subscribe,
    // Stable until the subscription publishes: safe for React's useSyncExternalStore.
    getState(target) {
      const key = keyOf(target);
      if (!key) return IDLE_STATE;
      const entry = entries.get(key);
      return entry ? entry.state : INITIAL_STATE;
    },
    has: key => entries.has(key),
    refCount: key => entries.get(key)?.refs ?? 0,
    keys: () => [...entries.keys()],
    get size() { return entries.size; },
    // Resubscribe one failed subscription now (also resets its backoff).
    retry(target) {
      const entry = entries.get(keyOf(target));
      if (!entry || entry.state.status !== 'error') return false;
      detach(entry);
      entry.attempt = 0;
      start(entry);
      return true;
    },
    retryFailed() {
      let count = 0;
      for (const entry of [...entries.values()]) {
        if (entry.state.status === 'error') {
          detach(entry);
          entry.attempt = 0;
          start(entry);
          count += 1;
        }
      }
      return count;
    },
    // Logout / account switch: every listener is detached and every state forgotten. Releases handed out
    // earlier become no-ops, and mounted consumers receive the idle state. An optional `filter(descriptor)` limits
    // the reset (the binding keeps public catalogue listeners alive across a sign-out).
    reset(filter) {
      const all = [...entries.values()].filter(entry => !filter || filter(entry.descriptor));
      for (const entry of all) entries.delete(entry.key);
      for (const entry of all) {
        clear(entry, 'graceTimer');
        detach(entry);
        emit(entry, IDLE_STATE);
        entry.listeners.clear();
      }
    },
  };
}

module.exports = { createSubscriptionManager, normalizeError, INITIAL_STATE, IDLE_STATE };
