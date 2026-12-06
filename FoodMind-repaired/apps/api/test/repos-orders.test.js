const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { EMULATOR_SKIP, attemptId, seedWorld, checkoutRequest } = require('./repos-helpers');

// Rejection with a given HTTP status (and optional contract code).
const rejectsWith = (promise, status, code) => assert.rejects(promise, error => {
  assert.equal(error.status, status, `expected status ${status}, got ${error.status}: ${error.message}`);
  if (code) assert.equal(error.code, code);
  return true;
});

describe('Firestore order repo (emulator)', { skip: EMULATOR_SKIP }, () => {
  const { adminDb } = require('../src/firebase');
  const { orders } = require('../src/repos');
  const config = require('../src/config');

  const place = (w, over = {}, id = attemptId()) =>
    orders.createOrder({ customerId: w.customerId, checkoutAttemptId: id, request: checkoutRequest(w, over) });
  const customer = w => ({ role: 'customer', id: w.customerId });
  const partner = w => ({ role: 'partner', id: w.partnerId });
  const rider = id => ({ role: 'rider', id });
  const ordersOf = async customerId => (await adminDb().collection('orders').where('customerId', '==', customerId).get()).docs;

  describe('createOrder', () => {
    it('prices on the server and stores the documented shape', async () => {
      const w = await seedWorld();
      const id = attemptId();
      const order = await place(w, {}, id);

      assert.equal(order.status, 'placed');
      assert.equal(order.customerId, w.customerId);
      assert.equal(order.partnerId, w.partnerId);
      assert.equal(order.restaurantId, w.restaurantId);
      assert.equal(order.riderId, null);
      assert.equal(order.subtotal, 2400);
      assert.equal(order.deliveryFee, 150);
      assert.equal(order.platformFee, config.platformFee);
      assert.equal(order.total, 2400 + 150 + config.platformFee);
      assert.equal(typeof order.createdAt, 'string');
      assert.equal(typeof order.updatedAt, 'string');
      assert.equal(order.address.address, 'House 0, Fictional Street');
      assert.equal(order.note, 'Ring the bell');
      assert.equal(order.items.length, 1);
      assert.deepEqual(order.items[0].options, [{ id: 'extra-chicken', name: 'Extra Chicken', priceDelta: 200 }]);
      assert.equal(order.items[0].lineTotal, 2400);
      assert.equal(order.pickupCode, undefined, 'the pickup secret never rides on the order document');

      const raw = (await adminDb().doc(`orders/${order.id}`).get()).data();
      assert.equal(raw.riderId, null);
      assert.ok('riderId' in raw);
      const attempt = (await adminDb().doc(`checkoutAttempts/${id}`).get()).data();
      assert.equal(attempt.uid, w.customerId);
      assert.equal(attempt.orderId, order.id);
      assert.equal(typeof attempt.fingerprint, 'string');
    });

    it('ignores client-sent prices and totals', async () => {
      const w = await seedWorld();
      const order = await place(w, {
        total: 1, subtotal: 1, deliveryFee: 0,
        items: [{ menuItemId: w.pasta, quantity: 2, optionIds: ['extra-chicken'], price: 1, unitPrice: 1, lineTotal: 1 }],
      });
      assert.equal(order.subtotal, 2400);
      assert.equal(order.total, 2400 + 150 + config.platformFee);
    });

    it('is idempotent: the same attempt twice yields one order', async () => {
      const w = await seedWorld();
      const id = attemptId();
      const first = await place(w, {}, id);
      const second = await place(w, {}, id);
      assert.equal(second.id, first.id);
      assert.equal((await ordersOf(w.customerId)).length, 1);
    });

    it('is idempotent under concurrent retries', async () => {
      const w = await seedWorld();
      const id = attemptId();
      const results = await Promise.all([place(w, {}, id), place(w, {}, id), place(w, {}, id)]);
      assert.equal(new Set(results.map(order => order.id)).size, 1);
      assert.equal((await ordersOf(w.customerId)).length, 1);
    });

    it('treats a re-ordered option list as the same payload', async () => {
      const w = await seedWorld();
      const id = attemptId();
      const items = optionIds => [{ menuItemId: w.pasta, quantity: 1, optionIds }];
      await adminDb().doc(`restaurants/${w.restaurantId}/menuItems/${w.pasta}`).update({
        options: [{ id: 'a', name: 'A', priceDelta: 10, available: true }, { id: 'b', name: 'B', priceDelta: 20, available: true }],
      });
      const first = await place(w, { items: items(['a', 'b']) }, id);
      const second = await place(w, { items: items(['b', 'a']) }, id);
      assert.equal(second.id, first.id);
    });

    it('rejects a different payload that reuses an attempt id', async () => {
      const w = await seedWorld();
      const id = attemptId();
      await place(w, {}, id);
      await rejectsWith(place(w, { note: 'something else' }, id), 409, 'CHECKOUT_ATTEMPT_MISMATCH');
      await rejectsWith(place(w, { items: [{ menuItemId: w.burger, quantity: 1 }] }, id), 409, 'CHECKOUT_ATTEMPT_MISMATCH');
      assert.equal((await ordersOf(w.customerId)).length, 1);
    });

    it('does not let another customer reuse or read an attempt', async () => {
      const w = await seedWorld();
      const id = attemptId();
      await place(w, {}, id);
      await rejectsWith(orders.createOrder({ customerId: w.otherCustomerId, checkoutAttemptId: id, request: checkoutRequest(w) }), 409, 'CHECKOUT_ATTEMPT_MISMATCH');
      assert.equal((await ordersOf(w.otherCustomerId)).length, 0);
    });

    it('rejects unavailable, archived, unknown and other-restaurant items without writing anything', async () => {
      const w = await seedWorld();
      for (const menuItemId of [w.soldOut, w.archived, w.foreign, 'does-not-exist']) {
        const id = attemptId();
        await rejectsWith(place(w, { items: [{ menuItemId, quantity: 1 }] }, id), 400, 'ITEM_UNAVAILABLE');
        assert.equal((await adminDb().doc(`checkoutAttempts/${id}`).get()).exists, false);
      }
      await rejectsWith(place(w, { items: [{ menuItemId: w.pasta, quantity: 1, optionIds: ['truffle'] }] }), 400, 'OPTION_UNAVAILABLE');
      assert.equal((await ordersOf(w.customerId)).length, 0);
    });

    it('rejects paused or closed restaurants, bad addresses and invalid requests', async () => {
      const w = await seedWorld();
      await rejectsWith(place(w, { restaurantId: w.pausedRestaurantId }), 400, 'RESTAURANT_UNAVAILABLE');
      await adminDb().doc(`restaurants/${w.restaurantId}`).update({ acceptingOrders: false });
      await rejectsWith(place(w), 409, 'RESTAURANT_CLOSED');
      await adminDb().doc(`restaurants/${w.restaurantId}`).update({ acceptingOrders: true });
      await rejectsWith(place(w, { addressId: 'nope' }), 400);
      await rejectsWith(place(w, { restaurantId: 'no-such-restaurant' }), 404);
      await rejectsWith(orders.createOrder({ customerId: w.customerId, checkoutAttemptId: 'short', request: checkoutRequest(w) }), 400, 'INVALID_ATTEMPT_ID');
      assert.equal((await ordersOf(w.customerId)).length, 0);
    });

    it('cannot use another customer\'s address', async () => {
      const w = await seedWorld();
      await rejectsWith(orders.createOrder({ customerId: w.otherCustomerId, checkoutAttemptId: attemptId(), request: checkoutRequest(w) }), 400);
    });

    it('keeps an immutable snapshot when the menu changes later', async () => {
      const w = await seedWorld();
      const order = await place(w);
      await adminDb().doc(`restaurants/${w.restaurantId}/menuItems/${w.pasta}`).update({ price: 9999, name: 'Renamed' });
      const again = await orders.getOrder({ orderId: order.id, actor: customer(w) });
      assert.equal(again.total, order.total);
      assert.equal(again.items[0].name, 'Creamy Pasta');
      assert.equal(again.items[0].unitPrice, 1000);
    });
  });

  describe('transitions', () => {
    it('lets the partner accept (with prep time) and mark ready; delivery fields are set', async () => {
      const w = await seedWorld();
      const placed = await place(w);
      const accepted = await orders.transitionOrder({ orderId: placed.id, actor: partner(w), to: 'preparing', prepMinutes: 30 });
      assert.equal(accepted.status, 'preparing');
      assert.equal(accepted.prepMinutes, 30);
      assert.equal(typeof accepted.estimatedReadyAt, 'string');
      const ready = await orders.transitionOrder({ orderId: placed.id, actor: partner(w), to: 'ready' });
      assert.equal(ready.status, 'ready');
      const delayed = await orders.delayOrder({ orderId: placed.id, actor: partner(w), minutes: 10 });
      assert.equal(delayed.delayMinutes, 10);
      await rejectsWith(orders.delayOrder({ orderId: placed.id, actor: partner(w), minutes: 0 }), 400, 'INVALID_MINUTES');
    });

    it('lets the partner reject with a reason and the customer cancel while placed', async () => {
      const w = await seedWorld();
      const a = await place(w);
      const rejected = await orders.transitionOrder({ orderId: a.id, actor: partner(w), to: 'rejected', reason: 'Out of stock' });
      assert.equal(rejected.status, 'rejected');
      assert.equal(rejected.rejectionReason, 'Out of stock');
      const b = await place(w);
      assert.equal((await orders.transitionOrder({ orderId: b.id, actor: customer(w), to: 'cancelled' })).status, 'cancelled');
    });

    it('rejects invalid, closed and unauthorised transitions', async () => {
      const w = await seedWorld();
      const placed = await place(w);
      await rejectsWith(orders.transitionOrder({ orderId: placed.id, actor: partner(w), to: 'ready' }), 409, 'INVALID_TRANSITION');
      await rejectsWith(orders.transitionOrder({ orderId: placed.id, actor: partner(w), to: 'delivered' }), 403);
      await rejectsWith(orders.transitionOrder({ orderId: placed.id, actor: { role: 'partner', id: w.partner2Id }, to: 'preparing' }), 403);
      await rejectsWith(orders.transitionOrder({ orderId: placed.id, actor: { role: 'customer', id: w.otherCustomerId }, to: 'cancelled' }), 403);
      await rejectsWith(orders.transitionOrder({ orderId: placed.id, actor: rider(w.riderId), to: 'picked_up' }), 403);
      await rejectsWith(orders.transitionOrder({ orderId: placed.id, actor: partner(w), to: 'bogus' }), 400);
      await rejectsWith(orders.transitionOrder({ orderId: 'missing-order', actor: partner(w), to: 'preparing' }), 404);
      await orders.transitionOrder({ orderId: placed.id, actor: partner(w), to: 'preparing' });
      await rejectsWith(orders.transitionOrder({ orderId: placed.id, actor: customer(w), to: 'cancelled' }), 409);
      await rejectsWith(orders.transitionOrder({ orderId: placed.id, actor: partner(w), to: 'preparing' }), 409);
      const another = await place(w);
      await rejectsWith(orders.transitionOrder({ orderId: another.id, actor: partner(w), to: 'preparing', prepMinutes: 2 }), 400, 'INVALID_MINUTES');
      const raw = (await adminDb().doc(`orders/${placed.id}`).get()).data();
      assert.equal(raw.status, 'preparing');
    });

    it('runs the full rider flow: claim, pickup code, delivered', async () => {
      const w = await seedWorld();
      const placed = await place(w);
      await orders.transitionOrder({ orderId: placed.id, actor: partner(w), to: 'preparing' });
      const claimed = await orders.acceptDelivery({ orderId: placed.id, riderId: w.riderId });
      assert.equal(claimed.riderId, w.riderId);
      assert.equal(claimed.status, 'preparing');
      assert.equal(claimed.rider.name, 'Rider One');
      await orders.transitionOrder({ orderId: placed.id, actor: partner(w), to: 'ready' });

      await rejectsWith(orders.transitionOrder({ orderId: placed.id, actor: rider(w.riderId), to: 'picked_up', pickupCode: '0000x' }), 400, 'PICKUP_CODE_INVALID');
      await rejectsWith(orders.transitionOrder({ orderId: placed.id, actor: rider(w.riderId), to: 'picked_up' }), 400, 'PICKUP_CODE_INVALID');
      await rejectsWith(orders.getPickupCode({ orderId: placed.id, actor: rider(w.riderId) }), 403);
      await rejectsWith(orders.getPickupCode({ orderId: placed.id, actor: { role: 'partner', id: w.partner2Id } }), 403);
      const { pickupCode } = await orders.getPickupCode({ orderId: placed.id, actor: partner(w) });
      assert.match(pickupCode, /^\d{4}$/);

      await rejectsWith(orders.transitionOrder({ orderId: placed.id, actor: rider(w.rider2Id), to: 'picked_up', pickupCode }), 403);
      const picked = await orders.transitionOrder({ orderId: placed.id, actor: rider(w.riderId), to: 'picked_up', pickupCode });
      assert.equal(picked.status, 'picked_up');
      const done = await orders.transitionOrder({ orderId: placed.id, actor: rider(w.riderId), to: 'delivered', proofPhotoUrl: 'fixture://proof.png' });
      assert.equal(done.status, 'delivered');
      assert.equal(done.proofPhotoUrl, 'fixture://proof.png');
      await rejectsWith(orders.transitionOrder({ orderId: placed.id, actor: rider(w.riderId), to: 'delivered' }), 409, 'ORDER_CLOSED');
    });
  });

  describe('acceptDelivery', () => {
    const readyOrder = async w => {
      const placed = await place(w);
      await orders.transitionOrder({ orderId: placed.id, actor: partner(w), to: 'preparing' });
      await orders.transitionOrder({ orderId: placed.id, actor: partner(w), to: 'ready' });
      return placed.id;
    };

    it('lets exactly one of several racing riders win', async () => {
      const w = await seedWorld();
      const orderId = await readyOrder(w);
      const riders = [w.riderId, w.rider2Id];
      for (const n of [3, 4, 5]) {
        const id = `race-${n}-${w.p}`;
        await adminDb().doc(`users/${id}`).set({ name: `Racer ${n}`, role: 'rider' });
        await adminDb().doc(`riderProfiles/${id}`).set({ vehicle: 'Bike', approved: true, isOnline: true });
        riders.push(id);
      }
      const results = await Promise.allSettled(riders.map(riderId => orders.acceptDelivery({ orderId, riderId })));
      const winners = results.filter(result => result.status === 'fulfilled');
      const losers = results.filter(result => result.status === 'rejected');
      assert.equal(winners.length, 1);
      assert.equal(losers.length, riders.length - 1);
      for (const loser of losers) {
        assert.equal(loser.reason.status, 409);
        assert.equal(loser.reason.code, 'NOT_WAITING_FOR_RIDER');
      }
      const stored = (await adminDb().doc(`orders/${orderId}`).get()).data();
      assert.equal(stored.riderId, winners[0].value.riderId);
    });

    it('refuses unapproved riders, busy riders, closed orders and unknown orders', async () => {
      const w = await seedWorld();
      const orderId = await readyOrder(w);
      await rejectsWith(orders.acceptDelivery({ orderId, riderId: w.pendingRiderId }), 403, 'RIDER_NOT_APPROVED');
      await rejectsWith(orders.acceptDelivery({ orderId, riderId: 'no-profile' }), 403, 'RIDER_NOT_APPROVED');
      await rejectsWith(orders.acceptDelivery({ orderId: 'missing', riderId: w.riderId }), 404);
      await orders.acceptDelivery({ orderId, riderId: w.riderId });

      const second = await readyOrder(w);
      await rejectsWith(orders.acceptDelivery({ orderId: second, riderId: w.riderId }), 409, 'RIDER_BUSY');

      const placedOnly = await place(w);
      await rejectsWith(orders.acceptDelivery({ orderId: placedOnly.id, riderId: w.rider2Id }), 409, 'NOT_WAITING_FOR_RIDER');
    });

    it('lists open deliveries without customer contact details', async () => {
      const w = await seedWorld();
      const orderId = await readyOrder(w);
      const open = await orders.listOpenDeliveries({ riderId: w.rider2Id });
      const mine = open.find(entry => entry.id === orderId);
      assert.ok(mine);
      assert.equal(mine.restaurantName.startsWith('Rest'), true);
      assert.equal(mine.deliveryFee, 150);
      assert.deepEqual(Object.keys(mine.destination), ['location']);
      const text = JSON.stringify(mine);
      assert.ok(!text.includes('Customer One') && !text.includes('+920000000000') && !text.includes('Fictional Street'));
      await orders.acceptDelivery({ orderId, riderId: w.riderId });
      assert.equal((await orders.listOpenDeliveries({ riderId: w.rider2Id })).some(entry => entry.id === orderId), false);
    });
  });

  describe('scoped reads', () => {
    it('lists and gets only the actor\'s own orders', async () => {
      const w = await seedWorld();
      const mine = await place(w);
      // second customer needs an address of their own
      await adminDb().doc(`users/${w.otherCustomerId}/addresses/addr-b`).set({ label: 'Home', address: 'Elsewhere', lat: 31.4, lng: 74.2, isDefault: true });
      const theirs = await orders.createOrder({
        customerId: w.otherCustomerId, checkoutAttemptId: attemptId(),
        request: checkoutRequest(w, { addressId: 'addr-b', items: [{ menuItemId: w.burger, quantity: 1 }] }),
      });

      assert.deepEqual((await orders.listOrders({ actor: customer(w) })).map(order => order.id), [mine.id]);
      assert.deepEqual((await orders.listOrders({ actor: { role: 'customer', id: w.otherCustomerId } })).map(order => order.id), [theirs.id]);
      assert.equal((await orders.getOrder({ orderId: mine.id, actor: customer(w) })).id, mine.id);
      await rejectsWith(orders.getOrder({ orderId: mine.id, actor: { role: 'customer', id: w.otherCustomerId } }), 403);
      await rejectsWith(orders.getOrder({ orderId: mine.id, actor: { role: 'partner', id: w.partner2Id } }), 403);
      await rejectsWith(orders.getOrder({ orderId: mine.id, actor: rider(w.riderId) }), 403);
      await rejectsWith(orders.getOrder({ orderId: 'missing', actor: customer(w) }), 404);

      assert.deepEqual((await orders.listOrders({ actor: partner(w) })).map(order => order.id).sort(), [mine.id, theirs.id].sort());
      assert.deepEqual(await orders.listOrders({ actor: { role: 'partner', id: w.partner2Id } }), []);
      assert.deepEqual(await orders.listOrders({ actor: rider(w.riderId) }), []);

      await orders.transitionOrder({ orderId: mine.id, actor: partner(w), to: 'preparing' });
      await orders.acceptDelivery({ orderId: mine.id, riderId: w.riderId });
      assert.deepEqual((await orders.listOrders({ actor: rider(w.riderId) })).map(order => order.id), [mine.id]);
      assert.equal((await orders.getActiveOrderForRider(w.riderId)).id, mine.id);
      assert.equal(await orders.getActiveOrderForRider(w.rider2Id), null);
      await rejectsWith(orders.listOrders({ actor: { role: 'admin', id: 'x' } }), 403);
    });
  });
});
