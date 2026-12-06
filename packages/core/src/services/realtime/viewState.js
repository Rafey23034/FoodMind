// One answer to "what should the screen show?" for a subscription state, so loading, empty, error and
// stale/offline are never confused with each other.
//   idle     no subscription (signed out, wrong role, Firebase not configured)
//   loading  waiting for the first answer from the server
//   empty    the server confirmed there is nothing
//   ready    live data
//   stale    data is shown but may be out of date (offline/cache-only, or the listener failed and is retrying)
//   error    failed and there is nothing to show
const hasData = data => (Array.isArray(data) ? data.length > 0 : data != null);

function describeRealtime(state) {
  const base = { loading: false, empty: false, error: null, stale: false, offline: false, lastUpdate: state?.lastUpdate ?? null };
  if (!state || state.status === 'idle') return { ...base, kind: 'idle', message: '' };
  if (state.status === 'loading') return { ...base, kind: 'loading', loading: true, offline: Boolean(state.fromCache), message: 'Loading…' };
  if (state.status === 'error') {
    const shown = hasData(state.data);
    return {
      ...base,
      kind: shown ? 'stale' : 'error',
      error: state.error,
      stale: shown,
      message: state.error?.permissionDenied
        ? 'You do not have access to this information.'
        : (state.retrying ? 'Connection lost. Reconnecting…' : 'Live updates stopped. Pull to refresh or try again.'),
    };
  }
  const offline = Boolean(state.fromCache);
  if (state.status === 'empty') return { ...base, kind: 'empty', empty: true, offline, message: offline ? 'Offline. Nothing saved on this device yet.' : '' };
  return { ...base, kind: offline ? 'stale' : 'ready', stale: offline, offline, message: offline ? 'Offline. Showing the last saved data.' : '' };
}

module.exports = { describeRealtime };
