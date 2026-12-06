import { Platform } from 'react-native';
import { browserGeolocationProvider, expoLocationProvider } from './providers';
import { createGpsSource } from './gpsSource';

// EXPO_PUBLIC_RIDER_LOCATION=gps reports the rider's real foreground GPS position; anything else keeps the labelled
// fictional simulation. Expo only inlines literal `process.env.EXPO_PUBLIC_*` references.
export const RIDER_LOCATION_MODE = process.env.EXPO_PUBLIC_RIDER_LOCATION === 'gps' ? 'gps' : 'simulation';

const PERMISSION_MESSAGES = {
  denied: 'Location permission is needed to go online. Allow it and try again.',
  blocked: 'Location is blocked for FoodMind. Enable it in your device or browser settings, then try again.',
  unavailable: 'This device cannot provide a location.',
};

function gpsProvider() {
  return Platform.OS === 'web' ? browserGeolocationProvider() : expoLocationProvider(require('expo-location'));
}

export const createRiderGpsSource = () => createGpsSource({ provider: gpsProvider() });

export async function ensureGpsPermission() {
  let permission;
  try { permission = await gpsProvider().requestPermission(); } catch { permission = 'unavailable'; }
  return permission === 'granted' ? { ok: true } : { ok: false, error: PERMISSION_MESSAGES[permission] || PERMISSION_MESSAGES.unavailable };
}

export const riderLocationConfig = { mode: RIDER_LOCATION_MODE, ensurePermission: ensureGpsPermission };
