const { haversineM, isValidCoordinate } = require('./geo.js');

const ESTIMATE_LABEL = 'Rough estimate: straight-line distance, not a driving route';

/**
 * Last-resort figure for when no real route exists. It is ALWAYS labelled: isEstimate is true and `label` says it
 * is a straight line. Never present it as the order's arrival time; the API's ETA (Mapbox route) is the only real one.
 */
function straightLineEstimate(from, to, { speedKmh = 20 } = {}) {
  if (!isValidCoordinate(from) || !isValidCoordinate(to)) return null;
  const distanceM = haversineM(from, to);
  return {
    isEstimate: true,
    basis: 'straight-line',
    label: ESTIMATE_LABEL,
    distanceM,
    minutes: Math.max(1, Math.round((distanceM / 1000 / speedKmh) * 60)),
  };
}

module.exports = { ESTIMATE_LABEL, straightLineEstimate };
