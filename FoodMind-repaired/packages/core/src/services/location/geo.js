// Pure geometry helpers. A "point" is { lat, lng } in degrees; GeoJSON/Mapbox coordinates are [lng, lat].
const EARTH_RADIUS_M = 6371008.8;
// Same box as the API (apps/api/src/repos/riders.js): outside it a location is a broken device, not a delivery.
const SERVICE_AREA = { lat: [23, 38], lng: [60, 78] };
const toRadians = degrees => (degrees * Math.PI) / 180;

const isFiniteNumber = value => typeof value === 'number' && Number.isFinite(value);

function isValidCoordinate(point) {
  return Boolean(point) && isFiniteNumber(point.lat) && isFiniteNumber(point.lng) &&
    Math.abs(point.lat) <= 90 && Math.abs(point.lng) <= 180;
}

function isInServiceArea(point) {
  return isValidCoordinate(point) &&
    point.lat >= SERVICE_AREA.lat[0] && point.lat <= SERVICE_AREA.lat[1] &&
    point.lng >= SERVICE_AREA.lng[0] && point.lng <= SERVICE_AREA.lng[1];
}

// Accepts { lat, lng } or a GeoJSON [lng, lat] pair; returns a clean { lat, lng } or null.
function toPoint(value) {
  const point = Array.isArray(value) ? { lat: value[1], lng: value[0] } : value;
  return isValidCoordinate(point) ? { lat: point.lat, lng: point.lng } : null;
}

function haversineM(a, b) {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(a.lat)) * Math.cos(toRadians(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

// Clean polyline from [{lat,lng}] or [[lng,lat]]; invalid vertices are dropped; null unless 2+ remain.
function normalizePolyline(coordinates) {
  if (!Array.isArray(coordinates)) return null;
  const points = coordinates.map(toPoint).filter(Boolean);
  return points.length >= 2 ? points : null;
}

const toLngLat = points => points.map(point => [point.lng, point.lat]);

function polylineLengthM(points) {
  let total = 0;
  for (let index = 1; index < points.length; index += 1) total += haversineM(points[index - 1], points[index]);
  return total;
}

// The point `distanceM` along the polyline, clamped to its ends.
function pointAlong(points, distanceM) {
  if (!points?.length) return null;
  let remaining = Math.max(0, distanceM);
  for (let index = 1; index < points.length; index += 1) {
    const from = points[index - 1];
    const to = points[index];
    const length = haversineM(from, to);
    if (remaining <= length) {
      const fraction = length === 0 ? 0 : remaining / length;
      return { lat: from.lat + (to.lat - from.lat) * fraction, lng: from.lng + (to.lng - from.lng) * fraction };
    }
    remaining -= length;
  }
  const last = points[points.length - 1];
  return { lat: last.lat, lng: last.lng };
}

function boundsOf(points) {
  const valid = (points || []).map(toPoint).filter(Boolean);
  if (!valid.length) return null;
  const lats = valid.map(point => point.lat);
  const lngs = valid.map(point => point.lng);
  return { sw: [Math.min(...lngs), Math.min(...lats)], ne: [Math.max(...lngs), Math.max(...lats)] };
}

// Keeps at most `max` points, always including the first and last (long routes would overflow a Static Images URL).
function simplifyPoints(points, max) {
  if (points.length <= max) return points;
  const step = Math.ceil(points.length / max);
  return points.filter((point, index) => index % step === 0 || index === points.length - 1);
}

function formatDistance(meters) {
  if (!isFiniteNumber(meters) || meters < 0) return null;
  if (meters < 1000) return `${Math.round(meters / 10) * 10 || Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(meters < 10000 ? 1 : 0)} km`;
}

module.exports = {
  EARTH_RADIUS_M, SERVICE_AREA, isValidCoordinate, isInServiceArea, toPoint, haversineM, normalizePolyline, toLngLat,
  polylineLengthM, pointAlong, boundsOf, simplifyPoints, formatDistance,
};
