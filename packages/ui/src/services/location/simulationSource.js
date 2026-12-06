import { createPathWalker, isInServiceArea, normalizePolyline } from '@foodmind/core/src/services/location/index.js';

export const SIMULATION_LABEL = 'Simulated location (demo)';

/**
 * Fictional rider: walks `path` (pickup -> drop-off, a route polyline or just the two points) at `speedMps`.
 * Every position is flagged simulated:true. It never changes the order status; it only moves the pin.
 * start({ onPosition, onError, onComplete }) emits the start point at once, then one position per tick, and stops
 * itself at the end of the path. `now` is injectable for tests.
 */
export function createSimulationSource({ path, speedMps = 8, tickMs = 1000, now = Date.now } = {}) {
  let timer = null;

  const stop = () => {
    if (timer) clearInterval(timer);
    timer = null;
  };

  return {
    kind: 'simulation',
    simulated: true,
    label: SIMULATION_LABEL,
    async start({ onPosition, onComplete }) {
      stop();
      const points = normalizePolyline(path);
      const walker = points && points.every(isInServiceArea) ? createPathWalker(points, { speedMps }) : null;
      if (!walker) return { ok: false, reason: 'invalid-path' };

      const emit = ({ point }) => onPosition({ lat: point.lat, lng: point.lng, accuracyM: null, simulated: true, at: now() });
      let lastAt = now();
      emit(walker.current());
      timer = setInterval(() => {
        const at = now();
        const step = walker.advance(at - lastAt);
        lastAt = at;
        emit(step);
        if (step.done) {
          stop();
          if (onComplete) onComplete();
        }
      }, tickMs);
      return { ok: true };
    },
    stop,
  };
}
