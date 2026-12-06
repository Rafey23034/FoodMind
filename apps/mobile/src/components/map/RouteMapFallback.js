import React from 'react';
import { StyleSheet, View } from 'react-native';
import { formatDistance } from '@foodmind/core/src/services/location/index.js';
import AppText from '../AppText';
import { COLORS } from '../../theme/colors';
import { RADIUS, SPACING } from '../../theme/spacing';

const REASONS = {
  'no-token': 'The map is not available because no Mapbox token is configured in this build.',
  'load-failed': 'The map could not be loaded right now.',
  'no-points': 'There are no locations to show for this order yet.',
};

const coords = point => `${point.lat.toFixed(4)}, ${point.lng.toFixed(4)}`;

function Row({ title, label, address, point, testID }) {
  return <View style={styles.row} testID={testID}>
    <AppText variant="caption" color={COLORS.textSecondary}>{title.toUpperCase()}</AppText>
    <AppText variant="small" style={styles.bold}>{label || title}</AppText>
    {address ? <AppText variant="small" color={COLORS.textSecondary}>{address}</AppText> : null}
    <AppText variant="caption" color={COLORS.textSecondary}>{`Coordinates ${coords(point)}`}</AppText>
  </View>;
}

// What replaces the map when it cannot be drawn: the same facts as text. The only distance shown without a route
// is the straight line between the two stops, and it says so. No arrival time is ever invented here.
export default function RouteMapFallback({ model, reason = 'no-token' }) {
  const { pickup, dropoff, rider, line, routeDistanceM, straightLine } = model;
  return <View style={styles.card} accessibilityLabel="Delivery locations, map not shown" testID="route-map-fallback">
    <AppText variant="small" color={COLORS.textSecondary} testID="route-map-fallback-reason">{REASONS[reason] || REASONS['load-failed']}</AppText>
    {pickup ? <Row testID="fallback-pickup" title="Pickup" label={pickup.label} address={pickup.address} point={pickup} /> : null}
    {dropoff ? <Row testID="fallback-dropoff" title="Drop-off" label={dropoff.label} address={dropoff.address} point={dropoff} /> : null}
    {rider ? <Row testID="fallback-rider" title={rider.simulated ? 'Rider (simulated)' : 'Rider'} label={rider.freshness.label} point={rider} /> : null}
    {line && routeDistanceM != null ? <AppText variant="small" testID="fallback-route-distance">{`Route distance ${formatDistance(routeDistanceM)}`}</AppText> : null}
    {!line && straightLine ? <AppText variant="small" color={COLORS.textSecondary} testID="fallback-straight-line">
      {`About ${formatDistance(straightLine.distanceM)} apart in a straight line (not a driving route).`}
    </AppText> : null}
  </View>;
}

const styles = StyleSheet.create({
  card: { backgroundColor: COLORS.mapGround, borderRadius: RADIUS.lg, padding: SPACING.lg, gap: SPACING.md },
  row: { gap: 2 },
  bold: { fontWeight: '700' },
});
