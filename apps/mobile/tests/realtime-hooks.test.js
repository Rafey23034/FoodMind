process.env.EXPO_PUBLIC_FIREBASE_API_KEY = 'test-key';

import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { reducer as auth, login, logout } from '@foodmind/core/src/redux/authSlice';
import { reducer as orders } from '@foodmind/core/src/redux/ordersSlice';
import { createFakeAdapter, orderDoc, customer, partner, rider } from './realtime-fake-adapter';

const mockAdapter = { current: null };
jest.mock('@foodmind/ui/src/services/firestore', () => ({ getFirestoreAdapter: () => mockAdapter.current }));

const { getRealtimeManager, attachRealtime, configureRealtimeSinks } = require('@foodmind/ui/src/services/firestoreRealtime');
const { useOrders, useOrder, useRiderOffers, useDeliveryLocation } = require('@foodmind/ui/src/hooks/useRealtimeOrders');
const { useActiveRestaurants, useRestaurantMenu } = require('@foodmind/ui/src/hooks/useRealtimeCatalog');

let adapter;
let store;
const trees = [];

function Probe({ hook, args = [], out }) {
  out.current = hook(...args);
  return null;
}

async function mount(hook, args = []) {
  const out = { current: null };
  let tree;
  await act(async () => {
    tree = renderer.create(<Provider store={store}><Probe hook={hook} args={args} out={out} /></Provider>);
  });
  trees.push(tree);
  return { out, tree };
}

const feed = (docs, meta, path) => act(async () => { adapter.emit(docs, meta, path); });

beforeEach(() => {
  jest.useFakeTimers();
  adapter = createFakeAdapter();
  mockAdapter.current = adapter;
  store = configureStore({ reducer: { auth, orders } });
});

afterEach(async () => {
  for (const tree of trees.splice(0)) await act(async () => tree.unmount());
  getRealtimeManager().reset();
  jest.useRealTimers();
});

describe('useOrders', () => {
  test('loading, then data, then a confirmed-empty list are different states', async () => {
    store.dispatch(login(customer));
    const { out } = await mount(useOrders, ['customer']);
    expect(out.current).toMatchObject({ kind: 'loading', loading: true, empty: false, orders: [] });

    await feed([orderDoc('o1')]);
    expect(out.current).toMatchObject({ kind: 'ready', loading: false, empty: false, stale: false });
    expect(out.current.orders.map(order => order.id)).toEqual(['o1']);
    expect(out.current.orders[0].customerEmail).toBe(customer.email);

    await feed([]);
    expect(out.current).toMatchObject({ kind: 'empty', empty: true, orders: [] });
  });

  test('offline data is flagged stale; a listener error keeps data and reports retrying', async () => {
    store.dispatch(login(customer));
    const { out } = await mount(useOrders, ['customer']);
    await feed([orderDoc('o1')], { fromCache: true });
    expect(out.current).toMatchObject({ kind: 'stale', offline: true, stale: true });

    await act(async () => { adapter.fail({ code: 'unavailable' }); });
    expect(out.current).toMatchObject({ kind: 'stale', stale: true, error: { code: 'unavailable' } });
    expect(out.current.orders).toHaveLength(1);
    expect(out.current.message).toMatch(/reconnecting/i);

    await act(async () => { jest.advanceTimersByTime(1000); });
    await feed([orderDoc('o1')]);
    expect(out.current.kind).toBe('ready');
  });

  test('asking for a role other than the signed-in one subscribes to nothing', async () => {
    store.dispatch(login(customer));
    const { out } = await mount(useOrders, ['partner']);
    expect(out.current).toMatchObject({ kind: 'idle', orders: [] });
    expect(adapter.subscribe).not.toHaveBeenCalled();
  });

  test('signed out: idle, no listener', async () => {
    const { out } = await mount(useOrders, ['customer']);
    expect(out.current.kind).toBe('idle');
    expect(adapter.subscribe).not.toHaveBeenCalled();
  });

  test('two components share one listener and unmounting both detaches it', async () => {
    store.dispatch(login(customer));
    const a = await mount(useOrders, ['customer']);
    const b = await mount(useOrders, ['customer']);
    expect(adapter.subscribe).toHaveBeenCalledTimes(1);
    await feed([orderDoc('o1')]);
    expect(a.out.current.orders).toHaveLength(1);
    expect(b.out.current.orders).toHaveLength(1);

    await act(async () => a.tree.unmount());
    expect(adapter.active()).toHaveLength(1);
    await act(async () => b.tree.unmount());
    await act(async () => { jest.advanceTimersByTime(2000); }); // manager grace period
    expect(adapter.active()).toHaveLength(0);
  });

  test('logout (via the store attachment) detaches the listener and the screen goes idle; another account starts fresh', async () => {
    const detach = attachRealtime(store);
    await act(async () => { store.dispatch(login({ id: 'cust-a', role: 'customer', email: 'a@x.test' })); });
    const { out } = await mount(useOrders, ['customer']);
    await feed([orderDoc('o-a', { customerId: 'cust-a' })]);
    expect(out.current.orders.map(order => order.id)).toEqual(['o-a']);
    expect(adapter.active()).toHaveLength(1);

    await act(async () => { store.dispatch(logout()); });
    expect(adapter.active()).toHaveLength(0);
    expect(out.current).toMatchObject({ kind: 'idle', orders: [] });

    await act(async () => { store.dispatch(login({ id: 'cust-b', role: 'customer', email: 'b@x.test' })); });
    expect(adapter.latest().spec.where[0].value).toBe('cust-b');
    expect(out.current).toMatchObject({ kind: 'loading', orders: [] });
    detach();
  });

  test('partner and rider get their own scoped queries', async () => {
    store.dispatch(login(partner));
    await mount(useOrders, ['partner']);
    expect(adapter.latest().spec.where[0]).toEqual({ field: 'partnerId', op: '==', value: 'partner-1' });
  });
});

