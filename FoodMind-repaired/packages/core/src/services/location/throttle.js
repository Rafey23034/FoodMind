const { haversineM } = require('./geo.js');

// The API keeps a position only if 5 s passed since the previous one (RIDER_LOCATION_MIN_INTERVAL_MS), so the
// client never sends sooner, and sends a heartbeat while standing still so the position does not look stale.
const DEFAULT_MIN_INTERVAL_MS = 5000;
const DEFAULT_MIN_DISTANCE_M = 5;
const DEFAULT_HEARTBEAT_MS = 30000;

/**
 * Decides whether a position should be sent. accept(point) is true for the first position, then only when
 * minIntervalMs has passed AND the rider moved at least minDistanceM, or heartbeatMs has passed.
 * Accepting records the position; reset() makes the next one go through (new delivery, retry after failure).
 */
function createLocationThrottle({
  minIntervalMs = DEFAULT_MIN_INTERVAL_MS,
  minDistanceM = DEFAULT_MIN_DISTANCE_M,
  heartbeatMs = DEFAULT_HEARTBEAT_MS,
  now = Date.now,
} = {}) {
  let last = null;
  return {
    accept(point) {
      const at = now();
      if (last) {
        const elapsed = at - last.at;
        if (elapsed < minIntervalMs) return false;
        if (elapsed < heartbeatMs && haversineM(last.point, point) < minDistanceM) return false;
      }
      last = { at, point: { lat: point.lat, lng: point.lng } };
      return true;
    },
    reset() { last = null; },
  };
}

module.exports = { createLocationThrottle, DEFAULT_MIN_INTERVAL_MS, DEFAULT_MIN_DISTANCE_M, DEFAULT_HEARTBEAT_MS };
