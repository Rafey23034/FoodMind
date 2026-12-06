const { createSubscriptionManager } = require('@foodmind/core/src/services/realtime/manager');
const { realtimeQueries } = require('@foodmind/core/src/services/realtime/queries');
const { describeRealtime } = require('@foodmind/core/src/services/realtime/viewState');
const { createFakeAdapter, orderDoc, customer, partner } = require('./realtime-fake-adapter');

const retry = { baseMs: 1000, maxMs: 8000, jitter: 0, maxPermissionRetries: 2 };
const descriptor = (key = 'k1', map = docs => docs.map(doc => doc.id)) => ({ key, scope: 'user', spec: { path: 'things', where: [] }, map });

let adapter;
let manager;

beforeEach(() => {
  jest.useFakeTimers();
  adapter = createFakeAdapter();
  manager = createSubscriptionManager({ adapter, retry });
});
afterEach(() => { manager.reset(); jest.useRealTimers(); });

describe('loading, empty and data states', () => {
  test('a new subscription is loading, then ready with data', () => {
    const states = [];
    manager.subscribe(descriptor(), state => states.push(state));
    expect(manager.getState('k1')).toMatchObject({ status: 'loading', loading: true, empty: false, data: null });

    adapter.emit([{ id: 'a' }, { id: 'b' }]);
    expect(states).toHaveLength(1);
    expect(states[0]).toMatchObject({ status: 'ready', loading: false, empty: false, data: ['a', 'b'], fromCache: false, stale: false, error: null });
    expect(typeof states[0].lastUpdate).toBe('number');
  });

  test('a server-confirmed empty result is "empty", never "loading"', () => {
    manager.subscribe(descriptor(), () => {});
    adapter.emit([]);
    expect(manager.getState('k1')).toMatchObject({ status: 'empty', loading: false, empty: true, data: [] });
    expect(describeRealtime(manager.getState('k1')).kind).toBe('empty');
  });

  test('an empty answer from the cache before any server answer stays "loading" and is flagged offline', () => {
    manager.subscribe(descriptor(), () => {});
    adapter.emit([], { fromCache: true });
    expect(manager.getState('k1')).toMatchObject({ status: 'loading', loading: true, empty: false, fromCache: true });
    expect(describeRealtime(manager.getState('k1'))).toMatchObject({ kind: 'loading', offline: true });

    adapter.emit([], { fromCache: false });
    expect(manager.getState('k1').status).toBe('empty');
  });

  test('cached data is shown as stale until the server confirms it', () => {
    manager.subscribe(descriptor(), () => {});
    adapter.emit([{ id: 'a' }], { fromCache: true });
    expect(manager.getState('k1')).toMatchObject({ status: 'ready', stale: true, fromCache: true });
    expect(describeRealtime(manager.getState('k1'))).toMatchObject({ kind: 'stale', offline: true, stale: true });
    adapter.emit([{ id: 'a' }], { fromCache: false });
    expect(manager.getState('k1')).toMatchObject({ stale: false, fromCache: false });
    expect(describeRealtime(manager.getState('k1')).kind).toBe('ready');
  });

  test('a metadata-only snapshot keeps the same data reference', () => {
    manager.subscribe(descriptor(), () => {});
    adapter.emit([{ id: 'a' }], { fromCache: true });
    const first = manager.getState('k1').data;
    adapter.emit([{ id: 'a' }], { fromCache: false });
    expect(manager.getState('k1').data).toBe(first);
  });

  test('an unknown or disabled subscription is idle, not loading', () => {
    expect(manager.getState(null).status).toBe('idle');
    expect(describeRealtime(manager.getState(null)).kind).toBe('idle');
  });
});

