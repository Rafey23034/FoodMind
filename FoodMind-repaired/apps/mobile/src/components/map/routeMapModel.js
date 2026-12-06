import {
  boundsOf, isValidCoordinate, locationFreshness, normalizePolyline, simplifyPoints, straightLineEstimate, toLngLat,
} from '@foodmind/core/src/services/location/index.js';
import { MAP_STYLE, MARKER_STYLE } from './mapConfig';

const STATIC_URL_LIMIT = 8000;
const stop = (value, key) => (isValidCoordinate(value) ? { key, lat: value.lat, lng: value.lng, label: value.label || null, address: value.address || null } : null);
const key = point => `${point.lat.toFixed(5)},${point.lng.toFixed(5)}`;

function minutesUntil(isoTime, now) {
  const at = Date.parse(isoTime);
  return Number.isNaN(at) ? null : Math.max(1, Math.ceil((at - now) / 60000));
}

/**
 * The one place that interprets the RouteMap props:
 *   { pickup:{lat,lng,label,address?}, dropoff:{...}, rider?:{lat,lng,updatedAt,simulated},
 *     route?:{coordinates:[[lng,lat]...], etaMinutes, distanceM, estimatedDeliveryAt?}|null, routeUnavailable?:{message} }
 * The ETA is only ever the API's route ETA. The straight-line figure is kept apart (`straightLine`) and labelled.
 */
export function buildRouteMapModel({ pickup, dropoff, rider, route, routeUnavailable } = {}, now = Date.now()) {
  const pickupStop = stop(pickup, 'pickup');
  const dropoffStop = stop(dropoff, 'dropoff');
  const line = normalizePolyline(route?.coordinates);
  const riderStop = isValidCoordinate(rider) ? { lat: rider.lat, lng: rider.lng } : null;
  const riderModel = riderStop && {
    ...riderStop,
    simulated: rider.simulated === true,
    updatedAt: rider.updatedAt ?? null,
    freshness: locationFreshness(rider.updatedAt, now),
  };

  let etaMinutes = null;
  if (line) {
    etaMinutes = route.estimatedDeliveryAt ? minutesUntil(route.estimatedDeliveryAt, now) : null;
    if (etaMinutes == null && Number.isFinite(route.etaMinutes) && route.etaMinutes >= 0) etaMinutes = Math.max(1, Math.round(route.etaMinutes));
  }
  const stops = [pickupStop, dropoffStop].filter(Boolean);

  return {
    stops,
    pickup: pickupStop,
    dropoff: dropoffStop,
    rider: riderModel,
    line,
    routeKey: line ? line.map(key).join(';') : null,
    stopsKey: stops.map(item => `${item.key}:${key(item)}`).join('|'),
    etaMinutes,
    routeDistanceM: line && Number.isFinite(route.distanceM) && route.distanceM >= 0 ? route.distanceM : null,
    routeNotice: !line && routeUnavailable?.message ? String(routeUnavailable.message) : null,
    straightLine: pickupStop && dropoffStop ? straightLineEstimate(pickupStop, dropoffStop) : null,
    hasPoints: stops.length > 0 || Boolean(riderModel),
    bounds: boundsOf([...stops, ...(line || []), ...(riderModel ? [riderModel] : [])]),
  };
}

export function describeRouteMap(model) {
  const parts = ['Delivery map'];
  if (model.pickup) parts.push(`pickup ${model.pickup.label || 'restaurant'}`);
  if (model.dropoff) parts.push(`drop-off ${model.dropoff.label || 'address'}`);
  if (model.rider) parts.push(model.rider.simulated ? 'simulated rider' : 'rider');
  return parts.join(', ');
}

export const riderMarkerStyle = rider => (rider.freshness.stale ? MARKER_STYLE.staleRider : rider.simulated ? MARKER_STYLE.simulatedRider : MARKER_STYLE.rider);

const hex = color => color.replace('#', '').toLowerCase();
const round = value => Number(value.toFixed(5));

/**
 * Mapbox Static Images URL for native. Built purely from data already in hand (the route is NOT fetched here):
 * a rider move only changes the rider pin. Overlays are shortened until the URL fits Mapbox's 8,192-character limit.
 */
export function buildStaticMapUrl(model, { token, width = 600, height = 300 } = {}) {
  if (!token || !model.hasPoints) return null;
  const pins = [
    ...model.stops.map(item => ({ ...item, style: MARKER_STYLE[item.key] })),
    ...(model.rider ? [{ ...model.rider, style: riderMarkerStyle(model.rider) }] : []),
  ].map(item => `pin-s-${item.style.icon}+${hex(item.style.color)}(${round(item.lng)},${round(item.lat)})`);

  const bounds = model.bounds;
  const spread = bounds && (bounds.ne[0] - bounds.sw[0] > 1e-5 || bounds.ne[1] - bounds.sw[1] > 1e-5);
  const camera = spread ? 'auto' : `${round(bounds.sw[0])},${round(bounds.sw[1])},14`;
  const query = new URLSearchParams({ padding: '40', access_token: token });

  for (const max of model.line ? [60, 30, 15, 6, 0] : [0]) {
    const overlays = [];
    if (max > 0) {
      const feature = {
        type: 'Feature',
        properties: { stroke: MARKER_STYLE.pickup.color, 'stroke-width': 4 },
        geometry: { type: 'LineString', coordinates: toLngLat(simplifyPoints(model.line, max)).map(([lng, lat]) => [round(lng), round(lat)]) },
      };
      overlays.push(`geojson(${encodeURIComponent(JSON.stringify(feature))})`);
    }
    const url = `https://api.mapbox.com/styles/v1/${MAP_STYLE}/static/${[...overlays, ...pins].join(',')}/${camera}/${width}x${height}@2x?${query}`;
    if (url.length <= STATIC_URL_LIMIT) return url;
  }
  return null;
}
