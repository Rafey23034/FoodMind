import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { useSelector } from 'react-redux';
import { IDLE_STATE } from '@foodmind/core/src/services/realtime/manager';
import { describeRealtime } from '@foodmind/core/src/services/realtime/viewState';
import { getRealtimeManager, isRealtimeAvailable } from '../services/firestoreRealtime';

const noop = () => {};
const unsubscribeNothing = () => noop;

// Binds one realtime query descriptor (core realtime/queries.js) to a component. Screens that ask for the same
// key share one Firestore listener; it is released on unmount (and after a short grace period by the manager).
// Returns { data, status, kind, loading, empty, error, stale, offline, lastUpdate, message, retry }:
//   kind is 'idle' | 'loading' | 'empty' | 'ready' | 'stale' | 'error' (see describeRealtime).
export function useRealtimeQuery(descriptor) {
  const enabled = Boolean(descriptor) && isRealtimeAvailable();
  const key = enabled ? descriptor.key : null;

  // The descriptor is a pure function of its key, so the key is the only dependency that matters.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const subscribe = useCallback(listener => (enabled ? getRealtimeManager().subscribe(descriptor, listener) : unsubscribeNothing(listener)), [key]);
  const getSnapshot = useCallback(() => (enabled ? getRealtimeManager().getState(key) : IDLE_STATE), [enabled, key]);
  const state = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const view = useMemo(() => describeRealtime(state), [state]);
  const retry = useCallback(() => (enabled ? getRealtimeManager().retry(key) : false), [enabled, key]);

  return useMemo(() => ({ ...view, data: state.data, status: state.status, retry }), [view, state, retry]);
}

// The signed-in account as the realtime layer needs it. Primitive selectors keep the identity stable across unrelated store updates.
export function useRealtimeUser() {
  const id = useSelector(state => state.auth?.user?.id);
  const role = useSelector(state => state.auth?.user?.role);
  const email = useSelector(state => state.auth?.user?.email);
  return useMemo(() => (id && role ? { id, role, email: email ?? null } : null), [id, role, email]);
}
