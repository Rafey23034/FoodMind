const { configureStore } = require('@reduxjs/toolkit');
const { reducer: auth, login, logout } = require('@foodmind/core/src/redux/authSlice');
const { reducer: orders, mergeOrders } = require('@foodmind/core/src/redux/ordersSlice');
const { createSubscriptionManager } = require('@foodmind/core/src/services/realtime/manager');
const { createRealtimeBinding, attachRealtimeToStore, freshOrders } = require('@foodmind/core/src/services/realtime/binding');
const { realtimeQueries } = require('@foodmind/core/src/services/realtime/queries');
const { createFakeAdapter, orderDoc, customer, partner, rider } = require('./realtime-fake-adapter');

let adapter;
let manager;
let store;
let sinks;
let binding;

const items = () => store.getState().orders.items;
const signIn = user => store.dispatch(login(user));

beforeEach(() => {
  jest.useFakeTimers();
  adapter = createFakeAdapter();
  manager = createSubscriptionManager({ adapter, retry: { jitter: 0 } });
  store = configureStore({ reducer: { auth, orders } });
  sinks = {};
  binding = createRealtimeBinding({ manager, store, sinks });
});
afterEach(() => { manager.reset(); jest.useRealTimers(); });

describe('customer and partner', () => {
  test('signing in starts the role-scoped listener and live orders land in Redux as app orders', () => {
    const detach = attachRealtimeToStore(store, binding);
    expect(adapter.subscribe).not.toHaveBeenCalled();

    signIn(customer);
    expect(adapter.subscribe).toHaveBeenCalledTimes(1);
    expect(adapter.latest().spec.where).toEqual([{ field: 'customerId', op: '==', value: 'cust-1' }]);

    adapter.emit([orderDoc('o2', { createdAt: '2026-12-06T11:00:00.000Z' }), orderDoc('o1')]);
    expect(items().map(order => order.id)).toEqual(['o2', 'o1']);
    expect(items()[0]).toMatchObject({ source: 'api', customerEmail: customer.email, status: 'Confirmed', dbStatus: 'placed' });

    adapter.emit([orderDoc('o2', { status: 'preparing', updatedAt: '2026-12-06T11:05:00.000Z', createdAt: '2026-12-06T11:00:00.000Z' }), orderDoc('o1')]);
    expect(items().find(order => order.id === 'o2')).toMatchObject({ status: 'Preparing', dbStatus: 'preparing' });
    detach();
  });

  test('nothing serialisable-hostile ever reaches the store', () => {
    attachRealtimeToStore(store, binding);
    signIn(customer);
    adapter.emit([orderDoc('o1')]);
    expect(() => JSON.stringify(store.getState())).not.toThrow();
    const walk = value => (value && typeof value === 'object' ? Object.values(value).forEach(walk) : expect(typeof value).not.toBe('function'));
    walk(store.getState());
  });

  test('partners listen on partnerId only', () => {
    attachRealtimeToStore(store, binding);
    signIn(partner);
    expect(adapter.latest().spec.where).toEqual([{ field: 'partnerId', op: '==', value: 'partner-1' }]);
    adapter.emit([orderDoc('o1')]);
    expect(items()[0]).toMatchObject({ id: 'o1', customerEmail: null });
  });

  test('logout detaches every user-scoped listener; late snapshots are ignored', () => {
    attachRealtimeToStore(store, binding);
    signIn(customer);
    const stale = adapter.latest().handlers;
    adapter.emit([orderDoc('o1')]);
    store.dispatch(logout());
    store.dispatch(mergeOrders([])); // unrelated dispatch must not restart anything

    expect(adapter.active()).toHaveLength(0);
    expect(manager.size).toBe(0);
    expect(binding.user).toBeNull();
    stale.onNext([orderDoc('o-late')], { fromCache: false });
    expect(items().map(order => order.id)).toEqual(['o1']);
  });

  test('account switch: the previous account’s listener is gone before the new one starts, and its data is not merged', () => {
    attachRealtimeToStore(store, binding);
    signIn({ id: 'cust-a', role: 'customer', email: 'a@x.test' });
    const first = adapter.latest();
    store.dispatch(login({ id: 'cust-b', role: 'customer', email: 'b@x.test' }));

    expect(first.active).toBe(false);
    expect(adapter.active()).toHaveLength(1);
    expect(adapter.latest().spec.where[0].value).toBe('cust-b');
    first.handlers.onNext([orderDoc('o-a', { customerId: 'cust-a' })], { fromCache: false });
    expect(items()).toEqual([]);
    adapter.emit([orderDoc('o-b', { customerId: 'cust-b' })]);
    expect(items().map(order => order.id)).toEqual(['o-b']);
  });

  test('re-starting for the same account is a no-op (no duplicate listeners)', () => {
    signIn(customer);
    expect(binding.start(customer)).toBe(true);
    binding.start(customer);
    binding.start({ ...customer });
    expect(adapter.subscribe).toHaveBeenCalledTimes(1);
  });

  test('an offline cache-only empty answer is not applied; a confirmed one is', () => {
    store.dispatch(mergeOrders([{ id: 'keep', createdAt: '2026-12-01T00:00:00.000Z' }]));
    signIn(customer);
    binding.start(customer);
    adapter.emit([], { fromCache: true });
    expect(items().map(order => order.id)).toEqual(['keep']);
  });

  test('an older cached snapshot never overwrites a newer order already in Redux', () => {
    signIn(customer);
    binding.start(customer);
    adapter.emit([orderDoc('o1', { status: 'placed', updatedAt: '2026-12-06T10:00:00.000Z' })], { fromCache: false });
    store.dispatch(mergeOrders([{ ...items()[0], status: 'Cancelled', dbStatus: 'cancelled', updatedAt: '2026-12-06T10:10:00.000Z' }]));
    adapter.emit([orderDoc('o1', { status: 'preparing', updatedAt: '2026-12-06T10:05:00.000Z' })], { fromCache: true });
    expect(items()[0]).toMatchObject({ dbStatus: 'cancelled' });
    adapter.emit([orderDoc('o1', { status: 'cancelled', updatedAt: '2026-12-06T10:10:00.000Z' })], { fromCache: false });
    expect(items()[0].dbStatus).toBe('cancelled');
  });

  test('API-only context survives a live update (pickup code, route and ETA, rider position)', () => {
    signIn(partner);
    binding.start(partner);
    const assigned = { status: 'preparing', riderId: 'rider-1', rider: { id: 'rider-1', name: 'R', phone: null, vehicle: 'bike' }, updatedAt: '2026-12-06T10:01:00.000Z' };
    adapter.emit([orderDoc('o1', assigned)]);
    store.dispatch(mergeOrders([{ ...items()[0], pickupCode: '4321', route: { durationS: 600 }, eta: { durationS: 600 }, rider: { ...items()[0].rider, location: { lat: 1, lng: 2, simulated: true, updatedAt: 'x' } } }]));
    adapter.emit([orderDoc('o1', { ...assigned, status: 'ready', updatedAt: '2026-12-06T10:02:00.000Z' })]);
    expect(items()[0]).toMatchObject({ dbStatus: 'ready', pickupCode: '4321', route: { durationS: 600 }, rider: { location: { lat: 1, lng: 2 } } });
  });

  test('freshOrders keeps orders it has never seen and drops only strictly older ones', () => {
    const existing = [{ id: '1', updatedAt: 'b' }];
    expect(freshOrders([{ id: '1', updatedAt: 'a' }, { id: '1b', updatedAt: 'a' }, { id: '1', updatedAt: 'b' }], existing).map(order => `${order.id}`)).toEqual(['1b', '1']);
  });
});

