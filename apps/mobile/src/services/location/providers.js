// Platform adapters for foreground GPS. Both take the platform API as an argument, so nothing here imports a
// native module and tests can pass fakes. Neither asks for background location.
//   native: createGpsSource({ provider: expoLocationProvider(require('expo-location')) })   (needs `expo-location`)
//   web:    createGpsSource({ provider: browserGeolocationProvider() })                      (no dependency)

export function expoLocationProvider(Location, { accuracy } = {}) {
  return {
    async requestPermission() {
      const response = await Location.requestForegroundPermissionsAsync();
      if (response.granted) return 'granted';
      return response.canAskAgain === false ? 'blocked' : 'denied';
    },
    async watch(onPosition, onError, { timeIntervalMs = 5000, distanceIntervalM = 5 } = {}) {
      const subscription = await Location.watchPositionAsync(
        { accuracy: accuracy ?? Location.Accuracy?.Balanced, timeInterval: timeIntervalMs, distanceInterval: distanceIntervalM },
        location => onPosition({
          lat: location.coords.latitude,
          lng: location.coords.longitude,
          accuracyM: location.coords.accuracy ?? null,
          at: location.timestamp,
        }),
        reason => onError({ code: 'GPS_ERROR', message: String(reason || 'Location is unavailable.') }),
      );
      return () => subscription.remove();
    },
  };
}

export function browserGeolocationProvider(nav = globalThis.navigator) {
  return {
    async requestPermission() {
      if (!nav?.geolocation) return 'unavailable';
      try {
        const status = await nav.permissions?.query({ name: 'geolocation' });
        if (status?.state === 'denied') return 'blocked';
      } catch { /* Permissions API missing: the browser prompts when watching starts. */ }
      return 'granted';
    },
    async watch(onPosition, onError) {
      const id = nav.geolocation.watchPosition(
        position => onPosition({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracyM: position.coords.accuracy ?? null,
          at: position.timestamp,
        }),
        error => onError({
          code: error?.code === 1 ? 'PERMISSION_DENIED' : 'GPS_ERROR',
          message: error?.message || 'Location is unavailable.',
        }),
        { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
      );
      return () => nav.geolocation.clearWatch(id);
    },
  };
}
