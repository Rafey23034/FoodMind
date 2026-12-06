import React from 'react';
import { StyleSheet, View } from 'react-native';
import { formatDistance } from '@foodmind/core/src/services/location/index.js';
import AppText from '../AppText';
import { COLORS } from '../../theme/colors';
import { RADIUS, SPACING } from '../../theme/spacing';

function Chip({ tone, children, alert = false, testID }) {
  const colors = TONES[tone];
  return <View testID={testID} accessibilityRole={alert ? 'alert' : undefined} style={[styles.chip, { backgroundColor: colors.background, borderColor: colors.border }]}>
    <AppText variant="small" color={colors.text}>{children}</AppText>
  </View>;
}

// Truthful status under the map: real route ETA (only when the API sent a route), why a route is missing,
// whether the rider pin is a simulation, and whether it is out of date.
export default function RouteMapStatus({ model }) {
  const { etaMinutes, routeDistanceM, routeNotice, rider } = model;
  return <View style={styles.stack}>
    {etaMinutes != null ? <Chip tone="neutral" testID="route-eta">
      {`Estimated arrival in about ${etaMinutes} min by road${routeDistanceM != null ? ` · ${formatDistance(routeDistanceM)}` : ''}`}
    </Chip> : null}
    {routeNotice ? <Chip tone="warning" alert testID="route-unavailable">{`Route unavailable. ${routeNotice}`}</Chip> : null}
    {rider?.simulated ? <Chip tone="info" testID="rider-simulated">Simulated rider (demo): not a real location</Chip> : null}
    {rider ? <Chip tone={rider.freshness.stale ? 'warning' : 'success'} alert={rider.freshness.stale} testID="rider-freshness">
      {rider.freshness.stale ? `Rider location may be out of date · ${rider.freshness.label}` : `Rider · ${rider.freshness.label}`}
    </Chip> : null}
  </View>;
}

const TONES = {
  neutral: { background: COLORS.surface, border: COLORS.border, text: COLORS.text },
  warning: { background: COLORS.warningLight, border: COLORS.warningBorder, text: COLORS.warningText },
  success: { background: COLORS.successLight, border: COLORS.successBorder, text: COLORS.successText },
  info: { background: COLORS.infoLight, border: COLORS.border, text: COLORS.text },
};

const styles = StyleSheet.create({
  stack: { gap: SPACING.sm, marginTop: SPACING.sm },
  chip: { borderWidth: 1, borderRadius: RADIUS.md, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm },
});
