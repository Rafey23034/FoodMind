import React from 'react';
import { View } from 'react-native';
import RouteMapFallback from './RouteMapFallback';
import RouteMapStatus from './RouteMapStatus';
import { buildRouteMapModel } from './routeMapModel';
import { useNow } from './useNow';

// Platform-neutral RouteMap: the truthful non-map card. Metro picks RouteMap.native.js / RouteMap.web.js instead,
// which draw a real Mapbox map when EXPO_PUBLIC_MAPBOX_TOKEN is set and fall back to this card otherwise.
// Props: { pickup, dropoff, rider?, route?, routeUnavailable?, style? } (see routeMapModel.js).
export default function RouteMap({ style, pickup, dropoff, rider, route, routeUnavailable, reason }) {
  const now = useNow();
  const model = buildRouteMapModel({ pickup, dropoff, rider, route, routeUnavailable }, now);
  return <View style={style}>
    <RouteMapFallback model={model} reason={reason || (model.hasPoints ? 'no-token' : 'no-points')} />
    <RouteMapStatus model={model} />
  </View>;
}
