const mappers = require('@foodmind/core/src/services/realtime/mappers');
const { realtimeQueries } = require('@foodmind/core/src/services/realtime/queries');
const apiOrders = require('../../api/src/utils/serialize-orders');
const apiRider = require('../../api/src/utils/serialize-rider');
const apiCatalog = require('../../api/src/utils/serialize-catalog');
const { orderDoc, customer, partner, rider } = require('./realtime-fake-adapter');

const assigned = orderDoc('o1', {
  status: 'picked_up', riderId: 'rider-1', rider: { id: 'rider-1', name: 'Rana', phone: '+920000000111', vehicle: 'bike' },
  assignedAt: '2026-12-06T10:05:00.000Z', pickedUpAt: '2026-12-06T10:20:00.000Z', prepMinutes: 15, estimatedReadyAt: '2026-12-06T10:15:00.000Z',
});
const withId = doc => ({ id: doc.id, ...doc.data });
const fix = { orderId: 'o1', riderId: 'rider-1', lat: 31.5, lng: 74.3, accuracyM: 20, simulated: true, updatedAt: '2026-12-06T10:21:00.000Z' };

describe('mappers produce the same JSON as the API serializers', () => {
  test('customer and partner orders', () => {
    const order = withId(assigned);
    for (const viewer of [customer, partner]) {
      expect(mappers.serializeOrder(order, { viewer, riderLocation: fix })).toEqual(apiOrders.serializeOrder(order, { viewer, riderLocation: fix }));
    }
    expect(mappers.serializeOrder(order, { viewer: customer }).customerEmail).toBe(customer.email);
    expect(mappers.serializeOrder(order, { viewer: partner }).customerEmail).toBeNull();
    expect(mappers.serializeOrder(withId(orderDoc('o0')), { viewer: customer }).rider).toBeNull();
  });

  test('assigned rider orders and offers', () => {
    const order = withId(assigned);
    expect(mappers.riderOrder(order, { riderLocation: fix })).toEqual(apiRider.riderOrder(order, { riderLocation: fix }));
    expect(mappers.riderOrder(order).pickupCode).toBeNull();
    const offer = { id: 'o2_rider-1', orderId: 'o2', riderId: 'rider-1', status: 'pending', distanceM: 800, deliveryFee: 100, restaurantId: 'rest-1', restaurant: { name: 'Urban Bites', address: 'Main', location: { lat: 1, lng: 2 } }, expiresAt: '2026-12-06T10:30:00.000Z' };
    expect(mappers.riderOffer(offer)).toEqual(apiRider.riderOffer(offer));
  });

  test('catalog documents', () => {
    const restaurant = { id: 'rest-1', name: 'Urban Bites', ratingAverage: 4.5, ratingCount: 12, deliveryFee: 100, prepTimeLabel: '25-35 min', acceptingOrders: true, status: 'active', location: { lat: 31, lng: 74 }, cuisine: 'Burgers' };
    expect(mappers.restaurant(restaurant)).toEqual(apiCatalog.restaurant(restaurant));
    const dish = { id: 'd1', restaurantId: 'rest-1', name: 'Zinger', price: 500, category: 'Burgers', sortOrder: 2, options: [{ id: 'o1', name: 'Cheese', priceDelta: 30 }, { id: 'o2', name: 'Gone', priceDelta: 10, available: false }], status: 'active', available: true };
    expect(mappers.menuItem(dish, { restaurantName: 'Urban Bites' })).toEqual(apiCatalog.menuItem(dish, { restaurantName: 'Urban Bites' }));
    expect(mappers.menuItem(dish, { forOwner: true })).toEqual(apiCatalog.menuItem(dish, { forOwner: true }));
  });

  test('Firestore timestamps (anything with toDate) become ISO strings', () => {
    const stamp = { toDate: () => new Date('2026-12-06T10:00:00.000Z') };
    expect(mappers.plain({ createdAt: stamp, nested: [{ at: stamp }] })).toEqual({ createdAt: '2026-12-06T10:00:00.000Z', nested: [{ at: '2026-12-06T10:00:00.000Z' }] });
  });

  test('withRiderLocation matches the API shape per role', () => {
    const order = mappers.serializeOrder(withId(assigned), { viewer: customer });
    expect(mappers.withRiderLocation(order, fix, 'customer').rider.location).toEqual({ lat: 31.5, lng: 74.3, simulated: true, updatedAt: fix.updatedAt });
    expect(mappers.withRiderLocation(mappers.riderOrder(withId(assigned)), fix, 'rider').rider.location).toEqual({ lat: 31.5, lng: 74.3 });
    expect(mappers.withRiderLocation(order, null, 'customer').rider.location).toBeNull();
    expect(mappers.withRiderLocation(null, fix, 'customer')).toBeNull();
  });
});