describe('deduplication and reference counting', () => {
  test('two subscribers of one key share a single listener', () => {
    const first = jest.fn();
    const second = jest.fn();
    const releaseFirst = manager.subscribe(descriptor(), first);
    const releaseSecond = manager.subscribe(descriptor(), second);
    expect(adapter.subscribe).toHaveBeenCalledTimes(1);
    expect(manager.refCount('k1')).toBe(2);

    adapter.emit([{ id: 'a' }]);
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);

    releaseFirst();
    expect(adapter.active()).toHaveLength(1);
    adapter.emit([{ id: 'a' }, { id: 'b' }]);
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(2);

    releaseSecond();
    expect(adapter.active()).toHaveLength(0);
    expect(manager.has('k1')).toBe(false);
  });

  test('releasing twice only counts once, and the same function can subscribe twice', () => {
    const listener = jest.fn();
    const releaseA = manager.subscribe(descriptor(), listener);
    manager.subscribe(descriptor(), listener);
    releaseA();
    releaseA();
    expect(manager.refCount('k1')).toBe(1);
    adapter.emit([{ id: 'a' }]);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  test('different keys open different listeners', () => {
    manager.subscribe(descriptor('k1'), () => {});
    manager.subscribe(descriptor('k2'), () => {});
    expect(adapter.subscribe).toHaveBeenCalledTimes(2);
    expect(manager.keys().sort()).toEqual(['k1', 'k2']);
  });

  test('a subscriber that joins late can read the current state immediately', () => {
    manager.subscribe(descriptor(), () => {});
    adapter.emit([{ id: 'a' }]);
    manager.subscribe(descriptor(), () => {});
    expect(manager.getState('k1').data).toEqual(['a']);
    expect(adapter.subscribe).toHaveBeenCalledTimes(1);
  });

  test('grace period keeps a listener through quick screen transitions, then detaches it', () => {
    manager = createSubscriptionManager({ adapter, retry, graceMs: 2000 });
    const release = manager.subscribe(descriptor(), () => {});
    release();
    jest.advanceTimersByTime(1000);
    expect(adapter.active()).toHaveLength(1);
    const again = manager.subscribe(descriptor(), () => {});
    jest.advanceTimersByTime(5000);
    expect(adapter.subscribe).toHaveBeenCalledTimes(1);
    expect(adapter.active()).toHaveLength(1);
    again();
    jest.advanceTimersByTime(2001);
    expect(adapter.active()).toHaveLength(0);
    expect(manager.size).toBe(0);
  });
});

describe('reset (logout / account switch)', () => {
  test('detaches every listener, forgets state and ignores late callbacks', () => {
    const listener = jest.fn();
    const release = manager.subscribe(descriptor('k1'), listener);
    manager.subscribe(descriptor('k2'), () => {});
    const stale = adapter.latest().handlers;
    adapter.emit([{ id: 'a' }]);

    manager.reset();
    expect(adapter.active()).toHaveLength(0);
    expect(manager.size).toBe(0);
    expect(listener).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'idle' }));

    listener.mockClear();
    stale.onNext([{ id: 'late' }], { fromCache: false });
    stale.onError({ code: 'unavailable' });
    expect(listener).not.toHaveBeenCalled();
    expect(manager.has('k1')).toBe(false);
    release(); // no-op after reset
    expect(manager.size).toBe(0);
  });

  test('a pending retry never fires after reset', async () => {
    manager.subscribe(descriptor(), () => {});
    adapter.fail({ code: 'unavailable' });
    manager.reset();
    await jest.advanceTimersByTimeAsync(60000);
    expect(adapter.subscribe).toHaveBeenCalledTimes(1);
  });

  test('a filtered reset leaves public subscriptions running', () => {
    manager.subscribe({ ...descriptor('public|restaurants'), scope: 'public' }, () => {});
    manager.subscribe(descriptor('customer:u1|orders'), () => {});
    manager.reset(entry => entry.scope !== 'public');
    expect(manager.keys()).toEqual(['public|restaurants']);
    expect(adapter.active()).toHaveLength(1);
  });

  test('account switch: the second account gets its own subscription and never the first one’s data', () => {
    const states = { a: [], b: [] };
    const first = realtimeQueries.customerOrders({ id: 'cust-a', role: 'customer', email: 'a@x.test' });
    const second = realtimeQueries.customerOrders({ id: 'cust-b', role: 'customer', email: 'b@x.test' });
    expect(first.key).not.toBe(second.key);
    expect(first.spec.where[0]).toEqual({ field: 'customerId', op: '==', value: 'cust-a' });

    manager.subscribe(first, state => states.a.push(state));
    adapter.emit([orderDoc('o-a', { customerId: 'cust-a' })]);

    manager.reset();
    manager.subscribe(second, state => states.b.push(state));
    expect(manager.getState(second)).toMatchObject({ status: 'loading', data: null });
    expect(manager.getState(first).status).toBe('loading'); // unknown key: nothing remembered about account A
    expect(manager.has(first.key)).toBe(false);
    expect(adapter.latest().spec.where[0].value).toBe('cust-b');
    adapter.emit([orderDoc('o-b', { customerId: 'cust-b' })]);
    expect(states.b.at(-1).data.map(order => order.id)).toEqual(['o-b']);
    expect(states.a.some(state => state.data?.some?.(order => order.id === 'o-b'))).toBe(false);
  });
});

