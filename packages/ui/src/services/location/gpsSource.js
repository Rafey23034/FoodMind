// A position source (see tracker.js): start({ onPosition, onError }) -> { ok, reason? }, stop().
// Foreground only, and only after the user granted permission.
// Browsers only report a CHANGE of position, so a rider who stands still would go quiet and the server would stop offering orders
// (positions older than two minutes are ignored). The last fix is therefore re-sent every `keepAliveMs` (just over the tracker's 30 s heartbeat, which otherwise drops an unmoved fix).
export function createGpsSource({ provider, timeIntervalMs, distanceIntervalM, keepAliveMs = 31000 } = {}) {
  let stopWatching = null;
  let stopped = false;
  let keepAlive = null;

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
        let last = null;
        const stop = await provider.watch(position => { last = position; if (onPosition) onPosition(position); }, onError, { timeIntervalMs, distanceIntervalM });
        if (stopped) { stop(); return { ok: false, reason: 'stopped' }; }
        stopWatching = stop;
        if (keepAliveMs > 0) keepAlive = setInterval(() => { if (last && onPosition) onPosition({ ...last, at: Date.now() }); }, keepAliveMs);
        return { ok: true };
      } catch (error) {
        return { ok: false, reason: 'error', error };
      }
    },
    stop() {
      stopped = true;
      if (keepAlive) clearInterval(keepAlive);
      keepAlive = null;
      if (stopWatching) stopWatching();
      stopWatching = null;
    },
  };
}