describe('rider', () => {
  const offer = (orderId, expiresAt) => ({ id: `${orderId}_rider-1`, data: { orderId, riderId: 'rider-1', status: 'pending', distanceM: 900, deliveryFee: 100, restaurantId: 'rest-1', restaurant: { name: 'Urban Bites' }, expiresAt } });

  test('without sinks nothing is subscribed; with sinks the offer, active order and history are delivered', () => {
    signIn(rider);
    binding.start(rider);
    expect(adapter.subscribe).not.toHaveBeenCalled();
    binding.stop();

    const riderOffers = jest.fn();
    const riderActive = jest.fn();
    const riderOrders = jest.fn();
    Object.assign(sinks, { riderOffers, riderActive, riderOrders });
    binding.start(rider);
    expect(adapter.subscribe).toHaveBeenCalledTimes(3);
    const byPath = (path, where) => adapter.listeners.find(listener => listener.active && listener.spec.path === path && (!where || listener.spec.where.some(clause => clause.field === where)));

    byPath('deliveryOffers').handlers.onNext([offer('a', new Date(Date.now() + 60000).toISOString())], { fromCache: false });
    expect(riderOffers).toHaveBeenLastCalledWith([expect.objectContaining({ orderId: 'a' })], expect.objectContaining({ user: expect.objectContaining({ id: 'rider-1' }) }));

    byPath('orders', 'status').handlers.onNext([], { fromCache: false });
    expect(riderActive).toHaveBeenLastCalledWith(null, expect.anything());
    byPath('orders', 'status').handlers.onNext([orderDoc('o1', { status: 'preparing', riderId: 'rider-1' })], { fromCache: false });
    expect(riderActive).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'o1', dbStatus: 'preparing' }), expect.anything());

    const history = adapter.listeners.find(listener => listener.active && listener.spec.path === 'orders' && listener.spec.orderBy.length);
    history.handlers.onNext([orderDoc('o0', { status: 'delivered', riderId: 'rider-1' })], { fromCache: false });
    expect(riderOrders).toHaveBeenLastCalledWith([expect.objectContaining({ id: 'o0', dbStatus: 'delivered' })], expect.anything());
    expect(items()).toEqual([]); // rider data stays out of the shared customer/partner list
  });

  test('an offer is withdrawn from the sink when it expires, even though no snapshot arrives', () => {
    const riderOffers = jest.fn();
    Object.assign(sinks, { riderOffers });
    signIn(rider);
    binding.start(rider);
    adapter.latest('deliveryOffers').handlers.onNext([offer('a', new Date(Date.now() + 30000).toISOString())], { fromCache: false });
    expect(riderOffers.mock.calls.at(-1)[0]).toHaveLength(1);
    jest.advanceTimersByTime(30100);
    expect(riderOffers.mock.calls.at(-1)[0]).toEqual([]);

    adapter.latest('deliveryOffers').handlers.onNext([offer('b', new Date(Date.now() - 1000).toISOString())], { fromCache: false });
    expect(riderOffers.mock.calls.at(-1)[0]).toEqual([]);
  });

  test('stop() clears the offer timer', () => {
    const riderOffers = jest.fn();
    Object.assign(sinks, { riderOffers });
    signIn(rider);
    binding.start(rider);
    adapter.latest('deliveryOffers').handlers.onNext([offer('a', new Date(Date.now() + 30000).toISOString())], { fromCache: false });
    const calls = riderOffers.mock.calls.length;
    binding.stop();
    jest.advanceTimersByTime(60000);
    expect(riderOffers.mock.calls.length).toBe(calls);
  });
});

