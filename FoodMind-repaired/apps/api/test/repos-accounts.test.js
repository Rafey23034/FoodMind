const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { EMULATOR_SKIP, suffix, attemptId, seedWorld, checkoutRequest } = require('./repos-helpers');

const rejectsWith = (promise, status, code) => assert.rejects(promise, error => {
  assert.equal(error.status, status, `expected status ${status}, got ${error.status}: ${error.message}`);
  if (code) assert.equal(error.code, code);
  return true;
});

describe('Firestore users, addresses and riders repos (emulator)', { skip: EMULATOR_SKIP }, () => {
  const { adminDb } = require('../src/firebase');
  const { users, addresses, riders, orders } = require('../src/repos');

  describe('users', () => {
    it('creates and reads a profile; a second create conflicts', async () => {
      const uid = `u-${suffix()}`;
      assert.equal(await users.getUser(uid), null);
      const created = await users.createUser({ uid, name: 'Ayesha', email: 'a@demo.test', phone: '+920000000999', role: 'partner' });
      assert.deepEqual(
        { ...created, createdAt: undefined },
        { id: uid, name: 'Ayesha', email: 'a@demo.test', role: 'partner', phone: '+920000000999', avatarUrl: null, approvalStatus: 'pending', createdAt: undefined },
      );
      assert.equal((await users.getUser(uid)).approvalStatus, 'pending');
      await rejectsWith(users.createUser({ uid, name: 'Again', email: 'a@demo.test', role: 'partner' }), 409, 'PROFILE_EXISTS');
      const customer = await users.createUser({ uid: `c-${suffix()}`, name: 'Cust', email: 'c@demo.test', role: 'customer' });
      assert.equal(customer.approvalStatus, 'approved');
      await rejectsWith(users.createUser({ uid: `x-${suffix()}`, name: 'Bad', email: 'b@demo.test', role: 'admin' }), 400);
      await rejectsWith(users.createUser({ uid: `x-${suffix()}`, name: '', email: 'b@demo.test', role: 'rider' }), 400);
    });

    it('maps the seed document shape (status: active) to the API shape', async () => {
      const uid = `seed-${suffix()}`;
      await adminDb().doc(`users/${uid}`).set({ name: 'Seeded', email: 's@demo.test', phone: '+920000000101', role: 'customer', status: 'active', isDemo: true });
      const user = await users.getUser(uid);
      assert.equal(user.approvalStatus, 'approved');
      assert.equal(user.id, uid);
    });
  });

  describe('addresses', () => {
    const input = (label, over) => ({ label, address: `${label} street`, lat: 31.5, lng: 74.3, ...over });

    it('makes the first address default and keeps exactly one default', async () => {
      const uid = `u-${suffix()}`;
      const home = await addresses.createAddress(uid, input('Home'));
      assert.equal(home.isDefault, true);
      const work = await addresses.createAddress(uid, input('Work'));
      assert.equal(work.isDefault, false);
      const flagged = await addresses.createAddress(uid, input('Gym', { isDefault: true }));
      assert.equal(flagged.isDefault, true);

      let list = await addresses.listAddresses(uid);
      assert.equal(list.length, 3);
      assert.equal(list.filter(address => address.isDefault).length, 1);
      assert.equal(list[0].id, flagged.id);

      await addresses.makeDefault(uid, work.id);
      list = await addresses.listAddresses(uid);
      assert.deepEqual(list.filter(address => address.isDefault).map(address => address.id), [work.id]);
      assert.equal(list[0].id, work.id);
    });

    it('updates, deletes and promotes a new default; other users cannot touch them', async () => {
      const uid = `u-${suffix()}`;
      const home = await addresses.createAddress(uid, input('Home'));
      const work = await addresses.createAddress(uid, input('Work'));

      const updated = await addresses.updateAddress(uid, work.id, { label: 'Office', lat: 31.6, instructions: 'Gate 2' });
      assert.equal(updated.label, 'Office');
      assert.equal(updated.lat, 31.6);
      assert.equal(updated.lng, 74.3);
      assert.equal(updated.instructions, 'Gate 2');
      assert.equal(updated.isDefault, false);

      await rejectsWith(addresses.updateAddress(`other-${suffix()}`, work.id, { label: 'Hijack' }), 404);
      await rejectsWith(addresses.deleteAddress(`other-${suffix()}`, work.id), 404);
      await rejectsWith(addresses.makeDefault(`other-${suffix()}`, work.id), 404);
      await rejectsWith(addresses.updateAddress(uid, work.id, { lat: 200 }), 400);
      await rejectsWith(addresses.updateAddress(uid, work.id, { label: '' }), 400);

      await addresses.deleteAddress(uid, home.id);
      const list = await addresses.listAddresses(uid);
      assert.deepEqual(list.map(address => [address.id, address.isDefault]), [[work.id, true]]);
      assert.equal(await addresses.getAddress(uid, home.id), null);
      await rejectsWith(addresses.deleteAddress(uid, home.id), 404);
    });

    it('validates input and stores only the documented keys', async () => {
      const uid = `u-${suffix()}`;
      await rejectsWith(addresses.createAddress(uid, input('', {})), 400);
      await rejectsWith(addresses.createAddress(uid, input('A', { lat: 'x' })), 400);
      await rejectsWith(addresses.createAddress(uid, input('A', { lng: 181 })), 400);
      await rejectsWith(addresses.createAddress(uid, { label: 'A', address: 'B' }), 400);
      const created = await addresses.createAddress(uid, input('Home', { extra: 'dropped', isAdmin: true }));
      const raw = (await adminDb().doc(`users/${uid}/addresses/${created.id}`).get()).data();
      assert.deepEqual(Object.keys(raw).sort(), ['address', 'createdAt', 'isDefault', 'label', 'lat', 'lng', 'updatedAt']);
    });
  });

  describe('riders', () => {
    it('reads the profile and toggles online only for approved riders', async () => {
      const w = await seedWorld();
      const profile = await riders.getRiderProfile(w.riderId);
      assert.equal(profile.id, w.riderId);
      assert.equal(profile.approved, true);
      assert.equal(profile.isOnline, false);
      assert.equal(profile.name, 'Rider One');
      assert.equal(await riders.getRiderProfile('nobody'), null);

      assert.equal((await riders.setOnline({ riderId: w.riderId, isOnline: true })).isOnline, true);
      assert.equal((await riders.setOnline({ riderId: w.riderId, isOnline: false })).isOnline, false);
      await rejectsWith(riders.setOnline({ riderId: w.pendingRiderId, isOnline: true }), 409, 'RIDER_NOT_APPROVED');
      assert.equal((await riders.setOnline({ riderId: w.pendingRiderId, isOnline: false })).isOnline, false);
      await rejectsWith(riders.setOnline({ riderId: 'nobody', isOnline: true }), 404);
    });

    it('writes deliveryLocations/{orderId} only while the rider has an active order', async () => {
      const w = await seedWorld();
      const idle = await riders.recordLocation({ riderId: w.riderId, lat: 31.5, lng: 74.3 });
      assert.equal(idle.orderId, null);
      assert.equal(idle.profile.isOnline, false, 'a location ping never turns an offline rider online');
      assert.equal(idle.profile.location.lat, 31.5);
      await riders.setOnline({ riderId: w.riderId, isOnline: true });

      const placed = await orders.createOrder({ customerId: w.customerId, checkoutAttemptId: attemptId(), request: checkoutRequest(w) });
      await orders.transitionOrder({ orderId: placed.id, actor: { role: 'partner', id: w.partnerId }, to: 'preparing' });
      await orders.acceptDelivery({ orderId: placed.id, riderId: w.riderId });

      const live = await riders.recordLocation({ riderId: w.riderId, lat: 31.51, lng: 74.31, accuracyM: 12 });
      assert.equal(live.orderId, placed.id);
      const doc = (await adminDb().doc(`deliveryLocations/${placed.id}`).get()).data();
      assert.equal(doc.customerId, w.customerId);
      assert.equal(doc.partnerId, w.partnerId);
      assert.equal(doc.riderId, w.riderId);
      assert.equal(doc.lat, 31.51);
      assert.equal(doc.simulated, false);

      await riders.recordLocation({ riderId: w.riderId, lat: 31.52, lng: 74.32, simulated: true });
      assert.equal((await adminDb().doc(`deliveryLocations/${placed.id}`).get()).data().simulated, true);

      const location = await riders.getOrderLocation({ orderId: placed.id, actor: { role: 'customer', id: w.customerId } });
      assert.equal(location.lat, 31.52);
      await rejectsWith(riders.getOrderLocation({ orderId: placed.id, actor: { role: 'customer', id: w.otherCustomerId } }), 403);

      await rejectsWith(riders.recordLocation({ riderId: w.riderId, lat: 91, lng: 0 }), 400);
      await rejectsWith(riders.recordLocation({ riderId: w.pendingRiderId, lat: 31, lng: 74 }), 409, 'RIDER_NOT_APPROVED');
    });

    it('reports today\'s earnings from delivered orders', async () => {
      const w = await seedWorld();
      assert.deepEqual(await riders.getEarnings({ riderId: w.riderId }), { today: { deliveries: 0, earnings: 0 } });
      const placed = await orders.createOrder({ customerId: w.customerId, checkoutAttemptId: attemptId(), request: checkoutRequest(w) });
      const partner = { role: 'partner', id: w.partnerId };
      await orders.transitionOrder({ orderId: placed.id, actor: partner, to: 'preparing' });
      await orders.acceptDelivery({ orderId: placed.id, riderId: w.riderId });
      await orders.transitionOrder({ orderId: placed.id, actor: partner, to: 'ready' });
      const { pickupCode } = await orders.getPickupCode({ orderId: placed.id, actor: partner });
      const rider = { role: 'rider', id: w.riderId };
      await orders.transitionOrder({ orderId: placed.id, actor: rider, to: 'picked_up', pickupCode });
      await orders.transitionOrder({ orderId: placed.id, actor: rider, to: 'delivered' });
      assert.deepEqual(await riders.getEarnings({ riderId: w.riderId }), { today: { deliveries: 1, earnings: 150 } });
    });
  });
});