describe('useOrder and useDeliveryLocation', () => {
  const assigned = { status: 'picked_up', riderId: 'rider-1', rider: { id: 'rider-1', name: 'R', phone: null, vehicle: 'bike' } };

  test('a missing order is "not found", not loading or error', async () => {
    store.dispatch(login(customer));
    const { out } = await mount(useOrder, ['nope']);
    expect(out.current.loading).toBe(true);
    await feed([]);
    expect(out.current).toMatchObject({ notFound: true, order: null, kind: 'empty' });
  });

  test('the rider position is subscribed only while a rider is on the order and merged live', async () => {
    store.dispatch(login(customer));
    const { out } = await mount(useOrder, ['o1']);
    await feed([orderDoc('o1', { status: 'placed' })]);
    expect(adapter.active().map(listener => listener.spec.path)).toEqual(['orders']);

    await feed([orderDoc('o1', assigned)], undefined, 'orders');
    expect(adapter.active().map(listener => listener.spec.path).sort()).toEqual(['deliveryLocations', 'orders']);
    expect(out.current.order.rider.location).toBeNull();

    await feed([{ id: 'o1', data: { orderId: 'o1', riderId: 'rider-1', lat: 31.5, lng: 74.3, simulated: true, updatedAt: '2026-12-06T10:21:00.000Z' } }], undefined, 'deliveryLocations');
    expect(out.current.order.rider.location).toEqual({ lat: 31.5, lng: 74.3, simulated: true, updatedAt: '2026-12-06T10:21:00.000Z' });
    expect(out.current.location).toMatchObject({ lat: 31.5, lng: 74.3 });
  });

  test('useDeliveryLocation is empty until the first ping', async () => {
    store.dispatch(login(customer));
    const { out } = await mount(useDeliveryLocation, ['o1']);
    await feed([]);
    expect(out.current).toMatchObject({ kind: 'empty', location: null });
  });

  test('an order that is not in a non-empty list is "not found"; a cache-only answer does not claim that', async () => {
    store.dispatch(login(customer));
    const { out } = await mount(useOrder, ['other']);
    await feed([orderDoc('o1')], { fromCache: true });
    expect(out.current).toMatchObject({ notFound: false, order: null });
    await feed([orderDoc('o1')], { fromCache: false });
    expect(out.current).toMatchObject({ notFound: true, order: null, kind: 'empty' });
    await feed([orderDoc('o1'), orderDoc('other')]);
    expect(out.current).toMatchObject({ notFound: false, order: { id: 'other' } });
  });

  test('useOrder and useOrders share one listener and no query filters on the document id', async () => {
    store.dispatch(login(customer));
    await mount(useOrders, ['customer']);
    await mount(useOrder, ['o1']);
    expect(adapter.subscribe).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(adapter.listeners.map(listener => listener.spec))).not.toContain('__name__');
  });

  test('a ping for another order does not count as this order’s location', async () => {
    store.dispatch(login(customer));
    const { out } = await mount(useDeliveryLocation, ['o1']);
    await feed([{ id: 'o2', data: { orderId: 'o2', riderId: 'rider-1', lat: 1, lng: 2 } }]);
    expect(out.current).toMatchObject({ kind: 'empty', location: null });
    await feed([{ id: 'o2', data: { orderId: 'o2', riderId: 'rider-1', lat: 1, lng: 2 } }, { id: 'o1', data: { orderId: 'o1', riderId: 'rider-1', lat: 3, lng: 4 } }]);
    expect(out.current).toMatchObject({ kind: 'ready', location: { orderId: 'o1', lat: 3, lng: 4 } });
  });
});

