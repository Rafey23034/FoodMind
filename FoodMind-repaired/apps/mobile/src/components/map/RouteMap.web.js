import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { RADIUS } from '../../theme/spacing';
import { COLORS } from '../../theme/colors';
import RouteMapFallback from './RouteMapFallback';
import RouteMapStatus from './RouteMapStatus';
import { getMapboxToken } from './mapConfig';
import { createMapController } from './mapboxController';
import { loadMapboxGl } from './mapboxGlLoader';
import { buildRouteMapModel, describeRouteMap } from './routeMapModel';
import { useNow } from './useNow';

const prefersReducedMotion = () => Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

/**
 * Web RouteMap: interactive Mapbox GL JS (loaded from Mapbox's CDN on demand). Three independent effects:
 *   route   -> only when the route geometry changes (never on a rider move),
 *   stops   -> restaurant / customer pins, and re-frames the camera,
 *   rider   -> moves one marker; no route work and no camera move.
 * The map is destroyed on unmount. `height`, `token` and `loadGl` exist for layout and tests.
 */
export default function RouteMap({ style, pickup, dropoff, rider, route, routeUnavailable, height = 320, token = getMapboxToken(), loadGl = loadMapboxGl }) {
  const now = useNow();
  const model = buildRouteMapModel({ pickup, dropoff, rider, route, routeUnavailable }, now);
  const modelRef = useRef(model);
  modelRef.current = model;
  const containerRef = useRef(null);
  const [controller, setController] = useState(null);
  const [failed, setFailed] = useState(false);
  const wantsMap = Boolean(token) && model.hasPoints;
  const riderSig = model.rider ? [model.rider.lat, model.rider.lng, model.rider.simulated, model.rider.freshness.stale].join('|') : '';

  useEffect(() => {
    if (!wantsMap) return undefined;
    let cancelled = false;
    let created = null;
    setFailed(false);
    loadGl().then(gl => {
      if (cancelled || !containerRef.current) return;
      created = createMapController(gl, { container: containerRef.current, token, reducedMotion: prefersReducedMotion() });
      setController(created);
    }).catch(() => { if (!cancelled) setFailed(true); });
    return () => {
      cancelled = true;
      if (created) created.destroy();
      setController(null);
    };
  }, [wantsMap, token, loadGl]);

  useEffect(() => { if (controller) controller.setRoute(modelRef.current.line); }, [controller, model.routeKey]);
  useEffect(() => {
    if (!controller) return;
    controller.setStops(modelRef.current);
    controller.fit(modelRef.current.bounds);
  }, [controller, model.stopsKey, model.routeKey]);
  useEffect(() => { if (controller) controller.setRider(modelRef.current.rider); }, [controller, riderSig]);

  let body;
  if (!model.hasPoints) body = <RouteMapFallback model={model} reason="no-points" />;
  else if (!token) body = <RouteMapFallback model={model} reason="no-token" />;
  else if (failed) body = <RouteMapFallback model={model} reason="load-failed" />;
  else {
    body = React.createElement('div', {
      ref: containerRef, role: 'region', 'aria-label': describeRouteMap(model),
      style: { width: '100%', height, background: COLORS.mapGround },
    });
  }

  return <View style={style}>
    <View style={styles.frame}>{body}</View>
    <RouteMapStatus model={model} />
  </View>;
}

const styles = StyleSheet.create({
  frame: { borderRadius: RADIUS.lg, overflow: 'hidden', backgroundColor: COLORS.mapGround },
});
