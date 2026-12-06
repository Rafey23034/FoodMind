const { normalizePolyline, polylineLengthM, pointAlong } = require('./geo.js');

/**
 * Walks a polyline at a constant speed. advance(dtMs) moves the walker and returns
 * { point, progress (0..1), done, distanceM }. Pure: no timers, so the caller owns the clock.
 * Returns null when the path has fewer than two valid vertices.
 */
function createPathWalker(path, { speedMps = 8 } = {}) {
  const points = normalizePolyline(path);
  if (!points || !(speedMps > 0)) return null;
  const totalM = polylineLengthM(points);
  let travelledM = 0;
  const snapshot = () => ({
    point: pointAlong(points, travelledM),
    progress: totalM === 0 ? 1 : Math.min(1, travelledM / totalM),
    done: travelledM >= totalM,
    distanceM: travelledM,
  });
  return {
    totalM,
    current: snapshot,
    advance(dtMs) {
      travelledM = Math.min(totalM, travelledM + (Math.max(0, dtMs) / 1000) * speedMps);
      return snapshot();
    },
  };
}

module.exports = { createPathWalker };
