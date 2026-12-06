import { getMapboxToken } from '@foodmind/ui/src/components/map/mapConfig';
import { buildRouteMapModel, buildStaticMapUrl, describeRouteMap } from '@foodmind/ui/src/components/map/routeMapModel';
import { routeMapPropsFromOrder } from '@foodmind/ui/src/components/map/trackingToRouteMap';

const NOW = Date.parse('2026-12-06T10:00:00.000Z');
const pickup = { lat: 31.47, lng: 74.27, label: 'Karahi House', address: 'Gulberg' };
const dropoff = { lat: 31.52, lng: 74.35, label: 'Home', address: 'DHA Phase 5' };
const route = { coordinates: [[74.27, 31.47], [74.3, 31.5], [74.35, 31.52]], etaMinutes: 14, distanceM: 4200 };
const fresh = { lat: 31.49, lng: 74.29, updatedAt: '2026-12-06T09:59:50.000Z', simulated: false };

describe('getMapboxToken', () => {
  test('accepts only public pk. tokens', () => {
    expect(getMapboxToken('pk.abc.def')).toBe('pk.abc.def');
    expect(getMapboxToken('  pk.abc  ')).toBe('pk.abc');
    expect(getMapboxToken('sk.secret')).toBeNull();
    expect(getMapboxToken('')).toBeNull();
    expect(getMapboxToken(undefined)).toBeNull();
    expect(getMapboxToken(123)).toBeNull();
  });
});

describe('buildRouteMapModel', () => {
  test('a real route gives an ETA and distance, and no notice', () => {
    const model = buildRouteMapModel({ pickup, dropoff, route }, NOW);
    expect(model.line).toHaveLength(3);
    expect(model.etaMinutes).toBe(14);
    expect(model.routeDistanceM).toBe(4200);
    expect(model.routeNotice).toBeNull();
    expect(model.hasPoints).toBe(true);
    expect(model.bounds.sw).toEqual([74.27, 31.47]);
  });

  test('the ETA follows estimatedDeliveryAt as the clock moves', () => {
    const withTime = { ...route, estimatedDeliveryAt: '2026-12-06T10:20:00.000Z' };
    expect(buildRouteMapModel({ pickup, dropoff, route: withTime }, NOW).etaMinutes).toBe(20);
    expect(buildRouteMapModel({ pickup, dropoff, route: withTime }, NOW + 15 * 60000).etaMinutes).toBe(5);
    expect(buildRouteMapModel({ pickup, dropoff, route: withTime }, NOW + 60 * 60000).etaMinutes).toBe(1);
  });

  test('without a route there is no ETA at all, only the API reason and a labelled straight-line distance', () => {
    const model = buildRouteMapModel({ pickup, dropoff, route: null, routeUnavailable: { message: 'Mapbox is not configured on the server.' } }, NOW);
    expect(model.line).toBeNull();
    expect(model.etaMinutes).toBeNull();
    expect(model.routeNotice).toBe('Mapbox is not configured on the server.');
    expect(model.straightLine).toMatchObject({ isEstimate: true, basis: 'straight-line' });
  });

  test('an unusable route or an etaMinutes without geometry is not trusted', () => {
    const noLine = buildRouteMapModel({ pickup, dropoff, route: { coordinates: [[74, 31]], etaMinutes: 9 } }, NOW);
    expect(noLine.line).toBeNull();
    expect(noLine.etaMinutes).toBeNull();
    const badEta = buildRouteMapModel({ pickup, dropoff, route: { ...route, etaMinutes: 'soon' } }, NOW);
    expect(badEta.etaMinutes).toBeNull();
  });

  test('rider freshness: fresh, stale and unknown', () => {
    expect(buildRouteMapModel({ pickup, dropoff, rider: fresh }, NOW).rider.freshness.stale).toBe(false);
    expect(buildRouteMapModel({ pickup, dropoff, rider: fresh }, NOW + 61000 + 10000).rider.freshness.stale).toBe(true);
    expect(buildRouteMapModel({ pickup, dropoff, rider: { lat: 31.49, lng: 74.29 } }, NOW).rider.freshness.stale).toBe(true);
    expect(buildRouteMapModel({ pickup, dropoff, rider: { ...fresh, simulated: true } }, NOW).rider.simulated).toBe(true);
  });

  test('invalid points are dropped instead of drawn', () => {
    const model = buildRouteMapModel({ pickup: { lat: 'x', lng: 1 }, dropoff, rider: { lat: 200, lng: 0 } }, NOW);
    expect(model.pickup).toBeNull();
    expect(model.rider).toBeNull();
    expect(model.stops).toHaveLength(1);
    expect(model.straightLine).toBeNull();
    expect(buildRouteMapModel({}, NOW).hasPoints).toBe(false);
    expect(buildRouteMapModel(undefined, NOW).hasPoints).toBe(false);
  });

  test('keys change with the route and stops but not with a rider move', () => {
    const a = buildRouteMapModel({ pickup, dropoff, rider: fresh, route }, NOW);
    const b = buildRouteMapModel({ pickup, dropoff, rider: { ...fresh, lat: 31.495 }, route: { ...route } }, NOW);
    expect(b.routeKey).toBe(a.routeKey);
    expect(b.stopsKey).toBe(a.stopsKey);
    const c = buildRouteMapModel({ pickup, dropoff, route: { ...route, coordinates: [[74.27, 31.47], [74.31, 31.49], [74.35, 31.52]] } }, NOW);
    expect(c.routeKey).not.toBe(a.routeKey);
    expect(buildRouteMapModel({ pickup: { ...pickup, lat: 31.48 }, dropoff, route }, NOW).stopsKey).not.toBe(a.stopsKey);
  });

  test('describeRouteMap names what is on the map', () => {
    expect(describeRouteMap(buildRouteMapModel({ pickup, dropoff, rider: { ...fresh, simulated: true } }, NOW)))
      .toBe('Delivery map, pickup Karahi House, drop-off Home, simulated rider');
  });
});