describe('errors and retry with backoff', () => {
  test('an error keeps the last data as stale, retries with exponential backoff and recovers', async () => {
    const states = [];
    manager.subscribe(descriptor(), state => states.push(state));
    adapter.emit([{ id: 'a' }]);

    adapter.fail({ code: 'unavailable', message: 'offline' });
    expect(manager.getState('k1')).toMatchObject({ status: 'error', loading: false, data: ['a'], stale: true, retrying: true, attempt: 1, error: { code: 'unavailable', permissionDenied: false } });
    expect(describeRealtime(manager.getState('k1'))).toMatchObject({ kind: 'stale', stale: true });
    expect(adapter.active()).toHaveLength(0); // the dead listener was released

    await jest.advanceTimersByTimeAsync(999);
    expect(adapter.subscribe).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(1);
    expect(adapter.subscribe).toHaveBeenCalledTimes(2);

    adapter.fail({ code: 'unavailable' });
    expect(manager.getState('k1').attempt).toBe(2);
    await jest.advanceTimersByTimeAsync(1999);
    expect(adapter.subscribe).toHaveBeenCalledTimes(2);
    await jest.advanceTimersByTimeAsync(1);
    expect(adapter.subscribe).toHaveBeenCalledTimes(3);

    adapter.emit([{ id: 'a' }, { id: 'b' }]);
    expect(manager.getState('k1')).toMatchObject({ status: 'ready', error: null, retrying: false, attempt: 0, data: ['a', 'b'] });

    adapter.fail({ code: 'unavailable' });
    await jest.advanceTimersByTimeAsync(1000); // backoff restarted from the base delay
    expect(adapter.subscribe).toHaveBeenCalledTimes(4);
  });

  test('backoff doubles up to the cap', async () => {
    manager.subscribe(descriptor(), () => {});
    const delays = [];
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const before = adapter.subscribe.mock.calls.length;
      adapter.fail({ code: 'unavailable' });
      let waited = 0;
      while (adapter.subscribe.mock.calls.length === before) { await jest.advanceTimersByTimeAsync(500); waited += 500; }
      delays.push(waited);
    }
    expect(delays).toEqual([1000, 2000, 4000, 8000, 8000, 8000]);
  });

  test('an error with no data yet is an error state', () => {
    manager.subscribe(descriptor(), () => {});
    adapter.fail({ code: 'unavailable' });
    expect(describeRealtime(manager.getState('k1')).kind).toBe('error');
  });

  test('a synchronous failure to start is reported and retried', async () => {
    adapter.subscribe.mockImplementationOnce(() => { throw Object.assign(new Error('sdk not ready'), { code: 'failed-precondition' }); });
    manager.subscribe(descriptor(), () => {});
    expect(manager.getState('k1')).toMatchObject({ status: 'error', error: { code: 'failed-precondition' }, retrying: true });
    await jest.advanceTimersByTimeAsync(1000);
    adapter.emit([{ id: 'a' }]);
    expect(manager.getState('k1').status).toBe('ready');
  });

  test('an error delivered while subscribe() is still running does not leave a live listener behind', async () => {
    adapter.subscribe.mockImplementationOnce((spec, handlers) => { handlers.onError({ code: 'unavailable' }); return jest.fn(); });
    manager.subscribe(descriptor(), () => {});
    expect(manager.getState('k1').status).toBe('error');
    await jest.advanceTimersByTimeAsync(1000);
    expect(adapter.subscribe).toHaveBeenCalledTimes(2);
    adapter.emit([{ id: 'a' }]);
    expect(manager.getState('k1').status).toBe('ready');
  });

  test('permission errors retry a few times (claims can lag), then stop until retried by hand', async () => {
    manager.subscribe(descriptor(), () => {});
    adapter.fail({ code: 'permission-denied' });
    expect(manager.getState('k1')).toMatchObject({ retrying: true, error: { permissionDenied: true } });
    await jest.advanceTimersByTimeAsync(1000);
    adapter.fail({ code: 'permission-denied' });
    await jest.advanceTimersByTimeAsync(2000);
    adapter.fail({ code: 'permission-denied' });
    expect(manager.getState('k1')).toMatchObject({ status: 'error', retrying: false });
    expect(describeRealtime(manager.getState('k1')).message).toMatch(/do not have access/i);

    await jest.advanceTimersByTimeAsync(60000);
    expect(adapter.subscribe).toHaveBeenCalledTimes(3);

    expect(manager.retry('k1')).toBe(true);
    expect(adapter.subscribe).toHaveBeenCalledTimes(4);
    adapter.emit([{ id: 'a' }]);
    expect(manager.getState('k1').status).toBe('ready');
  });

  test('prepareRetry runs before each resubscribe (token refresh hook)', async () => {
    const prepareRetry = jest.fn(() => Promise.resolve());
    manager = createSubscriptionManager({ adapter, retry, prepareRetry });
    manager.subscribe(descriptor(), () => {});
    adapter.fail({ code: 'permission-denied', message: 'x' });
    await jest.advanceTimersByTimeAsync(1000);
    expect(prepareRetry).toHaveBeenCalledWith(expect.objectContaining({ code: 'permission-denied', permissionDenied: true }));
    expect(adapter.subscribe).toHaveBeenCalledTimes(2);
  });

  test('retryFailed resubscribes every failed listener immediately and ignores healthy ones', () => {
    manager.subscribe(descriptor('bad'), () => {});
    adapter.fail({ code: 'unavailable' });
    manager.subscribe(descriptor('good'), () => {});
    adapter.emit([{ id: 'a' }]);
    expect(manager.retryFailed()).toBe(1);
    expect(adapter.subscribe).toHaveBeenCalledTimes(3);
    expect(manager.getState('good').status).toBe('ready');
  });

  test('a mapper that throws becomes a non-retrying error instead of crashing the listener', async () => {
    manager.subscribe(descriptor('k1', () => { throw new Error('bad document'); }), () => {});
    adapter.emit([{ id: 'a' }]);
    expect(manager.getState('k1')).toMatchObject({ status: 'error', retrying: false, error: { code: 'mapping-failed' } });
    await jest.advanceTimersByTimeAsync(60000);
    expect(adapter.subscribe).toHaveBeenCalledTimes(1);
  });
});

