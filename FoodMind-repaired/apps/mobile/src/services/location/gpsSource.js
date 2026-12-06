// A position source (see tracker.js): start({ onPosition, onError }) -> { ok, reason? }, stop().
// Foreground only, and only after the user granted permission.
export function createGpsSource({ provider, timeIntervalMs, distanceIntervalM } = {}) {
  let stopWatching = null;
  let stopped = false;

  return {
    kind: 'gps',
    simulated: false,
    async start({ onPosition, onError }) {
      stopped = false;
      let permission;
      try { permission = await provider.requestPermission(); } catch (error) { return { ok: false, reason: 'error', error }; }
      if (permission !== 'granted') return { ok: false, reason: permission };
      if (stopped) return { ok: false, reason: 'stopped' };
      try {
        const stop = await provider.watch(onPosition, onError, { timeIntervalMs, distanceIntervalM });
        if (stopped) { stop(); return { ok: false, reason: 'stopped' }; }
        stopWatching = stop;
        return { ok: true };
      } catch (error) {
        return { ok: false, reason: 'error', error };
      }
    },
    stop() {
      stopped = true;
      if (stopWatching) stopWatching();
      stopWatching = null;
    },
  };
}