describe('buildStaticMapUrl', () => {
  const token = 'pk.test';

  test('is null without a token or without anything to draw', () => {
    expect(buildStaticMapUrl(buildRouteMapModel({ pickup, dropoff, route }, NOW), { token: null })).toBeNull();
    expect(buildStaticMapUrl(buildRouteMapModel({}, NOW), { token })).toBeNull();
  });

  test('draws the route, one pin per stop and the rider, framed automatically', () => {
    const url = new URL(buildStaticMapUrl(buildRouteMapModel({ pickup, dropoff, rider: fresh, route }, NOW), { token }));
    expect(url.origin + url.pathname.split('/static/')[0]).toBe('https://api.mapbox.com/styles/v1/mapbox/streets-v12');
    const overlay = decodeURIComponent(url.pathname);
    expect(overlay).toContain('geojson(');
    expect(overlay).toContain('pin-s-restaurant+fa542b(74.27,31.47)');
    expect(overlay).toContain('pin-s-home+211b18(74.35,31.52)');
    expect(overlay).toContain('pin-s-bicycle+239b66(74.29,31.49)');
    expect(url.pathname).toContain('/auto/600x300@2x');
    expect(url.searchParams.get('access_token')).toBe(token);
  });

  test('the rider pin is blue when simulated and grey when stale', () => {
    const simulated = buildStaticMapUrl(buildRouteMapModel({ pickup, dropoff, rider: { ...fresh, simulated: true } }, NOW), { token });
    expect(decodeURIComponent(simulated)).toContain('pin-s-bicycle+3b7dd8(');
    const stale = buildStaticMapUrl(buildRouteMapModel({ pickup, dropoff, rider: { ...fresh, updatedAt: '2026-12-06T09:00:00.000Z' } }, NOW), { token });
    expect(decodeURIComponent(stale)).toContain('pin-s-bicycle+c9c3be(');
  });

  test('a rider move changes only the rider pin, never the route overlay', () => {
    const urlFor = lat => decodeURIComponent(buildStaticMapUrl(buildRouteMapModel({ pickup, dropoff, route, rider: { ...fresh, lat } }, NOW), { token }));
    const geo = text => text.match(/geojson\(.*?\}\)/)[0];
    const [a, b] = [urlFor(31.49), urlFor(31.495)];
    expect(a).not.toBe(b);
    expect(geo(a)).toBe(geo(b));
  });

  test('a single point is centred instead of auto-framed', () => {
    const url = buildStaticMapUrl(buildRouteMapModel({ pickup }, NOW), { token });
    expect(url).toContain('/74.27,31.47,14/');
  });

  test('a very long route is shortened until the URL fits the Mapbox limit', () => {
    const coordinates = Array.from({ length: 5000 }, (_, i) => [74.27 + i * 0.00001234, 31.47 + i * 0.00001678]);
    const url = buildStaticMapUrl(buildRouteMapModel({ pickup, dropoff, rider: fresh, route: { coordinates, etaMinutes: 20, distanceM: 9000 } }, NOW), { token });
    expect(url.length).toBeLessThanOrEqual(8000);
    expect(decodeURIComponent(url)).toContain('geojson(');
  });
});

