const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { EMULATOR_SKIP, startApi, signUp, seedVenue, seedApprovedRider, deliverOrder, checkoutBody } = require('./helpers/order-emulator');

// Reviews, restaurant ratings and reward points against the Auth + Firestore emulators (skipped when not running):
//   npx firebase emulators:exec --only auth,firestore --project foodmind-d01fc "node --test apps/api/test/reviews.test.js"
describe('reviews and rewards (emulators)', { skip: EMULATOR_SKIP }, () => {
  const { adminDb } = require('../src/firebase');
  const rewards = require('../src/repos/rewards');
  const { transitionOrder } = require('../src/repos/orders');

  async function setup(t) {
    const call = await startApi(t);
    const customer = await signUp(call, 'customer', 'Cara Customer');
    const partner = await signUp(call, 'partner', 'Pat Partner');
    const rider = await seedApprovedRider(call);
    const w = await seedVenue({ partner, customer });
    const place = async () => (await call('/orders', { method: 'POST', token: customer.token, body: checkoutBody(w) })).json.order;
    const delivered = async () => deliverOrder(call, { partner, rider, orderId: (await place()).id });
    const review = (user, orderId, body, method = 'POST') => call(`/orders/${orderId}/review`, { method, token: user.token, body });
    const restaurant = async () => (await adminDb().doc(`restaurants/${w.restaurantId}`).get()).data();
    return { call, customer, partner, rider, w, place, delivered, review, restaurant };
  }

  describe('reward points', () => {
    it('are awarded once, on delivery, and never for an order that is not delivered', async t => {
      const { customer, place, delivered } = await setup(t);
      await place();
      assert.equal((await rewards.getSummary({ userId: customer.uid })).points, 0);

      const order = await delivered();
      let summary = await rewards.getSummary({ userId: customer.uid });
      assert.equal(summary.points, 20);
      assert.equal(summary.history[0].orderId, order.id);
      assert.equal(summary.history[0].kind, 'delivery');
      const ledger = (await adminDb().doc(`rewardLedger/delivery_${order.id}`).get()).data();
      assert.equal(ledger.userId, customer.uid);
      assert.equal(ledger.points, 20);

      // The same delivery cannot be applied twice, and a repeat attempt changes nothing.
      await assert.rejects(transitionOrder({ orderId: order.id, actor: { role: 'rider', id: order.riderId }, to: 'delivered' }), error => error.status === 409);
      assert.equal((await rewards.getSummary({ userId: customer.uid })).points, 20);

      await delivered();
      summary = await rewards.getSummary({ userId: customer.uid });
      assert.equal(summary.points, 40);
      assert.equal(summary.history.length, 2);
    });

    it('are not awarded for cancelled or rejected orders', async t => {
      const { call, customer, partner, place } = await setup(t);
      const a = await place();
      const b = await place();
      await call(`/orders/${a.id}/cancel`, { method: 'POST', token: customer.token });
      await call(`/partner/orders/${b.id}/reject`, { method: 'POST', token: partner.token, body: {} });
      assert.equal((await rewards.getSummary({ userId: customer.uid })).points, 0);
    });
  });

  describe('POST/PUT /orders/:id/review', () => {
    it('needs a delivered order that belongs to the customer', async t => {
      const { call, customer, place, delivered, review } = await setup(t);
      const stranger = await signUp(call, 'customer', 'Stranger');
      const open = await place();
      const early = await review(customer, open.id, { restaurantRating: 5 });
      assert.equal(early.status, 409);
      assert.equal(early.json.code, 'NOT_DELIVERED');

      const order = await delivered();
      assert.equal((await review(stranger, order.id, { restaurantRating: 5 })).status, 403);
      assert.equal((await review(customer, 'missing', { restaurantRating: 5 })).status, 404);
      assert.equal((await review(customer, order.id, { restaurantRating: 6 })).status, 400);
      assert.equal((await review(customer, order.id, {})).status, 400);
      assert.equal((await review(customer, order.id, { restaurantRating: 5, comment: 'x'.repeat(1001) })).status, 400);
      assert.equal((await review(customer, order.id, { restaurantRating: 4 }, 'PUT')).status, 404);
    });

    it('creates one review per order, shows it on the order and updates the restaurant rating', async t => {
      const { customer, w, delivered, review, call, restaurant } = await setup(t);
      const order = await delivered();
      const created = await review(customer, order.id, { restaurantRating: 4, riderRating: 5, comment: '  Tasty  ' });
      assert.equal(created.status, 201);
      assert.equal(created.json.order.reviewed, true);
      assert.deepEqual({ ...created.json.order.review, createdAt: undefined, updatedAt: undefined }, {
        restaurantRating: 4, riderRating: 5, comment: 'Tasty', createdAt: undefined, updatedAt: undefined,
      });

      const stored = (await adminDb().doc(`reviews/${order.id}`).get()).data();
      assert.equal(stored.customerId, customer.uid);
      assert.equal(stored.partnerId, order.partnerId);
      assert.equal(stored.restaurantId, w.restaurantId);
      assert.equal(stored.riderId, order.riderId);
      assert.equal(stored.rating, 4);
      const venue = await restaurant();
      assert.equal(venue.ratingCount, 1);
      assert.equal(venue.ratingAverage, 4);
      assert.equal((await adminDb().doc(`riderProfiles/${order.riderId}`).get()).data().ratingAverage, 5);

      const duplicate = await review(customer, order.id, { restaurantRating: 1 });
      assert.equal(duplicate.status, 409);
      assert.equal(duplicate.json.code, 'REVIEW_EXISTS');
      assert.equal((await restaurant()).ratingCount, 1);

      const shown = (await call(`/orders/${order.id}`, { token: customer.token })).json.order;
      assert.equal(shown.review.comment, 'Tasty');
      const listed = (await call('/orders', { token: customer.token })).json.orders.find(item => item.id === order.id);
      assert.equal(listed.reviewed, true);
      assert.equal(listed.updatedAt, order.updatedAt, 'reviewing does not change the order\'s update time');
    });

    it('edits a review and keeps the restaurant average exact', async t => {
      const { customer, delivered, review, restaurant } = await setup(t);
      const first = await delivered();
      const second = await delivered();
      await review(customer, first.id, { restaurantRating: 5, riderRating: 4 });
      await review(customer, second.id, { restaurantRating: 2 });
      assert.deepEqual([(await restaurant()).ratingCount, (await restaurant()).ratingAverage], [2, 3.5]);

      const edited = await review(customer, second.id, { restaurantRating: 4, comment: 'Better on reflection' }, 'PUT');
      assert.equal(edited.status, 200);
      assert.equal(edited.json.order.review.restaurantRating, 4);
      assert.equal(edited.json.order.review.comment, 'Better on reflection');
      assert.deepEqual([(await restaurant()).ratingCount, (await restaurant()).ratingAverage], [2, 4.5]);

      // Adding a rider rating later counts it once; editing the stars again replaces it.
      const rated = await review(customer, first.id, { restaurantRating: 5, riderRating: 2 }, 'PUT');
      assert.equal(rated.json.order.review.riderRating, 2);
      assert.equal((await adminDb().doc(`riderProfiles/${first.riderId}`).get()).data().ratingCount, 1);
      assert.equal((await adminDb().doc(`riderProfiles/${first.riderId}`).get()).data().ratingAverage, 2);
    });

    it('awards review points once, even when the review is edited', async t => {
      const { customer, delivered, review } = await setup(t);
      const order = await delivered();
      await review(customer, order.id, { restaurantRating: 5 });
      assert.equal((await rewards.getSummary({ userId: customer.uid })).points, 40);
      await review(customer, order.id, { restaurantRating: 3 }, 'PUT');
      await review(customer, order.id, { restaurantRating: 3 });
      assert.equal((await rewards.getSummary({ userId: customer.uid })).points, 40);
    });

    it('ignores a rider rating when no rider delivered the order', async t => {
      const { customer, place, review } = await setup(t);
      const order = await place();
      await adminDb().doc(`orders/${order.id}`).update({ status: 'delivered' });
      const created = await review(customer, order.id, { restaurantRating: 5, riderRating: 1 });
      assert.equal(created.status, 201);
      assert.equal(created.json.order.review.riderRating, null);
    });
  });
});