describe('throttling bursts', () => {
  test('the first snapshot is immediate; a burst collapses into one trailing update with the latest data', () => {
    manager = createSubscriptionManager({ adapter, retry, throttleMs: 500 });
    const listener = jest.fn();
    manager.subscribe(descriptor(), listener);
    adapter.emit([{ id: '1' }]);
    expect(listener).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(100);
    adapter.emit([{ id: '2' }]);
    adapter.emit([{ id: '3' }]);
    adapter.emit([{ id: '4' }]);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(manager.getState('k1').data).toEqual(['1']);

    jest.advanceTimersByTime(400);
    expect(listener).toHaveBeenCalledTimes(2);
    expect(manager.getState('k1').data).toEqual(['4']);
  });

  test('a throttled update is dropped when the subscription is released first', () => {
    manager = createSubscriptionManager({ adapter, retry, throttleMs: 500 });
    const listener = jest.fn();
    const release = manager.subscribe(descriptor(), listener);
    adapter.emit([{ id: '1' }]);
    adapter.emit([{ id: '2' }]);
    release();
    jest.advanceTimersByTime(1000);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  test('errors are never delayed by throttling', () => {
    manager = createSubscriptionManager({ adapter, retry, throttleMs: 5000 });
    const listener = jest.fn();
    manager.subscribe(descriptor(), listener);
    adapter.emit([{ id: '1' }]);
    adapter.emit([{ id: '2' }]);
    adapter.fail({ code: 'unavailable' });
    expect(manager.getState('k1').status).toBe('error');
    expect(manager.getState('k1').data).toEqual(['1']);
  });
});

describe('role scoping of the named queries', () => {
  test('queries refuse the wrong role and always carry the ownership filter', () => {
    expect(() => realtimeQueries.customerOrders(partner)).toThrow(/customer/);
    expect(() => realtimeQueries.riderOffers(customer)).toThrow(/rider/);
    expect(() => realtimeQueries.partnerOrders(null)).toThrow();
    expect(realtimeQueries.partnerOrders(partner).spec.where).toEqual([{ field: 'partnerId', op: '==', value: 'partner-1' }]);
    expect(realtimeQueries.customerOrders(customer).key).toBe('customer:cust-1|orders');
    expect(realtimeQueries.order(customer, 'o1').key).not.toBe(realtimeQueries.order(partner, 'o1').key);
  });
});
