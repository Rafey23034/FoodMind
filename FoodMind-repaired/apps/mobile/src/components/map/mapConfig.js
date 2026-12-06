import { COLORS } from '../../theme/colors';

// Pinned Mapbox GL JS release loaded from Mapbox's own CDN on web (see mapboxGlLoader.js).
export const MAPBOX_GL_VERSION = '3.36.0';
export const MAP_STYLE = 'mapbox/streets-v12';

// Same pin roles and colours as the server's order map (apps/api/src/services/maps.js).
export const MARKER_STYLE = {
  pickup: { color: COLORS.primary, icon: 'restaurant', glyph: 'P', name: 'Restaurant pickup' },
  dropoff: { color: COLORS.text, icon: 'home', glyph: 'D', name: 'Delivery address' },
  rider: { color: COLORS.success, icon: 'bicycle', glyph: 'R', name: 'Rider' },
  simulatedRider: { color: COLORS.info, icon: 'bicycle', glyph: 'R', name: 'Simulated rider' },
  staleRider: { color: COLORS.disabled, icon: 'bicycle', glyph: 'R', name: 'Rider (location out of date)' },
};

// Public token only (pk.*). A secret token (sk.*) must never ship in a client bundle, so it is refused.
// Expo inlines EXPO_PUBLIC_* variables only when they are written as process.env.EXPO_PUBLIC_NAME.
export function getMapboxToken(value = process.env.EXPO_PUBLIC_MAPBOX_TOKEN) {
  const token = typeof value === 'string' ? value.trim() : '';
  return token.startsWith('pk.') ? token : null;
}
