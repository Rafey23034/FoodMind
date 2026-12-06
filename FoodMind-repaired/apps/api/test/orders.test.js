const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const config = require('../src/config');
const maps = require('../src/services/maps');
const { EMULATOR_SKIP, startApi, signUp, seedVenue, checkoutBody } = require('./helpers/order-emulator');

// Customer order routes against the Auth + Firestore emulators (skipped when they are not running):
//   npx firebase emulators:exec --only auth,firestore --project foodmind-d01fc "node --test apps/api/test/orders.test.js"
describe('customer order routes (emulators)', { skip: EMULATOR_SKIP }, () => {
  async function setup(t, venueOver) {
    const call = await startApi(t);
    const customer = await signUp(call, 'customer', 'Cara Customer');
    const partner = await signUp(call, 'partner', 'Pat Partner');
    const w = await seedVenue({ partner, customer, restaurantOver: venueOver });
    return { call, customer, partner, w };
  }
  const post = (call, user, path, body, headers) => call(path, { method: 'POST', token: user.token, body, headers });

  it('needs a signed-in customer', async t => {
    const { call, partner } = await setup(t);
    assert.equal((await call('/orders')).status, 401);
    assert.equal((await call('/orders', { token: partner.token })).status, 403);
    assert.equal((await post(call, partner, '/orders/quote', {})).status, 403);
  });

  it('quotes with server prices and ignores client prices', async t => {
    const { call, customer, w } = await setup(t);
    const quoted = await post(call, customer, '/orders/quote', {
      restaurantId: w.restaurantId, items: [{ menuItemId: w.pasta, quantity: 2, optionIds: ['extra-chicken'], price: 1 }], total: 1,
    });
    assert.equal(quoted.status, 200);
    const { quote } = quoted.json;
    assert.equal(quote.subtotal, 2400);
    assert.equal(quote.deliveryFee, 150);
    assert.equal(quote.platformFee, config.platformFee);
    assert.equal(quote.total, 2400 + 150 + config.platformFee);
    assert.equal(quote.discountAmount, 0);
    assert.deepEqual(quote.lines, quote.items);
    assert.deepEqual(quote.lines[0].options, [{ id: 'extra-chicken', name: 'Extra Chicken', priceDelta: 200 }]);

    const bad = await post(call, customer, '/orders/quote', { restaurantId: w.restaurantId, items: [{ menuItemId: w.pasta, optionIds: ['truffle'] }] });
    assert.equal(bad.status, 400);
    assert.equal(bad.json.code, 'OPTION_UNAVAILABLE');
    assert.equal((await post(call, customer, '/orders/quote', { restaurantId: 'nope', items: [{ menuItemId: w.pasta }] })).status, 404);
    assert.equal((await post(call, customer, '/orders/quote', { restaurantId: w.restaurantId, items: [] })).json.code, 'EMPTY_CART');
  });

  it('refuses to quote or place an order at a closed restaurant', async t => {
    const { call, customer, w } = await setup(t, { acceptingOrders: false });
    const quoted = await post(call, customer, '/orders/quote', { restaurantId: w.restaurantId, items: [{ menuItemId: w.burger }] });
    assert.equal(quoted.status, 409);
    assert.equal(quoted.json.code, 'RESTAURANT_CLOSED');
    assert.equal((await post(call, customer, '/orders', checkoutBody(w))).status, 409);
    assert.equal((await call('/orders', { token: customer.token })).json.orders.length, 0);
  });

  it('places an order exactly once per checkout attempt and returns the shape the apps read', async t => {
    const { call, customer, w } = await setup(t);
    assert.equal((await post(call, customer, '/orders', { ...checkoutBody(w), checkoutAttemptId: undefined })).json.code, 'INVALID_ATTEMPT_ID');
    assert.equal((await post(call, customer, '/orders', { ...checkoutBody(w), checkoutAttemptId: 'short' })).status, 400);

    const body = checkoutBody(w, { total: 1, items: [{ menuItemId: w.pasta, quantity: 2, optionIds: ['extra-chicken'], price: 1 }] });
    const created = await post(call, customer, '/orders', body);
    assert.equal(created.status, 201);
    const { order } = created.json;
    assert.equal(order.dbStatus, 'placed');
    assert.equal(order.status, 'Confirmed');
    assert.equal(order.partnerStage, 'new');
    assert.equal(order.restaurantId, w.restaurantId);
    assert.match(order.restaurant, /^Rest /);
    assert.equal(order.customerId, customer.uid);
    assert.equal(order.customerEmail, customer.email);
    assert.equal(order.total, 2400 + 150 + config.platformFee);
    assert.equal(order.subtotal, 2400);
    assert.equal(order.customerNote, 'Ring the bell');
    assert.equal(order.payment, 'cash');
    assert.equal(order.isPaid, false);
    assert.equal(order.address, 'House 0, Fictional Street');
    assert.deepEqual(order.destination.location, { lat: 31.52, lng: 74.35 });
    assert.deepEqual(order.restaurantLocation, { lat: 31.47, lng: 74.27 });
    assert.equal(order.rider, null);
    assert.equal(order.pickupCode, null);
    assert.deepEqual(order.items.map(({ id, menuItemId, dishId, name, price, quantity, lineTotal, options }) => ({ id, menuItemId, dishId, name, price, quantity, lineTotal, options })), [
      { id: '1', menuItemId: w.pasta, dishId: w.pasta, name: 'Creamy Pasta', price: 1200, quantity: 2, lineTotal: 2400, options: [{ id: 'extra-chicken', name: 'Extra Chicken', priceDelta: 200 }] },
    ]);

    const again = await post(call, customer, '/orders', body);
    assert.equal(again.status, 201);
    assert.equal(again.json.order.id, order.id);
    const changed = await post(call, customer, '/orders', { ...body, note: 'Different' });
    assert.equal(changed.status, 409);
    assert.equal(changed.json.code, 'CHECKOUT_ATTEMPT_MISMATCH');
    assert.equal((await call('/orders', { token: customer.token })).json.orders.length, 1);
  });

  it('accepts the attempt id as an Idempotency-Key header', async t => {
    const { call, customer, w } = await setup(t);
    const key = randomUUID();
    const body = { ...checkoutBody(w), checkoutAttemptId: undefined };
    const first = await post(call, customer, '/orders', body, { 'Idempotency-Key': key });
    const second = await post(call, customer, '/orders', body, { 'Idempotency-Key': key });
    assert.equal(first.status, 201);
    assert.equal(second.json.order.id, first.json.order.id);
  });

  it('lists and shows only the customer\'s own orders', async t => {
    const { call, customer, w } = await setup(t);
    const other = await signUp(call, 'customer', 'Other');
    const { order } = (await post(call, customer, '/orders', checkoutBody(w))).json;

    const list = await call('/orders', { token: customer.token });
    assert.deepEqual(list.json.orders.map(item => item.id), [order.id]);
    assert.equal((await call('/orders', { token: other.token })).json.orders.length, 0);
    assert.equal((await call(`/orders/${order.id}`, { token: customer.token })).json.order.id, order.id);
    assert.equal((await call(`/orders/${order.id}`, { token: other.token })).status, 403);
    assert.equal((await call('/orders/does-not-exist', { token: customer.token })).status, 404);
    assert.equal((await call(`/orders/${order.id}/tracking`, { token: other.token })).status, 403);
    assert.equal((await post(call, other, `/orders/${order.id}/cancel`)).status, 403);
  });

  it('cancels only while the order is still placed', async t => {
    const { call, customer, w } = await setup(t);
    const { order } = (await post(call, customer, '/orders', checkoutBody(w))).json;
    const cancelled = await post(call, customer, `/orders/${order.id}/cancel`);
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.json.order.dbStatus, 'cancelled');
    assert.equal(cancelled.json.order.status, 'Cancelled');
    assert.equal((await post(call, customer, `/orders/${order.id}/cancel`)).status, 409);

    const { adminDb } = require('../src/firebase');
    const accepted = (await post(call, customer, '/orders', checkoutBody(w))).json.order;
    await adminDb().doc(`orders/${accepted.id}`).update({ status: 'preparing' });
    assert.equal((await post(call, customer, `/orders/${accepted.id}/cancel`)).status, 409);
  });

  it('applies a voucher at checkout, spends it atomically and gives it back on cancellation', async t => {
    const { call, customer, w } = await setup(t);
    const { adminDb } = require('../src/firebase');
    const voucherId = `v-${randomUUID().slice(0, 8)}`;
    await adminDb().doc(`vouchers/${voucherId}`).set({ ownerId: customer.uid, value: 100, createdAt: new Date() });

    const quoted = await post(call, customer, '/orders/quote', { restaurantId: w.restaurantId, items: [{ menuItemId: w.burger }], voucherId });
    assert.equal(quoted.json.quote.discountAmount, 100);
    const { order } = (await post(call, customer, '/orders', checkoutBody(w, { items: [{ menuItemId: w.burger }], voucherId }))).json;
    assert.equal(order.discountAmount, 100);
    assert.equal(order.total, 500 + 150 + config.platformFee - 100);
    assert.equal((await adminDb().doc(`vouchers/${voucherId}`).get()).data().orderId, order.id);

    const reuse = await post(call, customer, '/orders', checkoutBody(w, { items: [{ menuItemId: w.burger }], voucherId }));
    assert.equal(reuse.status, 409);
    assert.equal(reuse.json.code, 'VOUCHER_USED');

    await post(call, customer, `/orders/${order.id}/cancel`);
    const voucher = (await adminDb().doc(`vouchers/${voucherId}`).get()).data();
    assert.equal(voucher.orderId, undefined);
    assert.equal(voucher.redeemedAt, undefined);
    assert.equal((await post(call, customer, '/orders/quote', { restaurantId: w.restaurantId, items: [{ menuItemId: w.burger }], voucherId })).json.quote.discountAmount, 100);
  });

  describe('tracking', () => {
    const withToken = (t, accessToken) => {
      const previous = config.mapbox.accessToken;
      config.mapbox.accessToken = accessToken;
      t.after(() => { config.mapbox.accessToken = previous; });
    };

    it('says the route is unavailable instead of inventing an ETA when Mapbox is not configured', async t => {
      withToken(t, '');
      const fetched = t.mock.method(global, 'fetch', global.fetch);
      const { call, customer, w } = await setup(t);
      const { order } = (await post(call, customer, '/orders', checkoutBody(w))).json;
      const tracking = await call(`/orders/${order.id}/tracking`, { token: customer.token });
      assert.equal(tracking.status, 200);
      assert.equal(tracking.json.order.id, order.id);
      assert.equal(tracking.json.route, null);
      assert.equal(tracking.json.eta, null);
      assert.equal(tracking.json.estimatedDeliveryAt, null);
      assert.equal(tracking.json.routeUnavailable.code, 'MAPBOX_NOT_CONFIGURED');
      assert.ok(!fetched.mock.calls.some(call => String(call.arguments[0]).includes('mapbox.com')));
    });

    it('returns the Mapbox route and an ETA that starts after the partner\'s preparation time', async t => {
      withToken(t, 'test-token');
      const { call, customer, w } = await setup(t);
      const { adminDb } = require('../src/firebase');
      const route = { distanceM: 3000, durationS: 600, provider: 'mapbox', coordinates: [{ lat: 31.47, lng: 74.27 }, { lat: 31.52, lng: 74.35 }] };
      const compute = t.mock.method(maps, 'computeRoute', async () => route);
      const { order } = (await post(call, customer, '/orders', checkoutBody(w))).json;
      const readyAt = new Date(Date.now() + 20 * 60000);
      await adminDb().doc(`orders/${order.id}`).update({ status: 'preparing', estimatedReadyAt: readyAt });

      const tracking = (await call(`/orders/${order.id}/tracking`, { token: customer.token })).json;
      assert.deepEqual(compute.mock.calls[0].arguments, [{ lat: 31.47, lng: 74.27 }, { lat: 31.52, lng: 74.35 }]);
      assert.deepEqual(tracking.route, route);
      assert.equal(tracking.eta.durationS, 600);
      assert.equal(new Date(tracking.estimatedDeliveryAt).getTime(), readyAt.getTime() + 600000);
      assert.equal(tracking.eta.estimatedDeliveryAt, tracking.estimatedDeliveryAt);
      assert.equal(tracking.routeUnavailable, null);

      // On the way: the route starts at the rider's last reported (here simulated) position.
      await adminDb().doc(`orders/${order.id}`).update({ status: 'picked_up', riderId: 'rider-x', rider: { id: 'rider-x', name: 'Rae', phone: null, vehicle: 'Bike' } });
      await adminDb().doc(`deliveryLocations/${order.id}`).set({ orderId: order.id, customerId: customer.uid, riderId: 'rider-x', lat: 31.5, lng: 74.3, simulated: true, updatedAt: new Date() });
      const moving = (await call(`/orders/${order.id}/tracking`, { token: customer.token })).json;
      assert.deepEqual(compute.mock.calls[1].arguments[0], { lat: 31.5, lng: 74.3 });
      assert.equal(moving.order.rider.name, 'Rae');
      assert.equal(moving.order.rider.location.simulated, true);
      assert.equal(moving.order.status, 'On the way');
    });

    it('has no route once the order is over', async t => {
      withToken(t, 'test-token');
      const { call, customer, w } = await setup(t);
      const compute = t.mock.method(maps, 'computeRoute', async () => { throw new Error('unexpected'); });
      const { order } = (await post(call, customer, '/orders', checkoutBody(w))).json;
      await post(call, customer, `/orders/${order.id}/cancel`);
      const tracking = (await call(`/orders/${order.id}/tracking`, { token: customer.token })).json;
      assert.equal(tracking.route, null);
      assert.equal(tracking.eta, null);
      assert.equal(tracking.routeUnavailable, null);
      assert.equal(compute.mock.callCount(), 0);
    });
  });
});
