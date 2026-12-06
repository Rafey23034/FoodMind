const core = require('@foodmind/core/src/services/location');

const LAHORE = { lat: 31.5204, lng: 74.3587 };
const ISLAMABAD = { lat: 33.6844, lng: 73.0479 };

describe('geometry', () => {
  test('haversine matches known distances', () => {
    expect(core.haversineM(LAHORE, LAHORE)).toBe(0);
    expect(core.haversineM({ lat: 0, lng: 0 }, { lat: 1, lng: 0 })).toBeCloseTo(111195, -2);
    const lahoreToIslamabad = core.haversineM(LAHORE, ISLAMABAD);
    expect(lahoreToIslamabad).toBeGreaterThan(265000);
    expect(lahoreToIslamabad).toBeLessThan(275000);
    expect(core.haversineM(LAHORE, ISLAMABAD)).toBeCloseTo(core.haversineM(ISLAMABAD, LAHORE), 6);
  });

  test('coordinate validation and the Pakistan service area mirror the API', () => {
    expect(core.isValidCoordinate({ lat: 31, lng: 74 })).toBe(true);
    expect(core.isValidCoordinate({ lat: 91, lng: 0 })).toBe(false);
    expect(core.isValidCoordinate({ lat: '31', lng: 74 })).toBe(false);
    expect(core.isValidCoordinate({ lat: NaN, lng: 74 })).toBe(false);
    expect(core.isValidCoordinate(null)).toBe(false);
    expect(core.isInServiceArea(LAHORE)).toBe(true);
    expect(core.isInServiceArea({ lat: 22.9, lng: 74 })).toBe(false);
    expect(core.isInServiceArea({ lat: 31, lng: 78.1 })).toBe(false);
    expect(core.isInServiceArea({ lat: 37.7749, lng: -122.4194 })).toBe(false);
  });

  test('toPoint and normalizePolyline accept {lat,lng} and [lng,lat] and drop bad vertices', () => {
    expect(core.toPoint([74.3, 31.5])).toEqual({ lat: 31.5, lng: 74.3 });
    expect(core.toPoint({ lat: 31.5, lng: 74.3, extra: 1 })).toEqual({ lat: 31.5, lng: 74.3 });
    expect(core.toPoint({ lat: 'x', lng: 1 })).toBeNull();
    expect(core.normalizePolyline([[74, 31], [74.1, 31.1], [999, 0]])).toEqual([{ lat: 31, lng: 74 }, { lat: 31.1, lng: 74.1 }]);
    expect(core.normalizePolyline([[74, 31]])).toBeNull();
    expect(core.normalizePolyline(null)).toBeNull();
    expect(core.toLngLat([{ lat: 31, lng: 74 }])).toEqual([[74, 31]]);
  });

  test('pointAlong interpolates and clamps to the ends', () => {
    const path = [{ lat: 31, lng: 74 }, { lat: 31.01, lng: 74 }, { lat: 31.01, lng: 74.01 }];
    const firstLeg = core.haversineM(path[0], path[1]);
    expect(core.polylineLengthM(path)).toBeCloseTo(firstLeg + core.haversineM(path[1], path[2]), 6);
    expect(core.pointAlong(path, 0)).toEqual(path[0]);
    expect(core.pointAlong(path, -50)).toEqual(path[0]);
    const half = core.pointAlong(path, firstLeg / 2);
    expect(half.lat).toBeCloseTo(31.005, 6);
    expect(half.lng).toBe(74);
    const second = core.pointAlong(path, firstLeg + 100);
    expect(second.lat).toBeCloseTo(31.01, 6);
    expect(second.lng).toBeGreaterThan(74);
    expect(core.pointAlong(path, 1e9)).toEqual(path[2]);
    expect(core.pointAlong([], 5)).toBeNull();
  });

  test('bounds, simplification and distance formatting', () => {
    expect(core.boundsOf([{ lat: 31, lng: 74 }, { lat: 32, lng: 73 }, { lat: 'x', lng: 1 }])).toEqual({ sw: [73, 31], ne: [74, 32] });
    expect(core.boundsOf([])).toBeNull();
    const many = Array.from({ length: 1000 }, (_, i) => ({ lat: 31 + i / 1e4, lng: 74 }));
    const simple = core.simplifyPoints(many, 60);
    expect(simple.length).toBeLessThanOrEqual(61);
    expect(simple[0]).toBe(many[0]);
    expect(simple[simple.length - 1]).toBe(many[999]);
    expect(core.simplifyPoints(many.slice(0, 5), 60)).toHaveLength(5);
    expect(core.formatDistance(850)).toBe('850 m');
    expect(core.formatDistance(2449)).toBe('2.4 km');
    expect(core.formatDistance(25000)).toBe('25 km');
    expect(core.formatDistance(-1)).toBeNull();
    expect(core.formatDistance(undefined)).toBeNull();
  });
});

