import React, { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { RADIUS } from '../../theme/spacing';
import { COLORS } from '../../theme/colors';
import RouteMapFallback from './RouteMapFallback';
import RouteMapStatus from './RouteMapStatus';
import { getMapboxToken } from './mapConfig';
import { buildRouteMapModel, buildStaticMapUrl, describeRouteMap } from './routeMapModel';
import { useNow, useThrottledValue } from './useNow';

const RIDER_REFRESH_MS = 5000;
const riderSignature = rider => (rider ? [rider.lat, rider.lng, rider.simulated, rider.freshness.stale].join('|') : '');

function parseRider(signature, rider) {
  if (!signature || !rider) return null;
  const [lat, lng] = signature.split('|').map(Number);
  return { ...rider, lat, lng };
}

/**
 * Native RouteMap. Works in Expo Go and dev builds with no native map module: it shows a Mapbox Static Images
 * picture (public token, EXPO_PUBLIC_MAPBOX_TOKEN). The route comes from the props and is never fetched here;
 * a rider move only changes the rider pin and is applied at most every 5 s. A picture is not interactive; for pan
 * and zoom use @rnmapbox/maps instead (needs a dev build).
 */
export default function RouteMap({ style, pickup, dropoff, rider, route, routeUnavailable, token = getMapboxToken() }) {
  const now = useNow();
  const model = buildRouteMapModel({ pickup, dropoff, rider, route, routeUnavailable }, now);
  const [failedUrl, setFailedUrl] = useState(null);

  const riderSig = useThrottledValue(riderSignature(model.rider), RIDER_REFRESH_MS);
  const shown = { ...model, rider: parseRider(riderSig, model.rider) };
  const url = buildStaticMapUrl(shown, { token });

  let body;
  if (!model.hasPoints) body = <RouteMapFallback model={model} reason="no-points" />;
  else if (!token) body = <RouteMapFallback model={model} reason="no-token" />;
  else if (!url || failedUrl === url) body = <RouteMapFallback model={model} reason="load-failed" />;
  else body = <Image source={{ uri: url }} style={styles.image} resizeMode="cover" accessibilityLabel={describeRouteMap(model)} onError={() => setFailedUrl(url)} />;

  return <View style={style}>
    <View style={styles.frame}>{body}</View>
    <RouteMapStatus model={model} />
  </View>;
}

const styles = StyleSheet.create({
  frame: { borderRadius: RADIUS.lg, overflow: 'hidden', backgroundColor: COLORS.mapGround },
  image: { width: '100%', aspectRatio: 2 },
});
