import { toLngLat } from '@foodmind/core/src/services/location/index.js';
import { COLORS } from '../../theme/colors';
import { MAP_STYLE, MARKER_STYLE } from './mapConfig';
import { riderMarkerStyle } from './routeMapModel';

const ROUTE_SOURCE = 'foodmind-route';
const FIT_OPTIONS = { padding: 56, maxZoom: 16 };

function markerElement(doc, style, label) {
  const element = doc.createElement('div');
  Object.assign(element.style, {
    width: '28px', height: '28px', borderRadius: '50%', border: `3px solid ${COLORS.white}`, boxSizing: 'border-box',
    color: COLORS.white, background: style.color, font: '700 12px/22px sans-serif', textAlign: 'center',
    boxShadow: '0 1px 4px rgba(0,0,0,0.35)',
  });
  element.textContent = style.glyph;
  element.setAttribute('role', 'img');
  element.setAttribute('aria-label', label);
  element.title = label;
  return element;
}

function paintMarker(marker, style, label) {
  const element = marker.getElement();
  element.style.background = style.color;
  element.textContent = style.glyph;
  element.setAttribute('aria-label', label);
  element.title = label;
}

/**
 * Owns one Mapbox GL map. The three setters are independent on purpose: setRoute touches only the route source,
 * setRider only moves the rider marker (no route work, no camera move), setStops only the two stop markers.
 * `mapboxgl` and `doc` are injected so the logic is testable without a browser.
 */
export function createMapController(mapboxgl, { container, token, reducedMotion = false, doc = globalThis.document }) {
  const map = new mapboxgl.Map({
    accessToken: token,
    container,
    style: `mapbox://styles/${MAP_STYLE}`,
    center: [69.3451, 30.3753],
    zoom: 4,
  });
  const markers = {};
  let ready = false;
  let destroyed = false;
  let routeCoordinates = null;
  let pendingFit = null;

  const routeData = () => ({
    type: 'Feature', properties: {},
    geometry: { type: 'LineString', coordinates: routeCoordinates || [] },
  });

  function drawRoute() {
    if (!ready || destroyed) return;
    const source = map.getSource(ROUTE_SOURCE);
    if (source) { source.setData(routeData()); return; }
    map.addSource(ROUTE_SOURCE, { type: 'geojson', data: routeData() });
    const layout = { 'line-join': 'round', 'line-cap': 'round' };
    map.addLayer({ id: `${ROUTE_SOURCE}-glow`, type: 'line', source: ROUTE_SOURCE, layout, paint: { 'line-color': COLORS.mapRouteGlow, 'line-width': 10 } });
    map.addLayer({ id: `${ROUTE_SOURCE}-line`, type: 'line', source: ROUTE_SOURCE, layout, paint: { 'line-color': COLORS.primary, 'line-width': 4 } });
  }

  function place(name, point, style, label) {
    if (destroyed) return;
    if (!point) {
      if (markers[name]) { markers[name].remove(); delete markers[name]; }
      return;
    }
    if (!markers[name]) {
      markers[name] = new mapboxgl.Marker({ element: markerElement(doc, style, label), anchor: 'center' }).setLngLat([point.lng, point.lat]).addTo(map);
      return;
    }
    markers[name].setLngLat([point.lng, point.lat]);
    paintMarker(markers[name], style, label);
  }

  const fitNow = bounds => {
    map.fitBounds([bounds.sw, bounds.ne], { ...FIT_OPTIONS, animate: !reducedMotion, duration: reducedMotion ? 0 : 600 });
  };

  map.on('load', () => {
    if (destroyed) return;
    ready = true;
    map.resize();
    drawRoute();
    if (pendingFit) fitNow(pendingFit);
    pendingFit = null;
  });

  return {
    setRoute(line) {
      routeCoordinates = line ? toLngLat(line) : null;
      drawRoute();
    },
    setStops({ pickup, dropoff }) {
      place('pickup', pickup, MARKER_STYLE.pickup, `${MARKER_STYLE.pickup.name}: ${pickup?.label || 'restaurant'}`);
      place('dropoff', dropoff, MARKER_STYLE.dropoff, `${MARKER_STYLE.dropoff.name}: ${dropoff?.label || 'address'}`);
    },
    setRider(rider) {
      const style = rider ? riderMarkerStyle(rider) : null;
      place('rider', rider, style, rider ? `${style.name}${rider.simulated && !style.name.startsWith('Simulated') ? ' (simulated)' : ''}` : '');
    },
    fit(bounds) {
      if (!bounds || destroyed) return;
      if (ready) fitNow(bounds); else pendingFit = bounds;
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      Object.values(markers).forEach(marker => marker.remove());
      map.remove();
    },
  };
}