describe('freshness', () => {
  const now = Date.parse('2026-12-06T10:00:00.000Z');

  test('a position is stale only after 60 seconds', () => {
    expect(core.STALE_AFTER_MS).toBe(60000);
    expect(core.isStale('2026-12-06T09:59:30.000Z', now)).toBe(false);
    expect(core.isStale('2026-12-06T09:59:00.000Z', now)).toBe(false);
    expect(core.isStale('2026-12-06T09:58:59.999Z', now)).toBe(true);
  });

  test('describes age in plain words', () => {
    expect(core.locationFreshness(now - 2000, now).label).toBe('Updated just now');
    expect(core.locationFreshness(now - 12000, now).label).toBe('Updated 12 s ago');
    expect(core.locationFreshness(now - 180000, now)).toEqual({ stale: true, ageMs: 180000, label: 'Updated 3 min ago' });
    expect(core.locationFreshness(now - 2 * 3600000, now).label).toBe('Updated 2 h ago');
  });

  test('a missing or unreadable timestamp can never look fresh', () => {
    for (const value of [null, undefined, '', 'not a date', {}, NaN]) {
      expect(core.locationFreshness(value, now)).toEqual({ stale: true, ageMs: null, label: 'Update time unknown' });
    }
  });

  test('reads ISO strings, numbers, Dates and Firestore timestamps; future clock skew counts as now', () => {
    const at = now - 10000;
    expect(core.toMillis(new Date(at))).toBe(at);
    expect(core.toMillis(at)).toBe(at);
    expect(core.toMillis({ seconds: Math.floor(at / 1000), nanoseconds: 0 })).toBe(Math.floor(at / 1000) * 1000);
    expect(core.toMillis({ _seconds: 5 })).toBe(5000);
    expect(core.toMillis({ toMillis: () => at })).toBe(at);
    expect(core.locationFreshness(now + 30000, now)).toMatchObject({ stale: false, ageMs: 0 });
  });
});

describe('throttle', () => {
  const at = (clock, lat, lng = 74) => ({ lat, lng });

  test('sends the first position, then waits for the interval and some movement', () => {
    const clock = { t: 1000 };
    const throttle = core.createLocationThrottle({ now: () => clock.t });
    expect(throttle.accept(at(clock, 31))).toBe(true);
    clock.t += 1000;
    expect(throttle.accept(at(clock, 31.01))).toBe(false);
    clock.t += 3999;
    expect(throttle.accept(at(clock, 31.01))).toBe(false);
    clock.t += 1;
    expect(throttle.accept(at(clock, 31.01))).toBe(true);
  });

  test('a rider standing still sends nothing until the heartbeat', () => {
    const clock = { t: 0 };
    const throttle = core.createLocationThrottle({ now: () => clock.t });
    expect(throttle.accept(at(clock, 31))).toBe(true);
    clock.t += 10000;
    expect(throttle.accept(at(clock, 31.00001))).toBe(false);
    clock.t += 20000;
    expect(throttle.accept(at(clock, 31.00001))).toBe(true);
  });

  test('a rejected position does not restart the interval, and reset lets the next one through', () => {
    const clock = { t: 0 };
    const throttle = core.createLocationThrottle({ now: () => clock.t });
    throttle.accept(at(clock, 31));
    clock.t = 4000;
    expect(throttle.accept(at(clock, 31.01))).toBe(false);
    clock.t = 5000;
    expect(throttle.accept(at(clock, 31.01))).toBe(true);
    clock.t = 5100;
    throttle.reset();
    expect(throttle.accept(at(clock, 31.02))).toBe(true);
  });
});

describe('estimate and path walker', () => {
  test('the straight-line figure is always labelled as a rough estimate', () => {
    const estimate = core.straightLineEstimate(LAHORE, ISLAMABAD, { speedKmh: 60 });
    expect(estimate).toMatchObject({ isEstimate: true, basis: 'straight-line' });
    expect(estimate.label).toMatch(/straight-line.*not a driving route/i);
    expect(estimate.minutes).toBeGreaterThan(200);
    expect(core.straightLineEstimate(LAHORE, LAHORE).minutes).toBe(1);
    expect(core.straightLineEstimate(LAHORE, { lat: 'x' })).toBeNull();
  });

  test('walker moves at the requested speed and finishes exactly at the end', () => {
    const path = [{ lat: 31, lng: 74 }, { lat: 31.009, lng: 74 }];
    const walker = core.createPathWalker(path, { speedMps: 100 });
    expect(walker.totalM).toBeCloseTo(1000.7, 0);
    expect(walker.current()).toMatchObject({ progress: 0, done: false });
    const first = walker.advance(1000);
    expect(first.distanceM).toBeCloseTo(100, 6);
    expect(first.point.lat).toBeGreaterThan(31);
    expect(first.done).toBe(false);
    walker.advance(-5000);
    expect(walker.current().distanceM).toBeCloseTo(100, 6);
    const end = walker.advance(60000);
    expect(end).toMatchObject({ done: true, progress: 1 });
    expect(end.point).toEqual(path[1]);
  });

  test('walker needs a real path and a positive speed', () => {
    expect(core.createPathWalker([{ lat: 31, lng: 74 }])).toBeNull();
    expect(core.createPathWalker([{ lat: 31, lng: 74 }, { lat: 31.1, lng: 74 }], { speedMps: 0 })).toBeNull();
  });
});
