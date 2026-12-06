import { createLocationThrottle } from '@foodmind/core/src/services/location';
import { createLocationTracker } from '@foodmind/ui/src/services/location/tracker';
import { createGpsSource } from '@foodmind/ui/src/services/location/gpsSource';
import { createSimulationSource } from '@foodmind/ui/src/services/location/simulationSource';
import { browserGeolocationProvider, expoLocationProvider } from '@foodmind/ui/src/services/location/providers';

const flush = () => new Promise(resolve => jest.requireActual('timers').setImmediate(resolve));

function fakeSource({ simulated = false, result = { ok: true } } = {}) {
  const source = {
    simulated, stop: jest.fn(),
    start: jest.fn(async handlers => { source.handlers = handlers; return result; }),
  };
  return source;
}

function setup({ simulated = false, result, send } = {}) {
  const clock = { t: 0 };
  const source = fakeSource({ simulated, result });
  const sendFn = send || jest.fn(async () => ({ throttled: false }));
  const events = { status: [], errors: [], positions: [] };
  const tracker = createLocationTracker({
    source, send: sendFn,
    throttle: createLocationThrottle({ now: () => clock.t }),
    onStatus: s => events.status.push(s), onError: e => events.errors.push(e), onPosition: p => events.positions.push(p),
  });
  return { clock, source, send: sendFn, events, tracker };
}

const at = lat => ({ lat, lng: 74.3, accuracyM: 9 });

describe('tracker', () => {
  test('sends throttled positions, with the simulated flag taken from the source', async () => {
    const { clock, source, send, tracker, events } = setup({ simulated: true });
    expect(await tracker.start()).toEqual({ ok: true, status: 'tracking' });
    source.handlers.onPosition({ ...at(31.5), simulated: false });
    await flush();
    clock.t = 1000;
    source.handlers.onPosition(at(31.501));
    clock.t = 5000;
    source.handlers.onPosition(at(31.502));
    await flush();
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[0][0]).toEqual({ lat: 31.5, lng: 74.3, accuracyM: 9, simulated: true });
    expect(send.mock.calls[1][0].lat).toBe(31.502);
    expect(events.positions).toHaveLength(3);
    expect(events.positions.every(p => p.simulated === true)).toBe(true);
    expect(events.status).toEqual(['starting', 'tracking']);
  });

  test('real GPS is never sent as simulated', async () => {
    const { source, send, tracker } = setup({ simulated: false });
    await tracker.start();
    source.handlers.onPosition({ ...at(31.5), simulated: true });
    await flush();
    expect(send.mock.calls[0][0].simulated).toBe(false);
  });

  test('positions outside the delivery area are reported and never sent', async () => {
    const { source, send, tracker, events } = setup();
    await tracker.start();
    source.handlers.onPosition({ lat: 37.77, lng: -122.42 });
    await flush();
    expect(send).not.toHaveBeenCalled();
    expect(events.errors[0]).toMatchObject({ code: 'OUT_OF_SERVICE_AREA' });
    expect(events.positions).toHaveLength(0);
  });

  test('never has two requests in flight', async () => {
    let release;
    const send = jest.fn(() => new Promise(resolve => { release = resolve; }));
    const { clock, source, tracker } = setup({ send });
    await tracker.start();
    source.handlers.onPosition(at(31.5));
    clock.t = 6000;
    source.handlers.onPosition(at(31.6));
    expect(send).toHaveBeenCalledTimes(1);
    release({});
    await flush();
    clock.t = 12000;
    source.handlers.onPosition(at(31.7));
    expect(send).toHaveBeenCalledTimes(2);
  });

  test('a failed send is reported and retried at the next position without waiting for the interval', async () => {
    const send = jest.fn().mockRejectedValueOnce(Object.assign(new Error('Network down'), { status: 503 })).mockResolvedValue({});
    const { clock, source, tracker, events } = setup({ send });
    await tracker.start();
    source.handlers.onPosition(at(31.5));
    await flush();
    expect(events.errors[0]).toMatchObject({ message: 'Network down', status: 503 });
    expect(tracker.status).toBe('tracking');
    clock.t = 1000;
    source.handlers.onPosition(at(31.5001));
    await flush();
    expect(send).toHaveBeenCalledTimes(2);
  });

  test('a 403 means this rider may no longer report: tracking stops', async () => {
    const send = jest.fn().mockRejectedValue(Object.assign(new Error('Forbidden'), { status: 403 }));
    const { source, tracker, events } = setup({ send });
    await tracker.start();
    source.handlers.onPosition(at(31.5));
    await flush();
    expect(source.stop).toHaveBeenCalledTimes(1);
    expect(tracker.status).toBe('stopped');
    expect(events.errors[0].status).toBe(403);
  });

  test('stop() cleans up once, and later positions are ignored', async () => {
    const { clock, source, send, tracker, events } = setup();
    await tracker.start();
    tracker.stop();
    tracker.stop();
    expect(source.stop).toHaveBeenCalledTimes(1);
    clock.t = 99999;
    source.handlers.onPosition(at(31.5));
    await flush();
    expect(send).not.toHaveBeenCalled();
    expect(events.status).toEqual(['starting', 'tracking', 'stopped']);
  });

  test('stop() during start wins over a late start result', async () => {
    let finish;
    const source = { simulated: false, stop: jest.fn(), start: jest.fn(() => new Promise(resolve => { finish = resolve; })) };
    const tracker = createLocationTracker({ source, send: jest.fn() });
    const starting = tracker.start();
    tracker.stop();
    finish({ ok: true });
    expect(await starting).toEqual({ ok: false, status: 'stopped' });
    expect(tracker.status).toBe('stopped');
  });

  test.each([['denied'], ['blocked'], ['unavailable']])('a %s permission is reported as that status, not as tracking', async reason => {
    const { tracker, source, events } = setup({ result: { ok: false, reason } });
    expect(await tracker.start()).toEqual({ ok: false, status: reason });
    expect(events.status).toEqual(['starting', reason]);
    expect(events.errors).toHaveLength(0);
    expect(source.stop).not.toHaveBeenCalled();
  });

  test('an unexpected start failure is an error with its message', async () => {
    const { tracker, events } = setup({ result: { ok: false, reason: 'error', error: new Error('boom') } });
    await tracker.start();
    expect(tracker.status).toBe('error');
    expect(events.errors[0]).toMatchObject({ code: 'START_FAILED', message: 'boom' });
  });

  test('the browser reporting PERMISSION_DENIED while tracking ends as denied', async () => {
    const { source, tracker, events } = setup();
    await tracker.start();
    source.handlers.onError({ code: 'PERMISSION_DENIED', message: 'User denied' });
    expect(tracker.status).toBe('denied');
    expect(source.stop).toHaveBeenCalled();
    expect(events.errors).toHaveLength(1);
  });

  test('a finished simulation completes the tracker', async () => {
    const { source, tracker } = setup({ simulated: true });
    await tracker.start();
    source.handlers.onComplete();
    expect(tracker.status).toBe('completed');
  });
});