describe('useRiderOffers', () => {
  test('only live offers are returned and an offer disappears when it expires', async () => {
    store.dispatch(login(rider));
    const { out } = await mount(useRiderOffers);
    const offer = (orderId, ms) => ({ id: `${orderId}_rider-1`, data: { orderId, riderId: 'rider-1', status: 'pending', distanceM: 700, deliveryFee: 100, restaurant: { name: 'Urban Bites' }, expiresAt: new Date(Date.now() + ms).toISOString() } });

    await feed([offer('a', 20000), offer('gone', -5000)]);
    expect(out.current.offers.map(item => item.orderId)).toEqual(['a']);
    expect(out.current.offer).toMatchObject({ orderId: 'a' });

    await act(async () => { jest.advanceTimersByTime(20100); });
    expect(out.current.offers).toEqual([]);
    expect(out.current.offer).toBeNull();
    expect(out.current.kind).toBe('ready'); // the listener still works; there is simply nothing to show
  });

  test('customers cannot subscribe to offers', async () => {
    store.dispatch(login(customer));
    const { out } = await mount(useRiderOffers);
    expect(out.current.kind).toBe('idle');
    expect(adapter.subscribe).not.toHaveBeenCalled();
  });
});

describe('public catalogue hooks', () => {
  test('work signed out and share listeners', async () => {
    const { out } = await mount(useActiveRestaurants);
    const menu = await mount(useRestaurantMenu, ['rest-1', { restaurantName: 'Urban Bites' }]);
    expect(adapter.subscribe).toHaveBeenCalledTimes(2);
    await feed([{ id: 'rest-1', data: { name: 'Urban Bites', ratingAverage: 4, status: 'active' } }], undefined, 'restaurants');
    expect(out.current.restaurants.map(restaurant => restaurant.name)).toEqual(['Urban Bites']);
    await feed([{ id: 'd1', data: { name: 'Zinger', restaurantId: 'rest-1', price: 500, available: false } }], undefined, 'restaurants/rest-1/menuItems');
    expect(menu.out.current.items[0]).toMatchObject({ name: 'Zinger', isAvailable: false, restaurant: 'Urban Bites' });
  });
});

describe('availability', () => {
  test('without Firebase configuration the layer is unavailable and never loads the SDK', () => {
    jest.isolateModules(() => {
      delete process.env.EXPO_PUBLIC_FIREBASE_API_KEY;
      delete process.env.EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR;
      const { isRealtimeAvailable, startRealtimeForUser } = require('@foodmind/ui/src/services/firestoreRealtime');
      expect(isRealtimeAvailable()).toBe(false);
      expect(startRealtimeForUser(customer, store)).toBe(false);
    });
    process.env.EXPO_PUBLIC_FIREBASE_API_KEY = 'test-key';
    expect(adapter.subscribe).not.toHaveBeenCalled();
  });

  test('configureRealtimeSinks feeds rider data from the session binding', async () => {
    const riderOffers = jest.fn();
    configureRealtimeSinks({ riderOffers });
    const detach = attachRealtime(store);
    await act(async () => { store.dispatch(login(rider)); });
    expect(adapter.active().map(listener => listener.spec.path)).toEqual(['deliveryOffers']);
    await feed([{ id: 'a_rider-1', data: { orderId: 'a', riderId: 'rider-1', status: 'pending', expiresAt: new Date(Date.now() + 60000).toISOString() } }]);
    expect(riderOffers).toHaveBeenCalledWith([expect.objectContaining({ orderId: 'a' })], expect.anything());
    detach();
    configureRealtimeSinks({ riderOffers: undefined });
  });
});