describe('named queries', () => {
  const docs = [orderDoc('older', { createdAt: '2026-12-05T10:00:00.000Z' }), orderDoc('newer')];

  test('customer orders: scoped query, API-shaped viewer email', () => {
    const query = realtimeQueries.customerOrders(customer);
    expect(query.spec).toEqual({ path: 'orders', where: [{ field: 'customerId', op: '==', value: 'cust-1' }], orderBy: [{ field: 'createdAt', direction: 'desc' }], limit: 50 });
    const [first] = query.map(docs);
    expect(first.customerEmail).toBe(customer.email);
    expect(first.status).toBe('Confirmed');
  });

  test('partner orders use partnerId and the partner view', () => {
    const query = realtimeQueries.partnerOrders(partner);
    expect(query.spec.where).toEqual([{ field: 'partnerId', op: '==', value: 'partner-1' }]);
    expect(query.map(docs)[0].customerEmail).toBeNull();
  });

  test('rider queries: history, active order and own pending offers', () => {
    expect(realtimeQueries.riderOrders(rider).spec.where).toEqual([{ field: 'riderId', op: '==', value: 'rider-1' }]);
    const active = realtimeQueries.riderActiveOrders(rider);
    expect(active.spec.where).toEqual([{ field: 'riderId', op: '==', value: 'rider-1' }, { field: 'status', op: 'in', value: ['preparing', 'ready', 'picked_up'] }]);
    expect(active.spec.orderBy).toEqual([]);
    expect(active.map([orderDoc('x', { status: 'preparing', riderId: 'rider-1', updatedAt: 'a', createdAt: '2026-12-05T00:00:00.000Z' }), orderDoc('y', { status: 'picked_up', riderId: 'rider-1' })]).map(order => order.id)).toEqual(['y', 'x']);

    const offers = realtimeQueries.riderOffers(rider);
    expect(offers.spec).toMatchObject({ path: 'deliveryOffers', where: [{ field: 'riderId', value: 'rider-1' }, { field: 'status', value: 'pending' }] });
    const mapped = offers.map([
      { id: 'a_rider-1', data: { orderId: 'a', riderId: 'rider-1', distanceM: 1, expiresAt: '2026-12-06T10:00:00.000Z', restaurant: { name: 'A' } } },
      { id: 'b_rider-1', data: { orderId: 'b', riderId: 'rider-1', distanceM: 2, expiresAt: '2026-12-06T11:00:00.000Z', restaurant: { name: 'B' } } },
    ]);
    expect(mapped.map(offer => offer.orderId)).toEqual(['b', 'a']);
    expect(mapped[0]).not.toHaveProperty('riderId'); // same shape as the API: no secrets/extra fields
  });

  test('a single order is the participant list plus a client selector (missing = empty, never a documentId filter)', () => {
    const list = realtimeQueries.customerOrders(customer);
    const order = realtimeQueries.order(customer, 'newer');
    expect(order.key).toBe(list.key); // shares the list listener
    expect(order.spec).toEqual(list.spec);
    expect(JSON.stringify(order.spec)).not.toContain('__name__');
    expect(realtimeQueries.order(partner, 'o1').key).toBe(realtimeQueries.partnerOrders(partner).key);
    expect(realtimeQueries.order(rider, 'o1').key).toBe(realtimeQueries.riderOrders(rider).key);
    expect(realtimeQueries.order(customer, 'o1').key).not.toBe(realtimeQueries.order(partner, 'o1').key);

    const mapped = order.map(docs);
    expect(order.select(mapped).map(item => item.id)).toEqual(['newer']);
    expect(realtimeQueries.order(customer, 'older').select(mapped).map(item => item.id)).toEqual(['older']);
    expect(realtimeQueries.order(customer, 'nope').select(mapped)).toEqual([]);
    expect(order.select(null)).toEqual([]);
    expect(() => realtimeQueries.order(customer, 'a/b')).toThrow(/order id/);
    expect(() => realtimeQueries.order(customer, '')).toThrow();
    // a custom list size is a different query, so it must not share a key with the default one
    expect(realtimeQueries.customerOrders(customer, { limit: 10 }).key).not.toBe(list.key);
  });

  test('delivery locations are the participant list plus a client selector', () => {
    for (const [user, field] of [[customer, 'customerId'], [partner, 'partnerId'], [rider, 'riderId']]) {
      const location = realtimeQueries.deliveryLocation(user, 'o1');
      expect(location.spec).toEqual({ path: 'deliveryLocations', where: [{ field, op: '==', value: user.id }] });
      expect(location.key).toBe(`${user.role}:${user.id}|locations`);
      expect(location.key).toBe(realtimeQueries.deliveryLocations(user).key);
    }
    const location = realtimeQueries.deliveryLocation(rider, 'o1');
    const mapped = location.map([{ id: 'o1', data: { ...fix } }, { id: 'o2', data: { ...fix, orderId: 'o2' } }, { id: 'o3', data: { riderId: 'rider-1' } }]);
    expect(mapped.map(item => item.orderId)).toEqual(['o1', 'o2']); // o3 has no usable fix yet
    expect(location.select(mapped)).toEqual([{ orderId: 'o1', riderId: 'rider-1', lat: 31.5, lng: 74.3, accuracyM: 20, simulated: true, updatedAt: fix.updatedAt }]);
    expect(realtimeQueries.deliveryLocation(rider, 'nope').select(mapped)).toEqual([]);
    expect(() => realtimeQueries.deliveryLocation(rider, 'a/b')).toThrow(/order id/);
  });
  test('public catalogue needs no user and filters on status active', () => {
    const restaurants = realtimeQueries.activeRestaurants();
    expect(restaurants.scope).toBe('public');
    expect(restaurants.spec).toEqual({ path: 'restaurants', where: [{ field: 'status', op: '==', value: 'active' }] });
    expect(restaurants.map([{ id: 'a', data: { name: 'A', ratingAverage: 3 } }, { id: 'b', data: { name: 'B', ratingAverage: 4.5 } }]).map(item => item.id)).toEqual(['b', 'a']);

    const menu = realtimeQueries.restaurantMenu('rest-1', { restaurantName: 'Urban Bites' });
    expect(menu.spec).toEqual({ path: 'restaurants/rest-1/menuItems', where: [{ field: 'status', op: '==', value: 'active' }] });
    const [dish] = menu.map([{ id: 'd2', data: { name: 'B', restaurantId: 'rest-1', sortOrder: 2 } }, { id: 'd1', data: { name: 'A', restaurantId: 'rest-1', sortOrder: 1, available: false } }]);
    expect(dish).toMatchObject({ id: 'd1', isAvailable: false, restaurant: 'Urban Bites' });
  });

  test('partner owner queries filter on ownerId (the rules branch for owners)', () => {
    expect(realtimeQueries.partnerRestaurants(partner).spec.where).toEqual([{ field: 'ownerId', op: '==', value: 'partner-1' }]);
    const menu = realtimeQueries.partnerMenu(partner, 'rest-1');
    expect(menu.spec.where).toEqual([{ field: 'ownerId', op: '==', value: 'partner-1' }]);
    expect(menu.map([{ id: 'd1', data: { name: 'A', status: 'archived', options: [{ id: 'o', name: 'x', available: false }] } }])[0]).toMatchObject({ isAvailable: false, options: [{ available: false }] });
  });
});