describe('routeMapPropsFromOrder', () => {
  const order = {
    dbStatus: 'picked_up',
    restaurant: 'Karahi House', restaurantAddress: 'Gulberg', restaurantLocation: { lat: 31.47, lng: 74.27 },
    destination: { label: 'Home', address: 'DHA Phase 5', location: { lat: 31.52, lng: 74.35 } },
    rider: { id: 'r1', name: 'Ali', location: { lat: 31.49, lng: 74.29, simulated: true, updatedAt: '2026-12-06T09:59:50.000Z' } },
  };
  const tracking = {
    route: { distanceM: 4200, durationS: 601, provider: 'mapbox', coordinates: [{ lat: 31.47, lng: 74.27 }, { lat: 31.52, lng: 74.35 }] },
    eta: { durationS: 601, estimatedDeliveryAt: '2026-12-06T10:10:00.000Z' }, estimatedDeliveryAt: '2026-12-06T10:10:00.000Z', routeUnavailable: null,
  };

  test('maps the order and a tracking response onto the RouteMap contract', () => {
    const props = routeMapPropsFromOrder(order, tracking);
    expect(props.pickup).toEqual({ lat: 31.47, lng: 74.27, label: 'Karahi House', address: 'Gulberg' });
    expect(props.dropoff).toEqual({ lat: 31.52, lng: 74.35, label: 'Home', address: 'DHA Phase 5' });
    expect(props.rider).toEqual({ lat: 31.49, lng: 74.29, updatedAt: '2026-12-06T09:59:50.000Z', simulated: true });
    expect(props.route).toEqual({ coordinates: [[74.27, 31.47], [74.35, 31.52]], distanceM: 4200, etaMinutes: 11, estimatedDeliveryAt: '2026-12-06T10:10:00.000Z' });
    expect(props.routeUnavailable).toBeNull();
    expect(buildRouteMapModel(props, NOW).etaMinutes).toBe(10);
  });

  test('passes the API reason through when there is no route', () => {
    const unavailable = { code: 'MAPBOX_NOT_CONFIGURED', message: 'Route and arrival time are unavailable: Mapbox is not configured on the server.' };
    const props = routeMapPropsFromOrder(order, { route: null, eta: null, routeUnavailable: unavailable });
    expect(props.route).toBeNull();
    expect(props.routeUnavailable).toBe(unavailable);
    expect(routeMapPropsFromOrder(order).routeUnavailable).toBeNull();
  });

  test('there is no rider pin without an assigned rider, a real position or an active order', () => {
    expect(routeMapPropsFromOrder({ ...order, rider: null }).rider).toBeUndefined();
    expect(routeMapPropsFromOrder({ ...order, rider: { id: 'r1', location: null } }).rider).toBeUndefined();
    expect(routeMapPropsFromOrder({ ...order, dbStatus: 'placed' }).rider).toBeUndefined();
    expect(routeMapPropsFromOrder({ ...order, dbStatus: 'delivered' }).rider).toBeUndefined();
  });

  test('a live position from the listener overrides the one on the order', () => {
    const live = { lat: 31.5, lng: 74.31, updatedAt: '2026-12-06T10:00:00.000Z', simulated: false };
    expect(routeMapPropsFromOrder(order, null, live).rider).toEqual(live);
  });

  test('missing orders and locations produce empty props, not placeholder pins', () => {
    expect(routeMapPropsFromOrder(null)).toEqual({ pickup: null, dropoff: null });
    const bare = routeMapPropsFromOrder({ dbStatus: 'placed', destination: {} });
    expect(bare.pickup).toBeNull();
    expect(bare.dropoff).toBeNull();
  });
});