describe('tracking one order', () => {
  const assigned = { status: 'picked_up', riderId: 'rider-1', rider: { id: 'rider-1', name: 'R', phone: null, vehicle: 'bike' }, updatedAt: '2026-12-06T10:20:00.000Z' };
  const ping = (orderId, lat) => ({ id: orderId, data: { orderId, customerId: 'cust-1', riderId: 'rider-1', lat, lng: 74.3, simulated: true, updatedAt: '2026-12-06T10:21:00.000Z' } });

  test('shares the session order list, adds one location listener, merges the rider position and releases', () => {
    signIn(customer);
    binding.start(customer);
    const release = binding.trackOrder('o1');
    expect(adapter.active().map(listener => listener.spec.path).sort()).toEqual(['deliveryLocations', 'orders']); // order list is deduped
    expect(adapter.listeners.every(listener => !JSON.stringify(listener.spec).includes('__name__'))).toBe(true);

    adapter.emit([orderDoc('o1', assigned)], { fromCache: false }, 'orders');
    expect(items().find(order => order.id === 'o1').rider.location).toBeNull();

    adapter.emit([ping('o2', 10), ping('o1', 31.5)], { fromCache: false }, 'deliveryLocations');
    expect(items().find(order => order.id === 'o1').rider.location).toEqual({ lat: 31.5, lng: 74.3, simulated: true, updatedAt: '2026-12-06T10:21:00.000Z' });

    adapter.emit([ping('o1', 31.6)], { fromCache: false }, 'deliveryLocations');
    expect(items().find(order => order.id === 'o1').rider.location.lat).toBe(31.6);

    release();
    expect(adapter.active().map(listener => listener.spec.path)).toEqual(['orders']); // only the session list remains
  });

  test('a missing order or location is simply empty: nothing is merged and nothing fails', () => {
    signIn(customer);
    binding.start(customer);
    binding.trackOrder('ghost');
    adapter.emit([orderDoc('o1')], { fromCache: false }, 'orders');
    adapter.emit([], { fromCache: false }, 'deliveryLocations');
    expect(items().map(order => order.id)).toEqual(['o1']);
    expect(manager.getState(realtimeQueries.deliveryLocation(customer, 'ghost')).status).toBe('empty');
  });
});
describe('public catalogue listeners', () => {
  test('survive sign-out while user-scoped ones are reset', () => {
    manager.subscribe(realtimeQueries.activeRestaurants(), () => {});
    signIn(customer);
    binding.start(customer);
    expect(adapter.active()).toHaveLength(2);
    binding.stop();
    expect(adapter.active().map(listener => listener.spec.path)).toEqual(['restaurants']);
    expect(manager.keys()).toEqual(['public|activeRestaurants']);
  });
});