describe('simulation through the tracker', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  test('a minute of simulated riding sends one request per 5 seconds, all flagged simulated, then cleans up', async () => {
    const send = jest.fn(async () => ({}));
    const source = createSimulationSource({ path: [{ lat: 31.5, lng: 74.3 }, { lat: 31.52, lng: 74.3 }], speedMps: 20, tickMs: 1000 });
    const tracker = createLocationTracker({ source, send });
    await tracker.start();
    await jest.advanceTimersByTimeAsync(60000);
    expect(send.mock.calls.length).toBeGreaterThanOrEqual(10);
    expect(send.mock.calls.length).toBeLessThanOrEqual(13);
    expect(send.mock.calls.every(([body]) => body.simulated === true)).toBe(true);
    tracker.stop();
    expect(jest.getTimerCount()).toBe(0);
    const count = send.mock.calls.length;
    await jest.advanceTimersByTimeAsync(20000);
    expect(send).toHaveBeenCalledTimes(count);
  });
});

describe('gps source and providers', () => {
  const provider = overrides => ({ requestPermission: jest.fn(async () => 'granted'), watch: jest.fn(async () => jest.fn()), ...overrides });

  test('does not watch without permission', async () => {
    for (const permission of ['denied', 'blocked', 'unavailable']) {
      const p = provider({ requestPermission: jest.fn(async () => permission) });
      expect(await createGpsSource({ provider: p }).start({})).toEqual({ ok: false, reason: permission });
      expect(p.watch).not.toHaveBeenCalled();
    }
  });

  test('watches after permission and stop() removes the watcher', async () => {
    const remove = jest.fn();
    const p = provider({ watch: jest.fn(async () => remove) });
    const source = createGpsSource({ provider: p, timeIntervalMs: 5000, distanceIntervalM: 10 });
    expect(source.simulated).toBe(false);
    expect(await source.start({ onPosition: jest.fn(), onError: jest.fn() })).toEqual({ ok: true });
    expect(p.watch.mock.calls[0][2]).toEqual({ timeIntervalMs: 5000, distanceIntervalM: 10 });
    source.stop();
    source.stop();
    expect(remove).toHaveBeenCalledTimes(1);
  });

  test('re-sends the last fix every keep-alive period until stopped, so a still rider stays fresh', async () => {
    jest.useFakeTimers();
    try {
      let emit;
      const p = provider({ watch: jest.fn(async onPosition => { emit = onPosition; return jest.fn(); }) });
      const onPosition = jest.fn();
      const source = createGpsSource({ provider: p, keepAliveMs: 30000 });
      await source.start({ onPosition, onError: jest.fn() });
      jest.advanceTimersByTime(30000);
      expect(onPosition).not.toHaveBeenCalled(); // nothing to repeat before the first fix
      emit({ lat: 31.5, lng: 74.3, accuracyM: 12, at: 1 });
      jest.advanceTimersByTime(60000);
      expect(onPosition).toHaveBeenCalledTimes(3); // the fix itself and two repeats
      expect(onPosition.mock.calls[2][0]).toMatchObject({ lat: 31.5, lng: 74.3, accuracyM: 12 });
      source.stop();
      jest.advanceTimersByTime(90000);
      expect(onPosition).toHaveBeenCalledTimes(3);
    } finally {
      jest.useRealTimers();
    }
  });

  test('stop() while permission is pending removes any watcher that starts afterwards', async () => {
    const remove = jest.fn();
    let grant;
    const p = provider({ requestPermission: () => new Promise(resolve => { grant = resolve; }), watch: jest.fn(async () => remove) });
    const source = createGpsSource({ provider: p });
    const starting = source.start({});
    source.stop();
    grant('granted');
    expect(await starting).toEqual({ ok: false, reason: 'stopped' });
    expect(p.watch).not.toHaveBeenCalled();
  });

  test('a provider that throws becomes an error result', async () => {
    const p = provider({ watch: jest.fn(async () => { throw new Error('no GPS'); }) });
    expect(await createGpsSource({ provider: p }).start({})).toMatchObject({ ok: false, reason: 'error' });
  });

  test('expo-location is used foreground-only and mapped to plain positions', async () => {
    const remove = jest.fn();
    const Location = {
      Accuracy: { Balanced: 3 },
      requestForegroundPermissionsAsync: jest.fn(async () => ({ granted: false, canAskAgain: false })),
      requestBackgroundPermissionsAsync: jest.fn(),
      startLocationUpdatesAsync: jest.fn(),
      watchPositionAsync: jest.fn(async (options, callback) => { Location.callback = callback; return { remove }; }),
    };
    const p = expoLocationProvider(Location);
    expect(await p.requestPermission()).toBe('blocked');
    Location.requestForegroundPermissionsAsync.mockResolvedValueOnce({ granted: false, canAskAgain: true });
    expect(await p.requestPermission()).toBe('denied');
    Location.requestForegroundPermissionsAsync.mockResolvedValueOnce({ granted: true });
    expect(await p.requestPermission()).toBe('granted');

    const onPosition = jest.fn();
    const stop = await p.watch(onPosition, jest.fn(), { timeIntervalMs: 4000, distanceIntervalM: 7 });
    expect(Location.watchPositionAsync.mock.calls[0][0]).toEqual({ accuracy: 3, timeInterval: 4000, distanceInterval: 7 });
    Location.callback({ coords: { latitude: 31.5, longitude: 74.3, accuracy: 12 }, timestamp: 123 });
    expect(onPosition).toHaveBeenCalledWith({ lat: 31.5, lng: 74.3, accuracyM: 12, at: 123 });
    stop();
    expect(remove).toHaveBeenCalled();
    expect(Location.requestBackgroundPermissionsAsync).not.toHaveBeenCalled();
    expect(Location.startLocationUpdatesAsync).not.toHaveBeenCalled();
  });

  test('browser geolocation reports unavailable, blocked and permission errors', async () => {
    expect(await browserGeolocationProvider({}).requestPermission()).toBe('unavailable');
    const geolocation = { watchPosition: jest.fn(() => 7), clearWatch: jest.fn() };
    const denied = { geolocation, permissions: { query: jest.fn(async () => ({ state: 'denied' })) } };
    expect(await browserGeolocationProvider(denied).requestPermission()).toBe('blocked');
    const prompt = { geolocation, permissions: { query: jest.fn(async () => ({ state: 'prompt' })) } };
    expect(await browserGeolocationProvider(prompt).requestPermission()).toBe('granted');
    const noPermissionsApi = { geolocation, permissions: { query: jest.fn(async () => { throw new Error('unsupported'); }) } };
    expect(await browserGeolocationProvider(noPermissionsApi).requestPermission()).toBe('granted');

    const onPosition = jest.fn();
    const onError = jest.fn();
    const stop = await browserGeolocationProvider(prompt).watch(onPosition, onError);
    const [success, failure] = geolocation.watchPosition.mock.calls[0];
    success({ coords: { latitude: 31.5, longitude: 74.3, accuracy: 20 }, timestamp: 5 });
    expect(onPosition).toHaveBeenCalledWith({ lat: 31.5, lng: 74.3, accuracyM: 20, at: 5 });
    failure({ code: 1, message: 'denied' });
    expect(onError).toHaveBeenCalledWith({ code: 'PERMISSION_DENIED', message: 'denied' });
    stop();
    expect(geolocation.clearWatch).toHaveBeenCalledWith(7);
  });
});
