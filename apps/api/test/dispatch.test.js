const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { Timestamp } = require('firebase-admin/firestore');
const { suffix } = require('./repos-helpers');
const { SKIP, uniqueSpot, near, seedRider, worldAt, placeOrder } = require('./rider-helpers');

const rejectsWith = (promise, status, code) => assert.rejects(promise, error => {
  assert.equal(error.status, status, `expected status ${status}, got ${error.status}: ${error.message}`);
  if (code) assert.equal(error.code, code);
  return true;
});

describe('Firestore dispatch repo (emulator)', { skip: SKIP }, () => {
  const { adminDb } = require('../src/firebase');
  const dispatch = require('../src/repos/dispatch');
  const riders = require('../src/repos/riders');
  const orders = require('../src/repos/orders');
  const config = require('../src/config');

  const offerDoc = (orderId, riderId) => adminDb().doc(`deliveryOffers/${orderId}_${riderId}`);
  const offersOf = async orderId => (await adminDb().collection('deliveryOffers').where('orderId', '==', orderId).get()).docs;
  const statusOf = async (orderId, riderId) => (await offerDoc(orderId, riderId).get()).get('status');
  const rid = name => `${name}-${suffix()}`;
  const expire = (orderId, riderId) => offerDoc(orderId, riderId).update({ expiresAt: Timestamp.fromMillis(Date.now() - 1000) });

  async function scene({ status = 'ready' } = {}) {
    const spot = uniqueSpot();
    const { w, partner } = await worldAt(spot);
    const order = await placeOrder(w, partner, status);
    return { spot, w, partner, order };
  }

  describe('offerToRiders', () => {
    it('offers to the nearest eligible rider only and stores a contact-free summary', async () => {
      const { spot, order } = await scene();
      // Ineligible riders first, eligible ones last and in parallel, so a rider polling in another test process
      // (lazy dispatch) has almost no window to dispatch this order before the call below.
      await seedRider(rid('far'), { spot: near(spot, config.offer.radiusM + 2000) });
      await seedRider(rid('offline'), { spot: near(spot, 100), isOnline: false });
      await seedRider(rid('unapproved'), { spot: near(spot, 100), approved: false });
      await seedRider(rid('stale'), { spot: near(spot, 100), seenAgoMs: 10 * 60 * 1000 });
      await seedRider(rid('nolocation'), {});
      const [nearest, second] = await Promise.all([seedRider(rid('near'), { spot: near(spot, 300) }), seedRider(rid('second'), { spot: near(spot, 1200) })]);

      const offer = await dispatch.offerToRiders(order);
      assert.equal(offer.riderId, nearest);
      assert.equal(offer.orderId, order.id);
      assert.equal(offer.id, `${order.id}_${nearest}`);
      assert.ok(offer.distanceM >= 250 && offer.distanceM <= 350, `distance ${offer.distanceM}`);
      assert.ok(Date.parse(offer.expiresAt) > Date.now());

      const raw = (await offerDoc(order.id, nearest).get()).data();
      assert.equal(raw.status, 'pending');
      assert.equal(raw.deliveryFee, 150);
      assert.equal(raw.restaurant.name, order.restaurantName);
      assert.deepEqual(raw.destination.location, { lat: order.address.lat, lng: order.address.lng });
      assert.equal(raw.customerName, undefined);
      assert.equal(raw.customerPhone, undefined);
      assert.equal(raw.address, undefined);
      assert.equal((await offersOf(order.id)).length, 1);
      assert.equal(await dispatch.offerToRiders(order), null, 'one live offer per order');
      assert.equal((await offerDoc(order.id, second).get()).exists, false);
    });

    it('only offers orders that are waiting for a rider', async () => {
      const spot = uniqueSpot();
      const { w, partner } = await worldAt(spot);
      await seedRider(rid('r'), { spot });
      const placed = await placeOrder(w, partner, 'placed');
      assert.equal(await dispatch.offerToRiders(placed), null);
      assert.equal(await dispatch.offerToRiders({ id: 'does-not-exist' }), null);
      await assert.rejects(dispatch.offerToRiders({ id: 'a/b' }), error => error.status === 400);
      const preparing = await placeOrder(w, partner, 'preparing');
      assert.ok(await dispatch.offerToRiders(preparing), 'preparing orders can already be offered');
    });

    it('creates exactly one offer under concurrent calls', async () => {
      const { spot, order } = await scene();
      await Promise.all([0, 1, 2, 3].map(i => seedRider(rid(`r${i}`), { spot: near(spot, 100 * (i + 1)) })));
      const results = await Promise.all(Array.from({ length: 5 }, () => dispatch.offerToRiders(order)));
      // A rider polling in another test process may have dispatched this order first (lazy dispatch): at most one of ours wins.
      assert.ok(results.filter(Boolean).length <= 1);
      const live = (await offersOf(order.id)).filter(doc => doc.get('status') === 'pending');
      assert.equal(live.length, 1);
    });

    it('skips riders that are busy or already deciding another offer', async () => {
      const spot = uniqueSpot();
      const { w, partner } = await worldAt(spot);
      const busy = await seedRider(rid('busy'), { spot: near(spot, 50) });
      const deciding = await seedRider(rid('deciding'), { spot: near(spot, 60) });
      const free = await seedRider(rid('free'), { spot: near(spot, 900) });

      const first = await placeOrder(w, partner, 'ready');
      await orders.acceptDelivery({ orderId: first.id, riderId: busy });
      const second = await placeOrder(w, partner, 'ready');
      const decidingOffer = await dispatch.offerToRiders(second);
      assert.equal(decidingOffer.riderId, deciding, 'busy rider skipped even though nearest');

      const third = await placeOrder(w, partner, 'ready');
      const offer = await dispatch.offerToRiders(third);
      assert.equal(offer.riderId, free, 'rider with a pending offer skipped');
    });
  });

  describe('respond: decline, accept, expiry', () => {
    it('decline moves on to the next rider and never back to the same one', async () => {
      const { spot, order } = await scene();
      const a = await seedRider(rid('a'), { spot: near(spot, 100) });
      const b = await seedRider(rid('b'), { spot: near(spot, 500) });
      await dispatch.offerToRiders(order);

      const result = await dispatch.respondToOffer({ riderId: a, offerId: `${order.id}_${a}`, action: 'decline' });
      assert.deepEqual(result, { orderId: order.id, declined: true });
      assert.equal(await statusOf(order.id, a), 'declined');
      assert.equal(await statusOf(order.id, b), 'pending');
      assert.equal((await dispatch.getCurrentOffer(a)), null);
      assert.equal((await dispatch.getCurrentOffer(b)).orderId, order.id);

      await dispatch.respondToOffer({ riderId: b, offerId: `${order.id}_${b}`, action: 'decline' });
      assert.equal((await offersOf(order.id)).length, 2, 'no rider is offered twice');
      assert.equal((await orders.getOrder({ orderId: order.id, actor: { role: 'partner', id: order.partnerId } })).riderId, null);
    });

    it('a missed offer does not strand the order: the same rider is offered it again after the cooldown', async () => {
      const { spot, order } = await scene();
      const a = await seedRider(rid('a'), { spot: near(spot, 100) });
      assert.equal((await dispatch.offerToRiders(order)).riderId, a);

      await expire(order.id, a);
      await dispatch.sweepExpiredOffers();
      assert.equal(await statusOf(order.id, a), 'expired');
      assert.equal(await dispatch.offerToRiders(order), null, 'not again straight away');

      await offerDoc(order.id, a).update({ expiresAt: Timestamp.fromMillis(Date.now() - (config.offer.reofferAfterS + 5) * 1000) });
      const again = await dispatch.offerToRiders(order);
      assert.equal(again.riderId, a);
      assert.equal(await statusOf(order.id, a), 'pending');
      assert.equal((await offersOf(order.id)).length, 1, 'the expired offer document is replaced, not duplicated');
      assert.equal((await dispatch.getCurrentOffer(a)).orderId, order.id);
    });

    it('riders who have not seen the offer come first; a rider whose offer expired is the fallback', async () => {
      const { spot, order } = await scene();
      const a = await seedRider(rid('a'), { spot: near(spot, 100) });
      const b = await seedRider(rid('b'), { spot: near(spot, 1500) });
      assert.equal((await dispatch.offerToRiders(order)).riderId, a);
      const longAgo = () => Timestamp.fromMillis(Date.now() - (config.offer.reofferAfterS + 5) * 1000);

      await offerDoc(order.id, a).update({ expiresAt: longAgo() });
      await dispatch.sweepExpiredOffers();
      assert.equal(await statusOf(order.id, b), 'pending', 'the rider who has not had the offer yet gets it before a retry');
      assert.equal(await statusOf(order.id, a), 'expired');

      await offerDoc(order.id, b).update({ expiresAt: longAgo() });
      await dispatch.sweepExpiredOffers();
      assert.equal(await statusOf(order.id, a), 'pending', 'with nobody new left, the nearest rider is asked again');
      assert.equal(await statusOf(order.id, b), 'expired');
    });

    it('a rider who declined is never asked again, however long ago', async () => {
      const { spot, order } = await scene();
      const a = await seedRider(rid('a'), { spot: near(spot, 100) });
      await dispatch.offerToRiders(order);
      await dispatch.respondToOffer({ riderId: a, offerId: `${order.id}_${a}`, action: 'decline' });
      await offerDoc(order.id, a).update({ expiresAt: Timestamp.fromMillis(Date.now() - 24 * 60 * 60 * 1000) });
      assert.equal(await dispatch.offerToRiders(order), null);
      assert.equal(await statusOf(order.id, a), 'declined');
    });

    it('accept assigns the order atomically with a pickup secret and closes the offer', async () => {
      const { spot, order, partner } = await scene();
      const a = await seedRider(rid('a'), { spot: near(spot, 100) });
      await dispatch.offerToRiders(order);
      const result = await dispatch.respondToOffer({ riderId: a, offerId: `${order.id}_${a}`, action: 'accept' });
      assert.equal(result.order.riderId, a);
      assert.equal(result.order.rider.id, a);
      assert.equal(await statusOf(order.id, a), 'accepted');
      assert.match((await orders.getPickupCode({ orderId: order.id, actor: partner })).pickupCode, /^\d{4}$/);
      assert.equal(await dispatch.getCurrentOffer(a), null);
      await rejectsWith(dispatch.respondToOffer({ riderId: a, offerId: `${order.id}_${a}`, action: 'accept' }), 409, 'OFFER_ANSWERED');
    });

    it('an offer can only be answered by its rider', async () => {
      const { spot, order } = await scene();
      const a = await seedRider(rid('a'), { spot: near(spot, 100) });
      const intruder = await seedRider(rid('intruder'), { spot: near(spot, 100) });
      await dispatch.offerToRiders(order);
      await rejectsWith(dispatch.respondToOffer({ riderId: intruder, offerId: `${order.id}_${a}`, action: 'accept' }), 403);
      await rejectsWith(dispatch.respondToOffer({ riderId: a, offerId: 'nope', action: 'accept' }), 404, 'OFFER_NOT_FOUND');
      await rejectsWith(dispatch.respondToOffer({ riderId: a, offerId: `${order.id}_${a}`, action: 'maybe' }), 400);
      assert.equal(await statusOf(order.id, a), 'pending');
    });

    it('an expired offer cannot be accepted and the order moves to the next rider', async () => {
      const { spot, order } = await scene();
      const a = await seedRider(rid('a'), { spot: near(spot, 100) });
      const b = await seedRider(rid('b'), { spot: near(spot, 700) });
      await dispatch.offerToRiders(order);
      await expire(order.id, a);

      await rejectsWith(dispatch.respondToOffer({ riderId: a, offerId: `${order.id}_${a}`, action: 'accept' }), 409, 'OFFER_EXPIRED');
      assert.equal(await statusOf(order.id, a), 'expired');
      assert.equal(await statusOf(order.id, b), 'pending');
      assert.equal((await orders.getOrder({ orderId: order.id, actor: { role: 'partner', id: order.partnerId } })).riderId, null);
    });

    it('two riders racing for one order: exactly one wins, the loser gets 409', async () => {
      const { spot, order } = await scene();
      const a = await seedRider(rid('a'), { spot: near(spot, 100) });
      const b = await seedRider(rid('b'), { spot: near(spot, 200) });
      // Both hold a pending offer (e.g. the first one was swept just as the second was created).
      const base = { orderId: order.id, status: 'pending', expiresAt: Timestamp.fromMillis(Date.now() + 60000), offeredAt: Timestamp.now() };
      await offerDoc(order.id, a).set({ ...base, riderId: a });
      await offerDoc(order.id, b).set({ ...base, riderId: b });

      const results = await Promise.allSettled([
        dispatch.respondToOffer({ riderId: a, offerId: `${order.id}_${a}`, action: 'accept' }),
        dispatch.respondToOffer({ riderId: b, offerId: `${order.id}_${b}`, action: 'accept' }),
      ]);
      const wins = results.filter(result => result.status === 'fulfilled');
      const losses = results.filter(result => result.status === 'rejected');
      assert.equal(wins.length, 1);
      assert.equal(losses.length, 1);
      assert.equal(losses[0].reason.status, 409);
      assert.equal(losses[0].reason.code, 'NOT_WAITING_FOR_RIDER');
      const winner = wins[0].value.order.riderId;
      const loser = winner === a ? b : a;
      assert.equal(await statusOf(order.id, winner), 'accepted');
      assert.equal(await statusOf(order.id, loser), 'cancelled');
    });
  });

  describe('sweepExpiredOffers and lazy dispatch', () => {
    it('sweeps expired offers, tells nobody twice and offers the next rider', async () => {
      const { spot, order } = await scene();
      const a = await seedRider(rid('a'), { spot: near(spot, 100) });
      const b = await seedRider(rid('b'), { spot: near(spot, 600) });
      await dispatch.offerToRiders(order);
      assert.equal(await dispatch.sweepExpiredOffers() >= 0, true);
      assert.equal(await statusOf(order.id, a), 'pending', 'live offers are untouched');

      await expire(order.id, a);
      assert.ok(await dispatch.sweepExpiredOffers() >= 1);
      assert.equal(await statusOf(order.id, a), 'expired');
      assert.equal(await statusOf(order.id, b), 'pending');
      await dispatch.sweepExpiredOffers();
      assert.equal((await offersOf(order.id)).length, 2);
    });

    it('reading the current offer sweeps lazily (no background worker)', async () => {
      const { spot, order } = await scene();
      const a = await seedRider(rid('a'), { spot: near(spot, 100) });
      const b = await seedRider(rid('b'), { spot: near(spot, 600) });
      await dispatch.offerToRiders(order);
      assert.equal((await dispatch.getCurrentOffer(a)).orderId, order.id);
      await expire(order.id, a);
      assert.equal(await dispatch.getCurrentOffer(a), null);
      assert.equal((await dispatch.getCurrentOffer(b)).orderId, order.id);
    });

    it('a ready order that found no rider is offered when a rider comes online later', async () => {
      const { spot, order } = await scene();
      assert.equal(await dispatch.offerToRiders(order), null, 'nobody online yet');
      const late = await seedRider(rid('late'), { spot: near(spot, 400), isOnline: false });
      assert.equal(await dispatch.getCurrentOffer(late), null, 'offline riders get nothing');
      await riders.setOnline({ riderId: late, isOnline: true });
      const offer = await dispatch.getCurrentOffer(late);
      assert.equal(offer.orderId, order.id);
      assert.equal(offer.restaurant.name, order.restaurantName);
      assert.equal(offer.deliveryFee, 150);
    });

    it('a rider polling far from a waiting order does not dispatch it', async () => {
      const { order } = await scene();
      const faraway = await seedRider(rid('faraway'), { spot: uniqueSpot() });
      assert.equal(await dispatch.getCurrentOffer(faraway), null);
      assert.equal((await offersOf(order.id)).length, 0);
    });

    it('closes a live offer whose order was assigned elsewhere', async () => {
      const { spot, order } = await scene();
      const a = await seedRider(rid('a'), { spot: near(spot, 100) });
      const other = await seedRider(rid('other'), { spot: near(spot, 200), isOnline: false });
      await dispatch.offerToRiders(order);
      await orders.acceptDelivery({ orderId: order.id, riderId: other });
      assert.equal(await dispatch.getCurrentOffer(a), null);
      assert.equal(await statusOf(order.id, a), 'cancelled');
    });
  });

  describe('going offline', () => {
    it('declines the pending offers and offers those orders to the next rider', async () => {
      const { spot, order } = await scene();
      const a = await seedRider(rid('a'), { spot: near(spot, 100) });
      const b = await seedRider(rid('b'), { spot: near(spot, 800) });
      await dispatch.offerToRiders(order);
      const profile = await riders.setOnline({ riderId: a, isOnline: false });
      assert.equal(profile.isOnline, false);
      assert.equal(await statusOf(order.id, a), 'declined');
      assert.equal(await statusOf(order.id, b), 'pending');
    });
  });

  describe('sweepExpiredOffers export', () => {
    it('is exported with the call signature other modules rely on', () => {
      assert.equal(typeof dispatch.offerToRiders, 'function');
      assert.equal(typeof dispatch.sweepExpiredOffers, 'function');
      assert.equal(require('../src/services/dispatch').offerToRiders, dispatch.offerToRiders);
    });
  });
});
